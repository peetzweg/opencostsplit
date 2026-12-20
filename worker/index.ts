import { handleSpacesApi, SpaceDO, SPACE_DEFAULTS, type ApplyContext, type KitEnv, type Notice, type NotifyContext, type SpaceConfig, type StoredOp } from "spaces-kit/server";
import type { Op } from "spaces-kit/protocol";
import { canApply, canChangeSettings, entryChange } from "../src/core/index.ts";
import { noticesFor } from "../src/core/notify.ts";
import { GROUP_MIGRATIONS } from "./tables.ts";

interface Env extends KitEnv {
  SPACE: DurableObjectNamespace<ExpenseGroup>;
  ASSETS: Fetcher;
}

type EntryRow = { type: "expense" | "payment"; removed: number; changed_seq: number | null; changed_by: string | null };

/** One per group of people splitting costs. The rules are in `src/core/rules.ts`; this only answers their questions. */
export class ExpenseGroup extends SpaceDO<Env> {
  protected override readonly config: SpaceConfig = {
    ...SPACE_DEFAULTS,
    // A view-only link to a group's balances is no use without the names.
    viewersSeeMembers: true,
    // Friends are equals: anyone in the group can invite the next person or add them by name.
    inviteRole: "editor",
    // …and can send someone their link again after they've joined: a new phone. The old one is signed out.
    claimRole: "editor",
  };

  /**
   * Which expenses and payments exist, so an edit of something deleted meanwhile can be refused (who added
   * one isn't kept here: that's the author of its add op, which the kit looks up by id); and for
   * an expense, the op that last added or changed it, so an edit made without having seen that can be.
   */
  protected override migrations() {
    return GROUP_MIGRATIONS;
  }

  protected canApply(op: Op, ctx: ApplyContext) {
    return canApply(op, {
      author: ctx.author,
      member: ctx.member,
      entry: (id) => {
        const row = this.sql.exec<EntryRow>("SELECT type, removed, changed_seq, changed_by FROM entries WHERE id = ?", id).toArray()[0];
        // Who added it is the author of its add op, whose id is the entry's: read from the log, so it holds for groups from before the rule too.
        return row && { type: row.type, removed: row.removed === 1, createdBy: ctx.authorOf(id), changedSeq: row.changed_seq ?? undefined, changedBy: row.changed_by ?? undefined };
      },
    });
  }

  /** The kit's ops the app has a say in: the currency is a real one, and stays once anything has been added. */
  protected override canApplySystem(op: Op) {
    if (op.kind !== "space.info") return true;
    const hasEntries = this.sql.exec("SELECT 1 FROM entries WHERE removed = 0 LIMIT 1").toArray().length > 0;
    return canChangeSettings(op.body, { info: this.space().info, hasEntries });
  }

  /** Push notifications: who hears about which ops is in src/core/notify.ts. Nothing is sent without the SPACES_VAPID_* secrets. */
  protected override notify(ops: readonly StoredOp[], ctx: NotifyContext): Notice[] {
    return noticesFor(ops, { info: ctx.space().info, members: ctx.members() });
  }

  protected override onApplied(op: Op & { seq: number; author: string }) {
    const change = entryChange(op);
    if (!change) return;
    if (change.removed) this.sql.exec("UPDATE entries SET removed = 1 WHERE id = ? AND type = ?", change.id, change.type);
    else if (change.edited) this.sql.exec("UPDATE entries SET changed_seq = ?, changed_by = ? WHERE id = ? AND type = 'expense'", op.seq, op.author, change.id);
    else this.sql.exec("INSERT INTO entries (id, type, changed_seq, changed_by) VALUES (?, ?, ?, ?)", change.id, change.type, op.seq, op.author);
  }
}

export default {
  async fetch(request, env) {
    // The kit answers /api/spaces/*; everything else is the app's files.
    const api = await handleSpacesApi(request, env, env.SPACE);
    if (api) return api;
    const { pathname } = new URL(request.url);
    // An address under /api/ the kit doesn't know: not found, never the app's page.
    if (pathname.startsWith("/api/")) return new Response("Not found", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
    // A file the build made that isn't there (yet, or any more): a page from before a deploy asking for one
    // of its old chunks. Not the app's page in its place, which the browser would keep for a year under
    // that name (the /assets/* rule in public/_headers) and run as script: a plain 404, kept nowhere.
    // (These all come through here, the ones that are there too: see wrangler.jsonc. The store answers a miss with the page.)
    if (pathname.startsWith("/assets/")) {
      const asset = await env.ASSETS.fetch(request);
      if (!(asset.headers.get("content-type") ?? "").startsWith("text/html")) return asset;
      return new Response("Not found", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
    }
    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
