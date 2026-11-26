import { RANK, type Member, type Op } from "@peetzweg/spaces-kit/protocol";
import { OP_VERSION, parseAvatar, parseExpense, parsePayment, parseRemoval } from "./ops.ts";

/** What the rules need to know about the space. The Worker answers from its tables; a test from a map. */
export interface RuleContext {
  /** Who is pushing the op, with their role right now. */
  author: Pick<Member, "id" | "role">;
  /** Any member by id: placeholders and people who left included. */
  member(id: string): unknown;
  /** An expense or payment that was added before, and whether it has been removed since. */
  entry(id: string): { type: "expense" | "payment"; removed: boolean } | undefined;
}

/**
 * The server-side check for every app op (the Durable Object's `canApply`): true, or a sentence for
 * whoever wrote it. The web app and the CLI run the same arithmetic before sending, so a refusal here
 * means a stale device (the expense was deleted meanwhile), a viewer, or a client that isn't ours.
 */
export function canApply(op: Pick<Op, "id" | "kind" | "v" | "body">, ctx: RuleContext): true | string {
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

/** What the server keeps per op so `RuleContext.entry` can answer: see `worker/index.ts`. */
export function entryChange(op: Pick<Op, "id" | "kind" | "body">): { id: string; type: "expense" | "payment"; removed: boolean } | undefined {
  const id = (op.body as { id?: string } | null)?.id;
  if (op.kind === "expense.add") return { id: op.id, type: "expense", removed: false };
  if (op.kind === "payment.add") return { id: op.id, type: "payment", removed: false };
  if (op.kind === "expense.remove" && id) return { id, type: "expense", removed: true };
  if (op.kind === "payment.remove" && id) return { id, type: "payment", removed: true };
  return undefined;
}
