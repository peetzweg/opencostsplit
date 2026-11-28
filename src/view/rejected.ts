import type { RejectedOp } from "@peetzweg/spaces-kit/client";
import type { MessageKey } from "../i18n/en.ts";

/** A message and what goes into it. */
export type Line = { key: MessageKey; values?: Record<string, string | number | undefined> };

/** What the server says when it refuses a change (src/core/rules.ts), in the reader's language. Anything else is shown as it came. */
const REASONS: Record<string, MessageKey> = {
  "this expense was deleted in the meantime": "reason.deleted",
  "someone else changed this expense in the meantime": "reason.changed",
  "the currency can't change once there are expenses": "reason.currencyFixed",
  "the currency is a three-letter code, like EUR": "reason.currency",
  "there's no such expense": "reason.noExpense",
  "there's no such payment": "reason.noPayment",
  "you can look, but not change anything here": "reason.viewer",
  "unknown op version; update the app": "reason.update",
  "unknown op kind; update the app": "reason.update",
  "unknown kind of split; update the app": "reason.update",
  "whoever paid isn't in this group": "reason.notMember",
  "someone in the split isn't in this group": "reason.notMember",
  "a payment is between two people in this group": "reason.notMember",
};

/** What the refused change was, said the way the person who made it would recognise it. */
export function rejectedWhat(r: Pick<RejectedOp, "kind" | "body">, { money, name }: { money: (minor: number) => string; name: (id: string | undefined) => string }): Line {
  const b = (r.body ?? {}) as { description?: string; amount?: number; from?: string; to?: string; name?: string; title?: string };
  switch (r.kind) {
    case "expense.add":
      return { key: "rejected.expense.add", values: { description: b.description, amount: money(b.amount ?? 0) } };
    case "expense.edit":
      return { key: "rejected.expense.edit", values: { description: b.description } };
    case "expense.remove":
      return { key: "rejected.expense.remove" };
    case "payment.add":
      return { key: "rejected.payment.add", values: { from: name(b.from), to: name(b.to), amount: money(b.amount ?? 0) } };
    case "payment.remove":
      return { key: "rejected.payment.remove" };
    case "member.add":
      return { key: "rejected.member.add", values: { name: b.name } };
    case "member.name":
      return { key: "rejected.member.name", values: { name: b.name } };
    case "member.remove":
      return { key: "rejected.member.remove" };
    case "space.title":
      return { key: "rejected.space.title", values: { title: b.title } };
    case "space.info":
      return { key: "rejected.space.info" };
    default:
      return { key: "rejected.other" };
  }
}

/** Why it was refused: a message for a reason the app knows, or the server's own sentence, capitalised and ended. */
export function rejectedWhy(reason: string): Line | { text: string } {
  return REASONS[reason] ? { key: REASONS[reason] } : { text: `${reason.replace(/^./, (c) => c.toUpperCase())}.` };
}
