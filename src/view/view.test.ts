// What the screens say and in which order, without a screen: the rows of a group, the figure at its top,
// a refused change, a group's line in the list. Written against what the screens did before this logic
// left them (review 2026-11-28, stage 2), so a later change to either shows up here first.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Member } from "spaces-kit/protocol";
import { draftExpense, groupReducer, parseExpense, REFUSED, type Expense, type GroupState, type Payment } from "../core/index.ts";
import { setLanguage, t } from "../i18n/index.tsx";
import { expenseRows, expenseSections } from "./expenses.ts";
import { balanceOf } from "./balance.ts";
import { heroOf } from "./hero.ts";
import { REASONS, rejectedWhat, rejectedWhy } from "./rejected.ts";
import { headlineOf, summaryOf } from "./summary.ts";
import { SOON_DAYS, daysLeft, unusedUntil } from "./unused.ts";

const [ANNA, BOB, CARL] = ["anna-000", "bob-0000", "carl-000"] as const;
const expense = (id: string, date: string, createdAt: number, amount = 900, payer: string = ANNA, owed: Record<string, number> = { [ANNA]: amount / 3, [BOB]: amount / 3, [CARL]: amount / 3 }) => ({ id, date, createdAt, amount, payer, owed, description: id }) as unknown as Expense;
const payment = (id: string, date: string, createdAt: number) => ({ id, date, createdAt, from: BOB, to: ANNA, amount: 100 }) as unknown as Payment;
const ids = (rows: ReturnType<typeof expenseRows>) => rows.map((r) => ("expense" in r ? r.expense.id : r.payment.id));

// ---- the rows of a group ----

test("rows: the newest day first, and within a day the one added last first", () => {
  const rows = expenseRows({ expenses: [expense("a", "2026-11-01", 1), expense("b", "2026-11-03", 2), expense("c", "2026-11-01", 3)], payments: [] });
  assert.deepEqual(ids(rows), ["b", "c", "a"]);
});

test("rows: payments sit among the expenses by their day and when they were added", () => {
  const rows = expenseRows({ expenses: [expense("a", "2026-11-02", 10), expense("b", "2026-11-02", 30)], payments: [payment("p", "2026-11-02", 20), payment("q", "2026-11-04", 5)] });
  assert.deepEqual(ids(rows), ["q", "b", "p", "a"]);
});

test("rows: two added in the same minute keep the newer first, and the same moment keeps expenses before payments", () => {
  const rows = expenseRows({ expenses: [expense("a", "2026-11-02", 60_000), expense("b", "2026-11-02", 60_001)], payments: [payment("p", "2026-11-02", 60_000)] });
  assert.deepEqual(ids(rows), ["b", "a", "p"]);
});

test("rows: an expense dated in the past goes under its own day, not under the day it was added", () => {
  const rows = expenseRows({ expenses: [expense("today", "2026-11-28", 1), expense("lastWeek", "2026-11-21", 2)], payments: [] });
  assert.deepEqual(ids(rows), ["today", "lastWeek"]);
});

test("sections: one per day, in the rows' order, each with its rows in order", () => {
  const rows = expenseRows({ expenses: [expense("a", "2026-11-01", 1), expense("b", "2026-11-03", 2), expense("c", "2026-11-01", 3)], payments: [payment("p", "2026-11-03", 1)] });
  const sections = expenseSections(rows);
  assert.deepEqual(
    sections.map((s) => [s.day, ids(s.rows)]),
    [
      ["2026-11-03", ["b", "p"]],
      ["2026-11-01", ["c", "a"]],
    ],
  );
  assert.deepEqual(expenseSections([]), []);
});

// ---- the figure at the top ----

const state = (expenses: Expense[] = []): Pick<GroupState, "expenses"> => ({ expenses });
const hero = (net: [string, number][], opts: { me?: string; watching?: boolean; people?: number; expenses?: Expense[] } = {}) => heroOf({ net: new Map(net), me: "me" in opts ? opts.me : ANNA, watching: opts.watching ?? false, people: opts.people ?? 3, state: state(opts.expenses ?? []) });

test("hero: owed money, from one person by name", () => {
  const h = hero([[ANNA, 500], [BOB, -500], [CARL, 0]]);
  assert.deepEqual(h, { label: "hero.owed", amount: 500, signed: true, word: undefined, allSettled: false, with: { key: "hero.from", count: 1, other: BOB } });
});

test("hero: owing money, to two people by count", () => {
  const h = hero([[ANNA, -800], [BOB, 300], [CARL, 500]]);
  assert.equal(h.label, "hero.owe");
  // Your balance, below zero: written "−€8.00", in the colour for owing.
  assert.equal(h.amount, -800);
  assert.equal(h.signed, true);
  assert.equal(h.with?.key, "hero.to");
  assert.equal(h.with?.count, 2);
});

test("hero: settled yourself while the others aren't, a word and no line", () => {
  const h = hero([[ANNA, 0], [BOB, -300], [CARL, 300]]);
  assert.deepEqual(h, { label: "hero.nothing", amount: undefined, signed: false, word: "hero.youSettled", allSettled: false, with: undefined });
});

test("hero: everyone square", () => {
  const h = hero([[ANNA, 0], [BOB, 0], [CARL, 0]]);
  assert.deepEqual(h, { label: "hero.square", amount: undefined, signed: false, word: "hero.allSettled", allSettled: true, with: undefined });
});

test("hero: a group of one is never 'everyone square'", () => {
  const h = hero([[ANNA, 0]], { people: 1 });
  assert.equal(h.allSettled, false);
  assert.equal(h.label, "hero.nothing");
  assert.equal(h.word, "hero.youSettled");
});

test("hero: someone watching sees what the group has spent, and no line", () => {
  const h = hero([[ANNA, 600], [BOB, -600]], { me: undefined, watching: true, expenses: [expense("a", "2026-11-01", 1, 900), expense("b", "2026-11-01", 2, 300)] });
  // What the group spent isn't anyone's balance: no sign, no colour.
  assert.deepEqual(h, { label: "hero.spent", amount: 1200, signed: false, word: undefined, allSettled: false, with: undefined });
});

test("hero: a watcher of a square group still sees the total, under 'spent'", () => {
  const h = hero([[ANNA, 0], [BOB, 0]], { me: undefined, watching: true, expenses: [expense("a", "2026-11-01", 1, 900)] });
  assert.equal(h.label, "hero.spent");
  assert.equal(h.amount, 900);
  assert.equal(h.allSettled, true);
});

test("hero: a device that isn't a member (no me) gets no line", () => {
  const h = hero([[ANNA, 500], [BOB, -500]], { me: undefined });
  assert.equal(h.label, "hero.nothing");
  assert.equal(h.with, undefined);
});

// ---- a refused change ----

const helpers = { money: (minor: number) => `€${(minor / 100).toFixed(2)}`, name: (id: string | undefined) => (id === ANNA ? "Anna" : id === BOB ? "Bob" : "someone") };

test("refused: each kind says what it was", () => {
  const cases: [string, unknown, string][] = [
    ["expense.add", { description: "Taxi", amount: 1250 }, 'Adding "Taxi" (€12.50) didn\'t go through.'],
    ["expense.edit", { description: "Taxi" }, 'Changing "Taxi" didn\'t go through.'],
    ["expense.remove", { id: "x" }, "Deleting an expense didn't go through."],
    ["payment.add", { from: BOB, to: ANNA, amount: 500 }, "The payment from Bob to Anna (€5.00) didn't go through."],
    ["payment.remove", { id: "x" }, "Taking back a payment didn't go through."],
    ["member.add", { name: "Dana" }, "Adding Dana didn't go through."],
    ["member.name", { name: "Dana" }, "Renaming to Dana didn't go through."],
    ["member.remove", {}, "Removing someone didn't go through."],
    ["space.title", { title: "Lisbon" }, 'Renaming the group to "Lisbon" didn\'t go through.'],
    ["space.info", {}, "Changing the currency didn't go through."],
    ["something.new", {}, "A change didn't go through."],
  ];
  setLanguage("en");
  for (const [kind, body, text] of cases) {
    const line = rejectedWhat({ kind, body }, helpers);
    assert.equal(t(line.key, line.values), text, kind);
  }
  // No body at all: nothing missing is shown as a crash.
  assert.equal(rejectedWhat({ kind: "expense.add", body: undefined }, helpers).values?.amount, "€0.00");
  setLanguage("auto");
});

test("refused: a reason the app knows has its own message, in every language", () => {
  assert.deepEqual(rejectedWhy("this expense was deleted in the meantime"), { key: "reason.deleted" });
  assert.deepEqual(rejectedWhy("unknown op kind; update the app"), { key: "reason.update" });
  assert.deepEqual(rejectedWhy("a payment is between two people in this group"), { key: "reason.notMember" });
  // The kit's own, from spaces-kit 1.1.0: a full group, and your own name changed too often.
  assert.deepEqual(rejectedWhy("this space is full"), { key: "reason.full" });
  assert.deepEqual(rejectedWhy("you can change your name 20 times a day; try again tomorrow"), { key: "reason.renames" });
});

test("refused: a reason it doesn't know is shown as it came, as a sentence", () => {
  assert.deepEqual(rejectedWhy("the moon is in the wrong phase"), { text: "The moon is in the wrong phase." });
});

// ---- a group's line in the list ----

const member = (id: string, status = "active") => ({ id, name: id, role: "editor", status, joinedAt: 1 }) as unknown as Member;

test("summary: who's in it, where you stand, how many expenses", () => {
  const body = draftExpense({ description: "Taxi", amount: 900, payer: ANNA, date: "2026-11-01", split: { mode: "equal", among: [ANNA, BOB, CARL] } }, "e1");
  const folded = groupReducer.apply(groupReducer.initial, { id: "e1", kind: "expense.add", body, at: 1, author: ANNA, seq: 1 } as never);
  const sum = summaryOf({ members: [member(ANNA), member(BOB), member(CARL, "removed")], state: folded }, ANNA);
  assert.deepEqual(sum, { people: 2, mine: 600, expenses: 1, square: false });
  const paidBack = groupReducer.apply(folded, { id: "p1", kind: "payment.add", body: { from: BOB, to: ANNA, amount: 300, date: "2026-11-02" }, at: 2, author: BOB, seq: 2 } as never);
  const squared = groupReducer.apply(paidBack, { id: "p2", kind: "payment.add", body: { from: CARL, to: ANNA, amount: 300, date: "2026-11-02" }, at: 3, author: CARL, seq: 3 } as never);
  assert.equal(summaryOf({ members: [member(ANNA), member(BOB), member(CARL, "removed")], state: paidBack }, BOB).square, false, "Bob is square, Carl isn't yet");
  assert.equal(summaryOf({ members: [member(ANNA), member(BOB), member(CARL, "removed")], state: squared }, BOB).square, true);
  assert.equal(summaryOf({ members: [member(ANNA)], state: groupReducer.initial }, ANNA).square, false, "a group of one has nobody to be square with");
  assert.equal(summaryOf({ members: [], state: folded }, undefined).mine, 0);
});

test("headline: denied, signed out and view-only come before any balance", () => {
  const sum = { people: 2, mine: 500, expenses: 1, square: false };
  assert.deepEqual(headlineOf({ denied: "removed" }, sum), { key: "home.row.denied" });
  assert.deepEqual(headlineOf({ denied: "deleted" }, sum), { key: "home.row.denied" });
  assert.deepEqual(headlineOf({ denied: "replaced" }, sum), { key: "home.row.signedOut" });
  assert.deepEqual(headlineOf({ denied: "unused" }, sum), { key: "home.row.unused" }, "removed for being unused says so");
  assert.deepEqual(headlineOf({ viewToken: "v" }, sum), { key: "home.row.view" });
});

test("headline: nothing read yet, settled, nothing yet, owed, owe", () => {
  assert.equal(headlineOf({}, undefined), undefined);
  assert.deepEqual(headlineOf({}, { people: 2, mine: 0, expenses: 3, square: true }), { key: "home.row.settled" }, "everyone square: the figure's words");
  assert.deepEqual(headlineOf({}, { people: 3, mine: 0, expenses: 3, square: false }), { key: "home.row.youSettled" }, "only you: the figure's words for that");
  assert.deepEqual(headlineOf({}, { people: 2, mine: 0, expenses: 0, square: false }), { key: "home.row.nothing" });
  assert.deepEqual(headlineOf({}, { people: 2, mine: 250, expenses: 1, square: false }), { key: "home.row.owed", amount: 250 });
  assert.deepEqual(headlineOf({}, { people: 2, mine: -250, expenses: 1, square: false }), { key: "home.row.owe", amount: -250 });
});

test("balance: which way it goes, for its colour", () => {
  assert.equal(balanceOf(-1), "owe");
  assert.equal(balanceOf(11715), "owed");
  assert.equal(balanceOf(0), "settled");
});

test("the figure at the top and the list's line write your balance with its sign, a real minus, in English, German and Spanish", async () => {
  const { money } = await import("../i18n/index.tsx");
  const plain = (text: string) => text.replace(/[\u00a0\u202f]/g, " ");
  const cases = { en: ["−€117.15", "+€42.00"], de: ["−117,15 €", "+42,00 €"], es: ["−117,15 €", "+42,00 €"] } as const;
  for (const [lang, [owe, owed]] of Object.entries(cases)) {
    setLanguage(lang as "en" | "de" | "es");
    try {
      const top = (mine: number) => hero([[ANNA, mine], [BOB, -mine]], { people: 2 });
      const line = (mine: number) => headlineOf({}, { people: 2, mine, expenses: 1, square: false }) as { amount: number };
      for (const [mine, want] of [[-11715, owe], [4200, owed]] as const) {
        const h = top(mine);
        assert.equal(plain(money(h.amount!, "EUR", h.signed)), want, `${lang} top`);
        assert.equal(plain(money(line(mine).amount, "EUR", true)), want, `${lang} list`);
      }
      // Square: a word at the top, and no sign anywhere.
      assert.equal(top(0).amount, undefined);
      assert.equal(money(0, "EUR", true).includes("+") || money(0, "EUR", true).includes("\u2212"), false);
    } finally {
      setLanguage("auto");
    }
  }
});

test("refused: every sentence the rules can refuse with has a message, in English, German and Spanish", async () => {
  const { de } = await import("../i18n/de.ts");
  const { en } = await import("../i18n/en.ts");
  const { es } = await import("../i18n/es.ts");
  for (const [name, sentence] of Object.entries(REFUSED)) {
    const key = REASONS[sentence];
    assert.ok(key, `${name} has no message`);
    for (const [lang, dict] of Object.entries({ en, de, es })) assert.ok((dict as Record<string, string | undefined>)[key]?.trim(), `${key} in ${lang}`);
  }
});

test("refused: the split sentence is the one parseExpense really says", () => {
  const body = draftExpense({ description: "Taxi", amount: 900, payer: ANNA, date: "2026-11-01", split: { mode: "equal", among: [ANNA, BOB] } }, "e1") as unknown as Record<string, unknown>;
  assert.equal(parseExpense({ ...body, split: { mode: "by-moonlight" } }, "e1", "add"), REFUSED.split);
});

// ---- unused groups (protocol, "Unused spaces") ----

test("unusedUntil: only a shared group that nobody joined and nothing was added to has a date", () => {
  const at = Date.now() + 10 * 24 * 3600 * 1000;
  const me = { id: "me", name: "Me", role: "owner", status: "active", joinedAt: 0 } as const;
  const space = { id: "g", title: "Trip", shared: true, me: "me", expiresAt: at, createdAt: 0 };
  assert.equal(unusedUntil(space, [me], 0), at);
  assert.equal(unusedUntil({ ...space, shared: false }, [me], 0), undefined, "only on this device: never removed");
  assert.equal(unusedUntil(space, [me], 1), undefined, "an entry, sent or not");
  assert.equal(unusedUntil(space, [me, { ...me, id: "ann", role: "editor", status: "placeholder" }], 0), at, "a name added is setup");
  assert.equal(unusedUntil(space, [me, { ...me, id: "ann", role: "editor", status: "active" }], 0), undefined, "someone joined");
  assert.equal(unusedUntil(space, [me, { ...me, id: "ann", role: "editor", status: "left" }], 0), undefined, "…and left again");
  assert.equal(unusedUntil({ ...space, denied: "unused" }, [me], 0), undefined);
  assert.equal(unusedUntil({ ...space, expiresAt: undefined }, [me], 0), undefined);
});

test("daysLeft counts calendar days here: today 0, tomorrow 1", () => {
  const noon = new Date(2026, 11, 1, 12).getTime();
  assert.equal(daysLeft(new Date(2026, 11, 1, 23).getTime(), noon), 0);
  assert.equal(daysLeft(new Date(2026, 11, 2, 1).getTime(), noon), 1);
  assert.equal(daysLeft(new Date(2026, 11, 31, 9).getTime(), noon), 30);
  assert.equal(daysLeft(noon - 1000, noon), 0, "never below zero");
  assert.equal(SOON_DAYS, 3);
});
