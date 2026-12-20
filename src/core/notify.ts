import type { Op } from "spaces-kit/protocol";
import { currencyOf, type ExpenseBody, type PaymentBody } from "./ops.ts";

/**
 * Who hears about what, as push notifications (the Worker's `notify`, worker/index.ts). Only what's about
 * you: an expense you're in or that someone else says you paid, a payment to or from you that someone
 * else recorded, and someone new in the group. Not edits or removals: they'd buzz people for typos.
 *
 * A notice carries its op, and the device writes the words from it in its own language (src/push/). `data`
 * holds only what the op doesn't: the group's currency, and for a payment the names of the people in it,
 * hints a device manages without. Expenses and payments share one tag, so a group never has more than one
 * of those on screen: the next replaces it, buzzes again and says how many there were (src/push/render.ts).
 * Joins have a tag of their own: a push waiting at the push service for a phone that's off is replaced
 * by the next one of the same tag, and "Ben paid you" shouldn't give way to "Cleo joined".
 */
export const PUSH_TAG = "activity";
export const JOIN_TAG = "members";

export type PushData =
  | { k: "expense"; c: string }
  | { k: "payment"; c: string; n?: Record<string, string> }
  | { k: "join" };

export interface NoticeLike {
  to: string[];
  ops?: string[];
  data: PushData;
  tag: string;
}

interface Who {
  id: string;
  name?: string;
  status: string;
}

export function noticesFor(ops: readonly (Op & { author: string })[], group: { info: unknown; members: readonly Who[] }): NoticeLike[] {
  const currency = currencyOf(group.info);
  const byId = new Map(group.members.map((m) => [m.id, m]));
  const names = (ids: readonly string[]) => {
    const out: Record<string, string> = {};
    for (const id of ids) {
      const name = byId.get(id)?.name;
      if (name) out[id] = name;
    }
    return Object.keys(out).length ? out : undefined;
  };
  const notices: NoticeLike[] = [];
  for (const op of ops) {
    if (op.kind === "expense.add") {
      const body = op.body as ExpenseBody;
      const to = [...new Set([body.payer, ...Object.keys(body.owed).filter((id) => body.owed[id]! > 0)])];
      notices.push({ to, ops: [op.id], data: { k: "expense", c: currency }, tag: PUSH_TAG });
    } else if (op.kind === "payment.add") {
      const body = op.body as PaymentBody;
      const n = names([body.from, body.to].filter((id) => id !== op.author));
      notices.push({ to: [body.from, body.to], ops: [op.id], data: { k: "payment", c: currency, ...(n ? { n } : {}) }, tag: PUSH_TAG });
    } else if (op.kind === "member.join") {
      const to = group.members.filter((m) => m.status === "active").map((m) => m.id);
      notices.push({ to, data: { k: "join" }, tag: JOIN_TAG });
    }
  }
  return notices;
}
