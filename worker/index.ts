import { handleSpacesApi, SpaceDO, SPACE_DEFAULTS, type ApplyContext, type KitEnv, type SpaceConfig } from "@peetzweg/spaces-kit/server";
import type { Op } from "@peetzweg/spaces-kit/protocol";
import { canApply, entryChange } from "../src/core/index.ts";

interface Env extends KitEnv {
  SPACE: DurableObjectNamespace<ExpenseGroup>;
  ASSETS: Fetcher;
}

type EntryRow = { type: "expense" | "payment"; removed: number };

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

  /** Which expenses and payments exist, so an edit of something deleted meanwhile can be refused. */
  protected override migrations() {
    return ["CREATE TABLE entries (id TEXT PRIMARY KEY, type TEXT NOT NULL, removed INTEGER NOT NULL DEFAULT 0)"];
  }

  protected canApply(op: Op, ctx: ApplyContext) {
    return canApply(op, {
      author: ctx.author,
      member: ctx.member,
      entry: (id) => {
        const row = this.sql.exec<EntryRow>("SELECT type, removed FROM entries WHERE id = ?", id).toArray()[0];
        return row && { type: row.type, removed: row.removed === 1 };
      },
    });
  }

  protected override onApplied(op: Op) {
    const change = entryChange(op);
    if (!change) return;
    if (change.removed) this.sql.exec("UPDATE entries SET removed = 1 WHERE id = ? AND type = ?", change.id, change.type);
    else this.sql.exec("INSERT INTO entries (id, type) VALUES (?, ?)", change.id, change.type);
  }
}

export default {
  async fetch(request, env) {
    // The kit answers /api/spaces/*; everything else is the app's files.
    return (await handleSpacesApi(request, env, env.SPACE)) ?? env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
