import { RANK, type Member, type Op } from "@peetzweg/spaces-kit/protocol";
import { isCurrency } from "./money.ts";
import { OP_VERSION, currencyOf, parseAvatar, parseExpense, parseExtension, parsePayment, parseRemoval } from "./ops.ts";

/** What the rules need to know about the space. The Worker answers from its tables; a test from a map. */
export interface RuleContext {
  /** Who is pushing the op, with their role right now. */
  author: Pick<Member, "id" | "role">;
  /** Any member by id: placeholders and people who left included. */
  member(id: string): unknown;
  /**
   * An expense or payment that was added before, and whether it has been removed since. For an expense,
   * also the seq and author of the op that last added or changed it, where the server knows them.
   */
  entry(id: string): { type: "expense" | "payment"; removed: boolean; changedSeq?: number; changedBy?: string } | undefined;
}

/**
 * The server-side check for every app op (the Durable Object's `canApply`): true, or a sentence for
 * whoever wrote it. The web app and the CLI run the same arithmetic before sending, so a refusal here
 * means a stale device (the expense was deleted meanwhile), a viewer, or a client that isn't ours.
 */
export function canApply(op: Pick<Op, "id" | "kind" | "v" | "body" | "seen">, ctx: RuleContext): true | string {
  if ((op.v ?? 1) !== OP_VERSION) return "unknown op version; update the app";
  if (RANK[ctx.author.role] < RANK.editor) return "you can look, but not change anything here";
  const refersTo = (type: "expense" | "payment") => {
    const id = (op.body as { id?: unknown } | null)?.id;
    const entry = typeof id === "string" ? ctx.entry(id) : undefined;
    return entry?.type === type ? entry : undefined;
  };
  switch (op.kind) {
    case "expense.add":
    case "expense.edit": {
      let id = op.id;
      if (op.kind === "expense.edit") {
        const existing = refersTo("expense");
        if (!existing) return "there's no such expense";
        if (existing.removed) return "this expense was deleted in the meantime";
        // Made without having seen a newer change by someone else (offline for days, say): refused,
        // so the newer one isn't silently undone. Without `seen` (an older client) the last edit wins.
        if (op.seen !== undefined && existing.changedSeq !== undefined && existing.changedSeq > op.seen && existing.changedBy !== ctx.author.id) return "someone else changed this expense in the meantime";
        id = (op.body as { id: string }).id;
      }
      const expense = parseExpense(op.body, id, op.kind === "expense.edit" ? "edit" : "add");
      if (typeof expense === "string") return expense;
      if (!ctx.member(expense.payer)) return "whoever paid isn't in this group";
      if (!Object.keys(expense.owed).every((m) => ctx.member(m))) return "someone in the split isn't in this group";
      return true;
    }
    case "expense.remove": {
      const removal = parseRemoval(op.body);
      if (typeof removal === "string") return removal;
      return refersTo("expense") ? true : "there's no such expense";
    }
    case "payment.add": {
      const payment = parsePayment(op.body);
      if (typeof payment === "string") return payment;
      if (!ctx.member(payment.from) || !ctx.member(payment.to)) return "a payment is between two people in this group";
      return true;
    }
    case "payment.remove": {
      const removal = parseRemoval(op.body);
      if (typeof removal === "string") return removal;
      return refersTo("payment") ? true : "there's no such payment";
    }
    case "avatar.set": {
      const avatar = parseAvatar(op.body);
      return typeof avatar === "string" ? avatar : true;
    }
    default:
      return "unknown op kind; update the app";
  }
}

/**
 * A change to the group's settings (`space.info`, a kit op the server checks with this too): the
 * currency is a real code and the only field besides `x`; and it stays what it is once the group has
 * an expense or a payment, since amounts have no currency of their own. Converting isn't offered.
 */
export function canChangeSettings(body: unknown, ctx: { info: unknown; hasEntries: boolean }): true | string {
  const info = (body as { info?: unknown } | null)?.info;
  if (typeof info !== "object" || info === null || Array.isArray(info)) return "not the group's settings";
  const extra = Object.keys(info).find((k) => k !== "currency" && k !== "x");
  if (extra !== undefined) return `the group's settings have no field "${extra.slice(0, 40)}"; other data goes in "x"`;
  const { currency, x } = info as { currency?: unknown; x?: unknown };
  if (!isCurrency(currency)) return "the currency is a three-letter code, like EUR";
  const ext = parseExtension(x);
  if (typeof ext === "string") return ext;
  if (ctx.hasEntries && currency !== currencyOf(ctx.info)) return "the currency can't change once there are expenses";
  return true;
}

/** What the server keeps per op so `RuleContext.entry` can answer: see `worker/index.ts`. */
export function entryChange(op: Pick<Op, "id" | "kind" | "body">): { id: string; type: "expense" | "payment"; removed: boolean; edited?: true } | undefined {
  const id = (op.body as { id?: string } | null)?.id;
  if (op.kind === "expense.add") return { id: op.id, type: "expense", removed: false };
  if (op.kind === "expense.edit" && id) return { id, type: "expense", removed: false, edited: true };
  if (op.kind === "payment.add") return { id: op.id, type: "payment", removed: false };
  if (op.kind === "expense.remove" && id) return { id, type: "expense", removed: true };
  if (op.kind === "payment.remove" && id) return { id, type: "payment", removed: true };
  return undefined;
}
