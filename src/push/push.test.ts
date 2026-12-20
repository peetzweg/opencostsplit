import assert from "node:assert/strict";
import { test } from "node:test";
import type { Op, PushMessage } from "spaces-kit/protocol";
import { JOIN_TAG, noticesFor, PUSH_TAG } from "../core/notify.ts";
import { renderPush } from "./render.ts";
import { PUSH_WORDS } from "./words.ts";

const members = [
  { id: "anna0001", name: "Anna", status: "active" },
  { id: "ben00002", name: "Ben", status: "active" },
  { id: "cleo0003", name: "Cleo", status: "active" },
  { id: "dan00004", name: "Dan", status: "left" },
];
const info = { currency: "EUR" };
const op = (kind: string, body: unknown, author: string, id = `op-${kind}`) => ({ v: 1, id, kind, body, at: 0, author, seq: 1 }) as unknown as Op & { author: string; seq: number };
const dinner = { description: "Dinner", amount: 6000, payer: "anna0001", date: "2026-12-20", split: { mode: "equal" }, owed: { anna0001: 2000, ben00002: 2000, cleo0003: 2000 } };

test("notices: an expense tells whoever paid and whoever owes something of it; a payment, both sides", () => {
  const [e] = noticesFor([op("expense.add", { ...dinner, owed: { anna0001: 3000, ben00002: 3000, cleo0003: 0 } }, "ben00002")], { info, members });
  assert.deepEqual(e?.to.sort(), ["anna0001", "ben00002"], "Cleo owes nothing of it");
  assert.deepEqual(e?.data, { k: "expense", c: "EUR" }, "the op says the rest");
  assert.equal(e?.tag, PUSH_TAG);
  assert.deepEqual(e?.ops, ["op-expense.add"]);
  const [p] = noticesFor([op("payment.add", { from: "ben00002", to: "anna0001", amount: 2000, date: "2026-12-20" }, "cleo0003")], { info, members });
  assert.deepEqual(p?.to, ["ben00002", "anna0001"]);
  assert.deepEqual(p?.data, { k: "payment", c: "EUR", n: { ben00002: "Ben", anna0001: "Anna" } });
});

test("notices: someone new tells everyone still in the group; edits, removals and settings tell nobody", () => {
  const [j] = noticesFor([op("member.join", { by: "anna0001" }, "cleo0003")], { info, members });
  assert.deepEqual(j?.to, ["anna0001", "ben00002", "cleo0003"], "not Dan, who left (the kit leaves the author out)");
  assert.equal(j?.tag, JOIN_TAG, "a tag of its own: a waiting payment isn't replaced by a join");
  assert.deepEqual(noticesFor([op("expense.edit", { ...dinner, id: "x" }, "anna0001"), op("expense.remove", { id: "x" }, "anna0001"), op("space.info", { info }, "anna0001")], { info, members }), []);
});

const message = (over: Partial<PushMessage> & { data?: unknown; op?: Op }): PushMessage => ({
  v: 1,
  space: { id: "space-1", title: "Lisbon" },
  to: "ben00002",
  author: { id: "anna0001", name: "Anna" },
  seq: 3,
  notices: [{ data: over.data, ...(over.op ? { ops: [over.op] } : {}) }],
  ...over,
});

test("render: your share of an expense, in the device's language and its money format", () => {
  const m = message({ data: { k: "expense", c: "EUR" }, op: op("expense.add", dinner, "anna0001") });
  assert.deepEqual(renderPush(m, { lang: "en", icon: "/icons/basque/192.png" }), {
    title: "Lisbon",
    body: "Anna added “Dinner” (€60.00). Your share: €20.00",
    url: "/g/space-1",
    data: { count: 1 },
    renotify: true,
    icon: "/icons/basque/192.png",
  });
  assert.equal(renderPush(m, { lang: "de" }).body, "Anna hat „Dinner“ eingetragen (60,00\u00a0€). Dein Anteil: 20,00\u00a0€");
  assert.equal(renderPush(m, { lang: "es" }).body, "Anna añadió «Dinner» (60,00\u00a0€). Tu parte: 20,00\u00a0€");
  const paid = message({ data: { k: "expense", c: "EUR" }, author: { id: "cleo0003", name: "Cleo" }, op: op("expense.add", { ...dinner, payer: "ben00002" }, "cleo0003") });
  assert.equal(renderPush(paid, { lang: "en" }).body, "Cleo added “Dinner”: you paid €60.00");
});

test("render: payments read from your side, whoever recorded them", () => {
  const pay = (body: object, author = "anna0001", to = "ben00002") =>
    renderPush(message({ to, author: { id: author, name: members.find((m) => m.id === author)!.name }, data: { k: "payment", c: "EUR", n: { anna0001: "Anna", ben00002: "Ben" } }, op: op("payment.add", { amount: 2000, date: "2026-12-20", ...body }, author) }), { lang: "en" }).body;
  assert.equal(pay({ from: "anna0001", to: "ben00002" }), "Anna paid you €20.00");
  assert.equal(pay({ from: "anna0001", to: "ben00002" }, "cleo0003"), "Cleo recorded that Anna paid you €20.00");
  assert.equal(pay({ from: "ben00002", to: "anna0001" }), "Anna recorded your payment of €20.00");
  assert.equal(pay({ from: "ben00002", to: "anna0001" }, "cleo0003"), "Cleo recorded your payment of €20.00 to Anna");
});

test("render: what it can't read gets a plainer line, never nothing; a second push counts the first", () => {
  // The op didn't fit in the push, no names, an unknown currency, a kind from a newer version.
  assert.equal(renderPush(message({ data: { k: "expense", c: "EUR" } }), { lang: "en" }).body, "Anna added an expense");
  assert.equal(renderPush(message({ author: { id: "anna0001" }, data: { k: "payment", c: "nope" }, op: op("payment.add", { from: "x", to: "ben00002", amount: 1 }, "anna0001") }), { lang: "de" }).body, "Jemand hat eine Zahlung eingetragen");
  const unknown = renderPush(message({ space: { id: "space-1" }, data: { k: "poll" } }), { lang: "en" });
  assert.equal(unknown.title, "Open Cost Split");
  assert.equal(unknown.body, undefined, "the kit shows the title alone");
  const join = message({ author: { id: "cleo0003", name: "Cleo" }, data: { k: "join" } });
  assert.equal(renderPush(join, { lang: "en", shown: [{ data: { count: 2 } }] }).body, "Cleo joined the group\n+2 more");
  assert.deepEqual(renderPush(join, { lang: "en", shown: [{ data: { count: 2 } }] }).data, { count: 3 });
  assert.equal(renderPush({ ...join, truncated: 4 }, { lang: "es" }).body, "Cleo se unió al grupo\n+4 más");
});

test("render: every language has every sentence", () => {
  const keys = Object.keys(PUSH_WORDS.en).sort();
  for (const words of Object.values(PUSH_WORDS)) assert.deepEqual(Object.keys(words).sort(), keys);
});
