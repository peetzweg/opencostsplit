import type { Op } from "spaces-kit/protocol";
import { currencyOf, type ExpenseBody, type PaymentBody } from "./ops.ts";

/**
 * Who hears about what, as push notifications (the Worker's `notify`, worker/index.ts). Only what's about
 * you: an expense you're in or that someone else says you paid, a payment to or from you that someone
 * else recorded, and someone new in the group. Not edits or removals: they'd buzz people for typos.
 *
 * A notice carries its op, and the device writes the words from it in its own language (src/push/). `data`
 * holds only what the op doesn't: the group's currency and the names of the people it mentions, which
 * are hints a device manages without. All notices have one tag, so a group never has more than one
 * notification on screen: the next replaces it and says how many there were (src/push/render.ts).
 */
export const PUSH_TAG = "activity";

export type PushData =
  | { k: "expense"; c: string; n?: Record<string, string> }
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
      const n = names(body.payer === op.author ? [] : [body.payer]);
      notices.push({ to, ops: [op.id], data: { k: "expense", c: currency, ...(n ? { n } : {}) }, tag: PUSH_TAG });
    } else if (op.kind === "payment.add") {
      const body = op.body as PaymentBody;
      const n = names([body.from, body.to].filter((id) => id !== op.author));
      notices.push({ to: [body.from, body.to], ops: [op.id], data: { k: "payment", c: currency, ...(n ? { n } : {}) }, tag: PUSH_TAG });
    } else if (op.kind === "member.join") {
      const to = group.members.filter((m) => m.status === "active").map((m) => m.id);
      notices.push({ to, data: { k: "join" }, tag: PUSH_TAG });
    }
  }
  return notices;
}
