import type { PushMessage } from "spaces-kit/protocol";
import type { Rendered } from "spaces-kit/sw";
import { APP_NAME } from "../../app.config.ts";
import { formatMoney } from "../core/money.ts";
import type { PushData } from "../core/notify.ts";
import type { ExpenseBody, PaymentBody } from "../core/ops.ts";
import { PUSH_WORDS, type PushLang } from "./words.ts";

/**
 * A push from a group (src/core/notify.ts says who gets which) as a notification: the group's name over
 * one line about the newest thing, in the device's language. A group has one notification at a time: a
 * new push replaces the one on screen and counts what it stood for ("+2 more").
 *
 * Everything in a push may be missing or of a shape this version doesn't know (an older or newer Worker,
 * an op the push had no room for): every line has a plainer one to fall back on, and nothing here throws
 * on what it reads.
 */
export function renderPush(message: PushMessage, { lang, icon, shown = [] }: { lang: PushLang; icon?: string; shown?: readonly { data?: unknown }[] }): Rendered {
  const words = PUSH_WORDS[lang];
  const me = message.to;
  const author = message.author.name || words.someone;
  const lines = message.notices.map((notice) => {
    const data = (notice.data ?? {}) as Partial<PushData> & { c?: unknown; n?: unknown };
    const currency = typeof data.c === "string" && /^[A-Z]{3}$/.test(data.c) ? data.c : undefined;
    const names = (data.n && typeof data.n === "object" ? data.n : {}) as Record<string, unknown>;
    const name = (id: unknown) => (typeof id === "string" && typeof names[id] === "string" && names[id]) || words.someone;
    const amount = (minor: unknown) => (currency && typeof minor === "number" && Number.isSafeInteger(minor) ? formatMoney(minor, currency, { locale: lang }) : undefined);
    const op = notice.ops?.[0];
    if (data.k === "expense") {
      const body = (op?.kind === "expense.add" ? op.body : undefined) as Partial<ExpenseBody> | undefined;
      const what = typeof body?.description === "string" ? body.description.trim() : "";
      const total = amount(body?.amount);
      const share = amount(body?.owed?.[me]);
      if (what && total && body?.payer === me) return words.expensePaidByYou(author, what, total);
      if (what && total && share) return words.expenseShare(author, what, total, share);
      return words.expense(author);
    }
    if (data.k === "payment") {
      const body = (op?.kind === "payment.add" ? op.body : undefined) as Partial<PaymentBody> | undefined;
      const sum = amount(body?.amount);
      if (!body || !sum) return words.payment(author);
      if (body.to === me) return body.from === message.author.id ? words.paidYou(author, sum) : words.recordedPaidYou(author, name(body.from), sum);
      if (body.from === me) return body.to === message.author.id ? words.recordedYourPayment(author, sum) : words.recordedYourPaymentTo(author, name(body.to), sum);
      return words.payment(author);
    }
    if (data.k === "join") return words.joined(author);
    return undefined;
  });
  const newest = lines.filter((l): l is string => Boolean(l)).at(-1);
  // What the notification on screen stood for, and what this push adds (counting what didn't fit in it).
  const before = shown.reduce((n, s) => n + countOf(s.data), 0);
  const count = before + Math.max(1, message.notices.length + (message.truncated ?? 0));
  const body = newest ? (count > 1 ? `${newest}\n${words.more(count - 1)}` : newest) : undefined;
  return {
    title: message.space.title || APP_NAME,
    ...(body ? { body } : {}),
    url: `/g/${message.space.id}`,
    data: { count },
    // A replacement is silent unless it says otherwise: each new thing buzzes. (Not in TypeScript's
    // NotificationOptions any more; Chrome and Firefox still take it, and the kit passes it on.)
    ...({ renotify: true } as object),
    // The app icon this device chose (Settings → App icon), where the system shows one: Android, desktops.
    ...(icon ? { icon } : {}),
  };
}

const countOf = (data: unknown) => {
  const count = (data as { count?: unknown } | undefined)?.count;
  return typeof count === "number" && count > 0 ? count : 1;
};
