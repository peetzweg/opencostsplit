// Unit tests for the shared core: `pnpm test` (node:test through tsx).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Member, Op } from "@peetzweg/spaces-kit/protocol";
import {
  activityFeed,
  balances,
  canApply,
  canChangeSettings,
  computeOwed,
  splitSettingOf,
  usualAmong,
  currencyDigits,
  entryChange,
  formatMoney,
  mayChange,
  REFUSED,
  groupReducer,
  MAX_EXTENSION_BYTES,
  mergeExtension,
  parseAmount,
  parseExtension,
  parsePayment,
  groupInitials,
  initials,
  parseExpense,
  plainAmount,
  settle,
  splitByWeights,
  splitEqually,
  sum,
  toCsv,
  totals,
  type ExpenseBody,
  type GroupState,
  type RuleContext,
} from "./index.ts";

const [ANNA, BOB, CARL, DANA, EMIL, FINN] = ["anna-000", "bob-0000", "carl-000", "dana-000", "emil-000", "finn-000"] as [string, string, string, string, string, string];
const total = (o: Record<string, number>) => sum(Object.values(o));

// ---- money ----

test("currencies know their decimals", () => {
  assert.equal(currencyDigits("EUR"), 2);
  assert.equal(currencyDigits("JPY"), 0);
  assert.equal(currencyDigits("KWD"), 3);
});

test("amounts are parsed without floats", () => {
  assert.equal(parseAmount("12", "EUR"), 1200);
  assert.equal(parseAmount("12.5", "EUR"), 1250);
  assert.equal(parseAmount("12,50", "EUR"), 1250);
  assert.equal(parseAmount("0,07", "EUR"), 7);
  assert.equal(parseAmount(".5", "EUR"), 50);
  assert.equal(parseAmount("1.234,56", "EUR"), 123456);
  assert.equal(parseAmount("1,234.56", "USD"), 123456);
  assert.equal(parseAmount("1 234,5", "EUR"), 123450);
  assert.equal(parseAmount("1,234", "USD"), 123400);
  assert.equal(parseAmount("1.234", "EUR"), 123400, "three digits after the only separator: thousands, as written in German");
  assert.equal(parseAmount("1.234.567", "EUR"), 123456700);
  // The classic float trap: 0.1 + 0.2, and 19.99 * 100 = 1998.9999999999998.
  assert.equal(parseAmount("19.99", "EUR"), 1999);
  assert.equal(parseAmount("0.1", "EUR")! + parseAmount("0.2", "EUR")!, parseAmount("0.3", "EUR"));
  assert.equal(parseAmount("1500", "JPY"), 1500);
  assert.equal(parseAmount("1,500", "JPY"), 1500);
  assert.equal(parseAmount("1.234", "KWD"), 1234);
});

test("what isn't an amount is refused", () => {
  for (const bad of ["", "abc", "-5", "1.2345", "0.123", "1,2,3", "1e3", "999999999999"]) assert.equal(parseAmount(bad, "EUR"), undefined, bad);
  assert.equal(parseAmount("1.5", "JPY"), undefined, "yen have no decimals");
});

test("amounts are shown in the currency, and as plain decimals", () => {
  assert.equal(formatMoney(1250, "EUR", { locale: "en-US" }), "€12.50");
  assert.match(formatMoney(1250, "EUR", { locale: "de-DE" }), /^12,50\s€$/);
  assert.equal(formatMoney(1500, "JPY", { locale: "en-US" }), "¥1,500");
  assert.equal(formatMoney(500, "USD", { locale: "en-US", sign: true }), "+$5.00");
  assert.equal(formatMoney(-500, "USD", { locale: "en-US", sign: true }), "-$5.00");
  assert.equal(plainAmount(1250, "EUR"), "12.50");
  assert.equal(plainAmount(7, "EUR"), "0.07");
  assert.equal(plainAmount(-1250, "EUR"), "-12.50");
  assert.equal(plainAmount(1500, "JPY"), "1500");
});

// ---- splitting and rounding ----

test("an equal split that divides evenly", () => {
  assert.deepEqual(splitEqually(3000, [ANNA, BOB, CARL]), { [ANNA]: 1000, [BOB]: 1000, [CARL]: 1000 });
});

test("an equal split hands the leftover cents out one each, and always sums to the total", () => {
  const split = splitEqually(1000, [ANNA, BOB, CARL], "expense-1");
  assert.equal(total(split), 1000);
  assert.deepEqual(Object.values(split).sort(), [333, 333, 334]);
  for (let cents = 1; cents <= 250; cents++) {
    for (const people of [[ANNA], [ANNA, BOB], [ANNA, BOB, CARL], [ANNA, BOB, CARL, DANA, EMIL, FINN, "gina-000"]]) {
      const s = splitEqually(cents, people, `e${cents}`);
      assert.equal(total(s), cents);
      assert.ok(Math.max(...Object.values(s)) - Math.min(...Object.values(s)) <= 1, "nobody is more than a cent apart");
    }
  }
});

test("rounding is deterministic: the same on every device, whatever order the ids arrive in", () => {
  const a = splitEqually(1000, [ANNA, BOB, CARL], "expense-1");
  const b = splitEqually(1000, [CARL, ANNA, BOB], "expense-1");
  assert.deepEqual(a, b);
  assert.deepEqual(splitEqually(1000, [ANNA, BOB, CARL], "expense-1"), a);
});

test("the leftover cent doesn't always land on the same person", () => {
  const unlucky = new Set<string>();
  for (let i = 0; i < 40; i++) {
    const s = splitEqually(100, [ANNA, BOB, CARL], `expense-${i}`);
    unlucky.add(Object.keys(s).find((id) => s[id] === 34)!);
  }
  assert.equal(unlucky.size, 3);
});

test("one cent between three: two people owe nothing", () => {
  const s = splitEqually(1, [ANNA, BOB, CARL], "x");
  assert.deepEqual(Object.values(s).sort(), [0, 0, 1]);
});

test("a split by shares is proportional, with the largest remainders rounded up", () => {
  assert.deepEqual(splitByWeights(9000, { [ANNA]: 2, [BOB]: 1 }), { [ANNA]: 6000, [BOB]: 3000 });
  // 100 by 1:1:1:4 is 14.28…, 14.28…, 14.28…, 57.14…: floors 14+14+14+57 = 99, one cent left for a tie of three.
  const s = splitByWeights(100, { [ANNA]: 1, [BOB]: 1, [CARL]: 1, [DANA]: 4 }, "seed");
  assert.equal(total(s), 100);
  assert.equal(s[DANA], 57);
  assert.deepEqual([s[ANNA], s[BOB], s[CARL]].sort(), [14, 14, 15]);
  // 10 by 1:2 is 3.33 and 6.67: the larger remainder (6.67) gets the cent.
  assert.deepEqual(splitByWeights(10, { [ANNA]: 1, [BOB]: 2 }), { [ANNA]: 3, [BOB]: 7 });
  for (let cents = 1; cents <= 200; cents++) assert.equal(total(splitByWeights(cents, { [ANNA]: 3, [BOB]: 7, [CARL]: 11 }, `s${cents}`)), cents);
});

test("large amounts stay exact", () => {
  const s = splitByWeights(100_000_000_000, { [ANNA]: 10_000, [BOB]: 9_999, [CARL]: 1 }, "big");
  assert.equal(total(s), 100_000_000_000);
  assert.ok(Object.values(s).every(Number.isSafeInteger));
});

// ---- the fold ----

let n = 0;
const op = (kind: string, body: unknown, author = ANNA, extra: Partial<Op> = {}): Op => ({ id: `op-${String(++n).padStart(5, "0")}`, kind, body, author, at: 1_800_000_000_000 + n, seq: n, ...extra });
const fold = (ops: Op[]) => ops.reduce(groupReducer.apply, groupReducer.initial);

function expense(id: string, amount: number, payer: string, among: string[], extra: Partial<ExpenseBody> = {}): ExpenseBody {
  const split = extra.split ?? { mode: "equal" as const };
  return { description: "Dinner", amount, payer, date: "2026-11-26", split, owed: extra.owed ?? computeOwed(amount, split, among, id), ...extra };
}
const addExpense = (amount: number, payer: string, among: string[], extra: Partial<ExpenseBody> = {}) => {
  const id = `op-${String(n + 1).padStart(5, "0")}`;
  return op("expense.add", expense(id, amount, payer, among, extra), payer);
};

test("expenses fold into balances that sum to zero", () => {
  const state = fold([addExpense(3000, ANNA, [ANNA, BOB, CARL]), addExpense(1000, BOB, [ANNA, BOB])]);
  const net = balances(state);
  assert.deepEqual(Object.fromEntries(net), { [ANNA]: 1500, [BOB]: -500, [CARL]: -1000 });
  assert.equal(sum(net.values()), 0);
  assert.deepEqual(totals(state).spent, 4000);
  assert.equal(totals(state).paid.get(ANNA), 3000);
  assert.equal(totals(state).share.get(ANNA), 1500);
});

test("editing replaces an expense, removing takes it out, and both land in the activity list", () => {
  const add = addExpense(3000, ANNA, [ANNA, BOB, CARL]);
  const edited = op("expense.edit", { id: add.id, ...expense(add.id, 6000, BOB, [ANNA, BOB], { description: "Dinner and drinks" }) }, BOB);
  let state = fold([add, edited]);
  assert.equal(state.expenses.length, 1);
  assert.equal(state.expenses[0]!.amount, 6000);
  assert.equal(state.expenses[0]!.editedBy, BOB);
  assert.equal(state.expenses[0]!.createdBy, ANNA);
  assert.deepEqual(Object.fromEntries(balances(state)), { [ANNA]: -3000, [BOB]: 3000 });
  state = groupReducer.apply(state, op("expense.remove", { id: add.id }, CARL));
  assert.equal(state.expenses.length, 0);
  assert.deepEqual(state.activity.map((a) => a.type), ["expense.add", "expense.edit", "expense.remove"]);
  // Editing or removing what's gone changes nothing (another device was offline and didn't know).
  const before = state;
  state = groupReducer.apply(state, op("expense.edit", { id: add.id, ...expense(add.id, 100, ANNA, [ANNA]) }));
  state = groupReducer.apply(state, op("expense.remove", { id: add.id }));
  assert.equal(state, before);
});

test("a payment moves a balance, and can be taken back", () => {
  const pay = op("payment.add", { from: BOB, to: ANNA, amount: 400, date: "2026-11-26" }, BOB);
  let state = fold([addExpense(1000, ANNA, [ANNA, BOB]), pay]);
  assert.deepEqual(Object.fromEntries(balances(state)), { [ANNA]: 100, [BOB]: -100 });
  state = groupReducer.apply(state, op("payment.remove", { id: pay.id }));
  assert.deepEqual(Object.fromEntries(balances(state)), { [ANNA]: 500, [BOB]: -500 });
});

test("the fold skips what it doesn't understand, and marks what the server hasn't confirmed", () => {
  const state = fold([
    op("expense.add", { nonsense: true }),
    op("expense.add", expense("x", 1000, ANNA, [ANNA, BOB]), ANNA, { v: 2 }),
    op("something.new", {}),
    addExpense(500, ANNA, [ANNA], { owed: { [ANNA]: 400 } }),
    { ...addExpense(500, ANNA, [ANNA, BOB]), seq: undefined },
    op("member.add", { name: "Dana" }),
    op("space.info", { info: { currency: "USD" } }),
  ]);
  assert.equal(state.expenses.length, 1);
  assert.equal(state.expenses[0]!.pending, true);
  assert.deepEqual(state.activity.map((a) => a.type), ["expense.add", "member.add", "group.currency"]);
});

test("what the fold can't read of the app's own ops is counted; the kit's ops, duplicates and edits of gone expenses never are", () => {
  const state = fold([
    op("expense.add", { nonsense: true }),
    op("expense.add", expense("x", 1000, ANNA, [ANNA, BOB]), ANNA, { v: 2 }),
    op("something.new", {}),
    op("expense.add", { ...expense("y", 1000, ANNA, [ANNA, BOB]), split: { mode: "percent" } }),
    op("avatar.set", { animal: "fox", colour: "red" }),
    { ...op("receipt.add", {}), seq: undefined },
    op("member.join", { by: BOB }, DANA),
    op("member.claim", { by: DANA }, BOB),
    op("member.future", {}),
    op("space.future", {}),
    op("expense.edit", { ...expense("gone-0000", 1000, ANNA, [ANNA, BOB]), id: "gone-0000" }),
    op("expense.remove", { id: "gone-0000" }),
  ]);
  assert.equal(state.unread, 5, "the bad body, v2, the unknown kind, the unknown split and the unknown field; not the pending op");
  assert.equal(fold([addExpense(500, ANNA, [ANNA, BOB]), op("member.join", { by: ANNA }, BOB)]).unread, 0);
});

test("who came in, as the server wrote it, is a line in the history and nothing else", () => {
  const money = [addExpense(3000, ANNA, [ANNA, BOB])];
  const state = fold([
    ...money,
    op("member.add", { name: "Carl" }, ANNA, { id: CARL }),
    op("member.join", { by: ANNA, was: "placeholder" }, CARL),
    op("member.join", { by: BOB }, DANA),
    op("member.claim", { by: DANA }, BOB),
    op("member.join", { by: ANNA, was: "left" }, EMIL),
  ]);
  assert.deepEqual(balances(state), balances(fold(money)), "no money moves");
  assert.deepEqual(
    state.activity.slice(1).map(({ type, memberId, inviter, was }: { type: string; memberId?: string; inviter?: string; was?: string }) => ({ type, memberId, inviter, was })),
    [
      { type: "member.add", memberId: CARL, inviter: undefined, was: undefined },
      { type: "member.join", memberId: CARL, inviter: ANNA, was: "placeholder" },
      { type: "member.join", memberId: DANA, inviter: BOB, was: undefined },
      { type: "member.claim", memberId: BOB, inviter: DANA, was: undefined },
      { type: "member.join", memberId: EMIL, inviter: ANNA, was: "left" },
    ],
  );
});

test("a join from a server that isn't ours is read as far as it makes sense", () => {
  const state = fold([op("member.join", { by: 7, was: "boss", junk: "x" }, DANA), { ...op("member.claim", {}), author: undefined }]);
  assert.deepEqual(state.activity.map(({ type, memberId, inviter, was }: { type: string; memberId?: string; inviter?: string; was?: string }) => ({ type, memberId, inviter, was })), [{ type: "member.join", memberId: DANA, inviter: undefined, was: undefined }]);
});

test("the history has one line per join: the server's where there is one, the member list's for joins from before", () => {
  const state = fold([
    op("member.add", { name: "Carl" }, ANNA, { id: CARL }),
    op("member.join", { by: ANNA }, DANA),
    op("member.join", { by: DANA, was: "placeholder" }, CARL),
    op("member.claim", { by: ANNA }, BOB),
  ]);
  const members = [
    { id: ANNA, joinedAt: 1, role: "owner" },
    // Bob joined before the server wrote joins down: only the member list knows when.
    { id: BOB, joinedAt: 2, role: "editor" },
    { id: CARL, joinedAt: 3, role: "editor" },
    { id: DANA, joinedAt: 1_800_000_000_000 + n, role: "editor" },
  ];
  const lines = activityFeed(state, members).map((a) => `${a.type} ${"memberId" in a ? a.memberId : ""}${a.type === "member.join" && a.founder ? " founder" : ""}${(a.type === "member.join" || a.type === "member.claim") && a.inviter ? " via " + a.inviter : ""}`);
  assert.deepEqual(lines, [`member.claim ${BOB} via ${ANNA}`, `member.join ${CARL} via ${DANA}`, `member.join ${DANA} via ${ANNA}`, `member.add ${CARL}`, `member.join ${BOB}`, `member.join ${ANNA} founder`]);
});

// ---- settling up ----

const net = (o: Record<string, number>) => new Map(Object.entries(o));
function applyTransfers(balance: Record<string, number>, transfers: ReturnType<typeof settle>) {
  const left = { ...balance };
  for (const t of transfers) {
    assert.ok(t.amount > 0);
    left[t.from]! += t.amount;
    left[t.to]! -= t.amount;
  }
  return left;
}

test("settling: one debtor, one creditor", () => {
  assert.deepEqual(settle(net({ [ANNA]: 500, [BOB]: -500 })), [{ from: BOB, to: ANNA, amount: 500 }]);
  assert.deepEqual(settle(net({ [ANNA]: 0, [BOB]: 0 })), []);
  assert.deepEqual(settle(new Map()), []);
});

test("settling simplifies a chain of debts: A owes B owes C becomes A pays C", () => {
  // Bob paid 10 for Anna, Carl paid 10 for Bob: Bob is square, Anna owes Carl.
  const state = fold([addExpense(1000, BOB, [ANNA]), addExpense(1000, CARL, [BOB])]);
  assert.deepEqual(settle(balances(state)), [{ from: ANNA, to: CARL, amount: 1000 }]);
});

test("settling brings everyone to zero in at most N − 1 payments", () => {
  const balance = { [ANNA]: 4000, [BOB]: -1000, [CARL]: -1500, [DANA]: -1500 };
  const transfers = settle(net(balance));
  assert.equal(transfers.length, 3);
  assert.ok(Object.values(applyTransfers(balance, transfers)).every((v) => v === 0));
});

test("settling finds the pairs a greedy pass misses", () => {
  // Largest-first would pair Anna (−7) with Emil (+9) and need five payments. Three exact pairs exist.
  const balance = { [ANNA]: -700, [BOB]: -600, [CARL]: -200, [DANA]: 700, [EMIL]: 600, [FINN]: 200 };
  const transfers = settle(net(balance));
  assert.equal(transfers.length, 3);
  assert.ok(Object.values(applyTransfers(balance, transfers)).every((v) => v === 0));
  // And a group of three hiding inside six: {−5, −5, +10} and {−3, −4, +7} is four payments, not five.
  const two = { [ANNA]: -500, [BOB]: -500, [CARL]: 1000, [DANA]: -300, [EMIL]: -400, [FINN]: 700 };
  const four = settle(net(two));
  assert.equal(four.length, 4);
  assert.ok(Object.values(applyTransfers(two, four)).every((v) => v === 0));
});

test("settling is deterministic and survives random groups", () => {
  let seed = 42;
  const random = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff), seed / 0x7fffffff);
  for (let round = 0; round < 200; round++) {
    const size = 2 + Math.floor(random() * 12);
    const ids = Array.from({ length: size }, (_, i) => `member-${String(i).padStart(3, "0")}`);
    const balance: Record<string, number> = {};
    let rest = 0;
    for (const id of ids.slice(1)) rest += balance[id] = Math.floor(random() * 2001) - 1000;
    balance[ids[0]!] = -rest;
    const transfers = settle(net(balance));
    const nonZero = Object.values(balance).filter((v) => v !== 0).length;
    assert.ok(transfers.length <= Math.max(0, nonZero - 1), `${transfers.length} payments for ${nonZero} people`);
    assert.ok(Object.values(applyTransfers(balance, transfers)).every((v) => v === 0));
    const shuffled = new Map([...net(balance)].reverse());
    assert.deepEqual(settle(shuffled), transfers, "the order the balances arrive in doesn't matter");
  }
});

// ---- the server's rules ----

const member = (id: string, role: Member["role"] = "editor"): Member => ({ id, name: id, role, status: "active", joinedAt: 0 });
/** Anna, Bob and Carl are in the group, unless `statuses` says otherwise (and names anyone else who was). */
function context(author: Member, entries: Record<string, ReturnType<RuleContext["entry"]>> = {}, statuses: Record<string, Member["status"]> = {}): RuleContext {
  const members = new Map([ANNA, BOB, CARL, ...Object.keys(statuses)].map((id) => [id, { ...member(id), status: statuses[id] ?? "active" }]));
  return { author, member: (id) => members.get(id), entry: (id) => entries[id] };
}
const anna = member(ANNA, "owner");
const rule = (kind: string, body: unknown, ctx = context(anna), id = "expense-0001", v?: number) => canApply({ id, kind, body, v }, ctx);

test("a correct expense of each kind is accepted", () => {
  assert.equal(rule("expense.add", expense("expense-0001", 1000, ANNA, [ANNA, BOB, CARL])), true);
  assert.equal(rule("expense.add", expense("expense-0001", 1000, ANNA, [], { split: { mode: "exact" }, owed: { [ANNA]: 250, [BOB]: 750 } })), true);
  assert.equal(rule("expense.add", expense("expense-0001", 1000, BOB, [], { split: { mode: "shares", weights: { [ANNA]: 2, [CARL]: 1 } } })), true);
});

test("the split has to add up, and to be what its kind says", () => {
  assert.match(String(rule("expense.add", expense("e", 1000, ANNA, [], { split: { mode: "exact" }, owed: { [ANNA]: 250, [BOB]: 700 } }))), /add up/);
  assert.match(String(rule("expense.add", expense("e", 1000, ANNA, [], { owed: { [ANNA]: 900, [BOB]: 100 } }))), /equal split/);
  assert.match(String(rule("expense.add", expense("e", 900, ANNA, [], { split: { mode: "shares", weights: { [ANNA]: 2, [BOB]: 1 } }, owed: { [ANNA]: 300, [BOB]: 600 } }))), /match the shares/);
  assert.match(String(rule("expense.add", expense("e", 1000, ANNA, [], { split: { mode: "exact" }, owed: { [ANNA]: 1000, [BOB]: 0 } }))), /owes something/);
});

test("amounts are whole, positive and bounded; descriptions and dates are real", () => {
  const base = expense("expense-0001", 1000, ANNA, [ANNA, BOB]);
  assert.match(String(rule("expense.add", { ...base, amount: 10.5, owed: { [ANNA]: 5.25, [BOB]: 5.25 } })), /whole number/);
  assert.match(String(rule("expense.add", { ...base, amount: 0, owed: { [ANNA]: 0, [BOB]: 0 } })), /above zero/);
  assert.match(String(rule("expense.add", { ...base, amount: -1000, owed: { [ANNA]: -500, [BOB]: -500 } })), /whole number|above zero/);
  assert.match(String(rule("expense.add", { ...base, amount: 1e15, owed: { [ANNA]: 5e14, [BOB]: 5e14 } })), /whole number/);
  assert.match(String(rule("expense.add", { ...base, owed: { [ANNA]: 1500, [BOB]: -500 } })), /whole cents/);
  assert.match(String(rule("expense.add", { ...base, description: "  " })), /description/);
  assert.match(String(rule("expense.add", { ...base, description: "x".repeat(141) })), /description/);
  assert.match(String(rule("expense.add", { ...base, date: "2026-02-30" })), /date/);
  assert.match(String(rule("expense.add", { ...base, owed: {} })), /at least one/);
  assert.match(String(rule("expense.add", "nope")), /not an expense/);
  assert.match(String(rule("expense.add", { ...base, split: { mode: "by-vibes" } })), /unknown kind of split/);
});

test("everyone in an expense has to be in the group", () => {
  assert.match(String(rule("expense.add", expense("expense-0001", 1000, DANA, [ANNA, BOB]))), /paid isn't in this group/);
  assert.match(String(rule("expense.add", expense("expense-0001", 1000, ANNA, [ANNA, DANA]))), /split isn't in this group/);
  assert.match(String(rule("payment.add", { from: ANNA, to: DANA, amount: 100, date: "2026-11-26" })), /two people in this group/);
});

test("viewers, unknown kinds and unknown versions are refused", () => {
  const body = expense("expense-0001", 1000, ANNA, [ANNA, BOB]);
  assert.match(String(rule("expense.add", body, context(member(BOB, "viewer")))), /can look/);
  assert.match(String(rule("expense.split", body)), /unknown op kind/);
  assert.match(String(rule("expense.add", body, context(anna), "expense-0001", 2)), /unknown op version/);
});

test("edits and removals need an expense that's still there", () => {
  const body = { id: "expense-0001", ...expense("expense-0001", 1000, ANNA, [ANNA, BOB]) };
  assert.match(String(rule("expense.edit", body, context(anna), "op-edit-01")), /no such expense/);
  assert.match(String(rule("expense.edit", body, context(anna, { "expense-0001": { type: "expense", removed: true, createdBy: ANNA } }), "op-edit-01")), /deleted in the meantime/);
  assert.equal(rule("expense.edit", body, context(anna, { "expense-0001": { type: "expense", removed: false, createdBy: ANNA } }), "op-edit-01"), true);
  // The equal split is checked against the expense's id, not the edit op's.
  assert.deepEqual(parseExpense(body, "expense-0001") !== "", true);
  assert.match(String(rule("expense.remove", { id: "payment-0001" }, context(anna, { "payment-0001": { type: "payment", removed: false, createdBy: ANNA } }))), /no such expense/);
  assert.equal(rule("payment.remove", { id: "payment-0001" }, context(anna, { "payment-0001": { type: "payment", removed: false, createdBy: ANNA } })), true);
  assert.equal(rule("expense.remove", { id: "expense-0001" }, context(anna, { "expense-0001": { type: "expense", removed: true, createdBy: ANNA } })), true, "removing twice is harmless");
});

test("an expense may carry the id of a picture, and nothing longer than an id", () => {
  const body = expense("expense-0001", 1000, ANNA, [ANNA, BOB]);
  const parsed = parseExpense({ ...body, icon: "taxi" }, "expense-0001");
  assert.equal(typeof parsed === "string" ? parsed : parsed.icon, "taxi");
  const plain = parseExpense(body, "expense-0001");
  assert.equal(typeof plain !== "string" && "icon" in plain, false, "no icon chosen, none stored");
  assert.match(String(parseExpense({ ...body, icon: "x".repeat(41) }, "expense-0001")), /short id/);
  assert.match(String(parseExpense({ ...body, icon: "<img>" }, "expense-0001")), /short id/);
  assert.equal(rule("expense.add", { ...body, icon: "wine-glass" }), true);
});

test("payments are between two different members", () => {
  assert.equal(rule("payment.add", { from: BOB, to: ANNA, amount: 100, date: "2026-11-26" }), true);
  assert.match(String(rule("payment.add", { from: BOB, to: BOB, amount: 100, date: "2026-11-26" })), /one person to another/);
  assert.match(String(rule("payment.add", { from: BOB, to: ANNA, amount: 0, date: "2026-11-26" })), /above zero/);
});

test("the server's table follows adds, edits and removes", () => {
  assert.deepEqual(entryChange({ id: "expense-0001", kind: "expense.add", body: {} }), { id: "expense-0001", type: "expense", removed: false });
  assert.deepEqual(entryChange({ id: "op-000002", kind: "payment.remove", body: { id: "payment-0001" } }), { id: "payment-0001", type: "payment", removed: true });
  assert.deepEqual(entryChange({ id: "op-000003", kind: "expense.edit", body: { id: "expense-0001" } }), { id: "expense-0001", type: "expense", removed: false, edited: true });
});

test("an edit made without having seen someone else's newer change is refused; a run of one's own edits isn't", () => {
  const body = { id: "expense-0001", ...expense("expense-0001", 1000, ANNA, [ANNA, BOB]) };
  const changed = (changedSeq?: number, changedBy?: string) => context(anna, { "expense-0001": { type: "expense", removed: false, createdBy: ANNA, changedSeq, changedBy } });
  const edit = (ctx: RuleContext, seen?: number) => canApply({ id: "op-edit-01", kind: "expense.edit", body, seen }, ctx);
  assert.match(String(edit(changed(7, BOB), 5)), /changed this expense in the meantime/);
  assert.equal(edit(changed(7, BOB), 7), true, "had seen it");
  assert.equal(edit(changed(7, ANNA), 5), true, "her own edit, made after this one but sent before it");
  assert.equal(edit(changed(7, BOB)), true, "a client that doesn't say what it had seen: the last edit wins, as before");
  assert.equal(edit(changed(undefined, undefined), 0), true, "nothing known about the expense's last change");
});

test("only whoever added an expense or a payment may change or delete it, not whoever paid", () => {
  // Anna entered a dinner Bob paid for; Bob entered a payment from Carl to Anna.
  const body = { id: "expense-0001", ...expense("expense-0001", 1000, BOB, [ANNA, BOB]) };
  const entries = { "expense-0001": { type: "expense" as const, removed: false, createdBy: ANNA }, "payment-0001": { type: "payment" as const, removed: false, createdBy: BOB } };
  const as = (who: Member) => context(who, entries);
  assert.equal(rule("expense.edit", body, as(anna), "op-edit-01"), true, "the one who entered it, though Bob paid");
  assert.equal(rule("expense.remove", { id: "expense-0001" }, as(anna)), true);
  assert.equal(rule("expense.edit", body, as(member(BOB)), "op-edit-01"), REFUSED.notYours, "Bob paid, but didn't enter it");
  assert.equal(rule("expense.remove", { id: "expense-0001" }, as(member(BOB))), REFUSED.notYours);
  assert.equal(rule("expense.edit", body, as(member(CARL, "admin")), "op-edit-01"), REFUSED.notYours, "an admin is no exception");
  assert.equal(rule("expense.remove", { id: "expense-0001" }, as(member(CARL, "owner"))), REFUSED.notYours, "nor the owner, while Anna is in the group");
  assert.equal(rule("payment.remove", { id: "payment-0001" }, as(member(BOB))), true);
  assert.equal(rule("payment.remove", { id: "payment-0001" }, as(anna)), REFUSED.notYours, "Anna got the money, but Bob recorded it");
  assert.equal(rule("payment.remove", { id: "payment-0001" }, as(member(CARL))), REFUSED.notYours, "nor Carl, who gave it");
  // What doesn't exist is still said as such, and a deleted one as deleted, to anyone.
  assert.match(String(rule("expense.edit", { ...body, id: "expense-0404" }, as(member(BOB)), "op-edit-01")), /no such expense/);
  assert.match(String(rule("expense.edit", body, context(member(BOB), { "expense-0001": { ...entries["expense-0001"], removed: true } }), "op-edit-01")), /deleted in the meantime/);
  // Nobody can change what nobody is known to have added.
  assert.equal(rule("expense.remove", { id: "expense-0001" }, context(anna, { "expense-0001": { type: "expense", removed: false } })), REFUSED.notYours);
  const asker = (me: string | undefined, role: Member["role"] = "editor") => ({ me, role, member: (id: string) => (id === ANNA ? member(ANNA) : undefined) });
  assert.equal(mayChange({ createdBy: ANNA }, asker(ANNA)), true);
  assert.equal(mayChange({ createdBy: ANNA }, asker(BOB)), false);
  assert.equal(mayChange({ createdBy: ANNA }, asker(BOB, "owner")), false);
  assert.equal(mayChange({ createdBy: "" }, asker("", "owner")), false, "a view link has no member id");
  assert.equal(mayChange({}, asker(undefined, "owner")), false);
});

test("once whoever added an entry has left or was removed, the group's owner may change it, and only the owner", () => {
  // Bob entered a taxi and recorded a payment, then left; Carl entered bread and was removed; Dana added a
  // cake as a placeholder's spot that's still waiting for her. Anna is the owner, Emil an admin, Finn an editor.
  const body = (id: string) => ({ id, ...expense(id, 1200, ANNA, [ANNA, BOB]) });
  const entries = {
    "expense-taxi": { type: "expense" as const, removed: false, createdBy: BOB },
    "expense-bread": { type: "expense" as const, removed: false, createdBy: CARL },
    "expense-cake": { type: "expense" as const, removed: false, createdBy: DANA },
    "payment-0001": { type: "payment" as const, removed: false, createdBy: BOB },
    "expense-lost": { type: "expense" as const, removed: false, createdBy: "nobody-0" },
  };
  const statuses = { [BOB]: "left", [CARL]: "removed", [DANA]: "placeholder", [EMIL]: "active", [FINN]: "active" } as const;
  const as = (who: Member, s: Record<string, Member["status"]> = statuses) => context(who, entries, s);
  for (const id of ["expense-taxi", "expense-bread"]) {
    assert.equal(rule("expense.edit", body(id), as(anna), "op-edit-01"), true, `the owner fixes ${id}: whoever added it is gone`);
    assert.equal(rule("expense.remove", { id }, as(anna)), true);
    for (const who of [member(EMIL, "admin"), member(FINN)]) {
      assert.equal(rule("expense.edit", body(id), as(who), "op-edit-01"), REFUSED.notYours, `${who.role}: not the owner`);
      assert.equal(rule("expense.remove", { id }, as(who)), REFUSED.notYours);
    }
  }
  assert.equal(rule("payment.remove", { id: "payment-0001" }, as(anna)), true, "the owner takes back a payment whoever recorded it left behind");
  assert.equal(rule("payment.remove", { id: "payment-0001" }, as(member(EMIL, "admin"))), REFUSED.notYours);
  assert.equal(rule("expense.edit", body("expense-cake"), as(anna), "op-edit-01"), REFUSED.notYours, "a placeholder is still in the group");
  assert.equal(rule("expense.remove", { id: "expense-lost" }, as(anna)), REFUSED.notYours, "nobody known: no");
  // Bob comes back (or someone claims his spot: the same member id): the taxi is his again, and not the owner's.
  const back = { ...statuses, [BOB]: "active" } as const;
  assert.equal(rule("expense.edit", body("expense-taxi"), as(anna, back), "op-edit-01"), REFUSED.notYours);
  assert.equal(rule("payment.remove", { id: "payment-0001" }, as(anna, back)), REFUSED.notYours);
  assert.equal(rule("expense.edit", body("expense-taxi"), as(member(BOB), back), "op-edit-01"), true);
  // The owner who handed the group over and then left: what they added is now the new owner's to fix, not the old one's to keep.
  const handedOver = { ...statuses, [ANNA]: "left", [EMIL]: "active" } as const;
  const annas = { "expense-0001": { type: "expense" as const, removed: false, createdBy: ANNA } };
  assert.equal(rule("expense.remove", { id: "expense-0001" }, context(member(EMIL, "owner"), annas, handedOver)), true);
  assert.equal(rule("expense.remove", { id: "expense-0001" }, context(member(FINN, "admin"), annas, handedOver)), REFUSED.notYours);
  // The stale-edit check still holds for the owner.
  const changed = context(anna, { "expense-taxi": { ...entries["expense-taxi"], changedSeq: 9, changedBy: BOB } }, statuses);
  assert.equal(canApply({ id: "op-edit-01", kind: "expense.edit", body: body("expense-taxi"), seen: 5 }, changed), REFUSED.changed);
});

test("who added what is folded from the log from the start: claims and comebacks keep it, old edits by others stay, new ones are refused", () => {
  // A group from before the rule, its whole log. Anna adds Bob by name; Bob claims his spot (same member id); Bob adds a
  // taxi Anna paid for; Carl, back then, changed Anna's dinner (confirmed: it stays); Bob moves to a new phone; Carl
  // leaves, comes back through a claim link, and his own expense is his again; Dana adds one and is removed.
  const dinner = addExpense(3000, ANNA, [ANNA, BOB, CARL]);
  const taxiId = `op-${String(n + 1).padStart(5, "0")}`;
  const taxi = op("expense.add", expense(taxiId, 1200, ANNA, [ANNA, BOB], { description: "Taxi" }), BOB);
  const carlsOld = op("expense.edit", { id: dinner.id, ...expense(dinner.id, 3300, ANNA, [ANNA, BOB, CARL]) }, CARL);
  const carls = addExpense(900, CARL, [CARL, ANNA]);
  const danas = addExpense(500, DANA, [DANA, ANNA]);
  const log = [
    op("member.add", { name: "Bob" }, ANNA, { id: BOB }),
    dinner,
    op("member.join", { by: ANNA, was: "placeholder" }, BOB),
    taxi,
    carlsOld,
    op("member.claim", { by: ANNA }, BOB),
    carls,
    op("member.remove", { memberId: CARL }, CARL),
    op("member.join", { by: ANNA, was: "left" }, CARL),
    danas,
    op("member.remove", { memberId: DANA }, ANNA),
  ];
  const state = fold(log);
  assert.equal(state.expenses.find((e) => e.id === dinner.id)!.amount, 3300, "Carl's old edit of Anna's dinner is history, and stays");
  assert.equal(state.expenses.find((e) => e.id === dinner.id)!.editedBy, CARL);
  // The rules, asked with what the fold knows (the server reads the same from its log).
  const ctx = (who: Member): RuleContext => ({ ...context(who, {}, { [DANA]: "removed" }), entry: (id) => { const e = state.expenses.find((x) => x.id === id); return e && { type: "expense", removed: false, createdBy: e.createdBy }; } });
  const edit = (who: Member, e: (typeof state.expenses)[number]) => canApply({ id: "op-new-0001", kind: "expense.edit", body: { id: e.id, ...expense(e.id, e.amount + 100, e.payer, Object.keys(e.owed)) } }, ctx(who));
  const [d, t, c, x] = [dinner.id, taxiId, carls.id, danas.id].map((id) => state.expenses.find((e) => e.id === id)!) as [typeof state.expenses[number], typeof state.expenses[number], typeof state.expenses[number], typeof state.expenses[number]];
  assert.equal(edit(anna, d), true, "Anna's dinner is still Anna's after Carl's edit");
  assert.equal(edit(member(CARL), d), REFUSED.notYours, "Carl can't do again what he did before the rule");
  assert.equal(edit(member(BOB), t), true, "Bob entered the taxi after claiming his spot: his, though Anna paid");
  assert.equal(edit(anna, t), REFUSED.notYours, "Anna paid for the taxi, but didn't enter it");
  assert.equal(edit(member(CARL), c), true, "Carl came back as himself: his expense is his again");
  for (const who of [member(BOB), member(CARL, "admin")]) assert.equal(edit(who, x), REFUSED.notYours, "Dana was removed: hers isn't theirs to change");
  assert.equal(edit(anna, x), true, "but the owner may fix it now that Dana is gone");
});

test("a group's currency is a real code, and stays what it is once anything has been added", () => {
  const change = (info: unknown, current: unknown, hasEntries: boolean) => canChangeSettings({ info }, { info: current, hasEntries });
  assert.equal(change({ currency: "JPY" }, { currency: "EUR" }, false), true);
  assert.match(String(change({ currency: "JPY" }, { currency: "EUR" }, true)), /can't change once/);
  assert.equal(change({ currency: "EUR" }, { currency: "EUR" }, true), true, "the same currency again");
  assert.equal(change({ currency: "EUR" }, {}, true), true, "a group without one has been in euros all along");
  assert.match(String(change({ currency: 12 }, { currency: "EUR" }, false)), /three-letter code/);
  assert.match(String(change({ currency: "eur" }, { currency: "EUR" }, false)), /three-letter code/);
  assert.match(String(change({ currency: "ZZZ" }, { currency: "EUR" }, false)), /three-letter code/);
  assert.match(String(change({ currency: "EUR", anything: "goes" }, { currency: "EUR" }, false)), /no field "anything"/);
  assert.equal(change({ currency: "EUR", x: { "acme.theme": "dark" } }, { currency: "EUR" }, true), true);
  assert.match(String(canChangeSettings({}, { info: {}, hasEntries: false })), /settings/);
});

test("a group's usual split leaves people out of a new expense, and can be changed any time", () => {
  const change = (info: unknown, hasEntries = true) => canChangeSettings({ info }, { info: { currency: "EUR" }, hasEntries });
  assert.equal(change({ currency: "EUR", split: { mode: "equal", out: ["ben00002"] } }), true, "with expenses in the group too");
  assert.equal(change({ currency: "EUR", split: { mode: "equal", out: [] } }), true);
  assert.equal(change({ currency: "EUR" }), true, "and taken away again");
  assert.match(String(change({ currency: "EUR", split: { mode: "shares", out: [] } })), /"equal"/);
  assert.match(String(change({ currency: "EUR", split: { mode: "equal", out: ["no"] } })), /member ids/);
  assert.match(String(change({ currency: "EUR", split: { mode: "equal", out: ["ben00002", "ben00002"] } })), /once/);
  assert.match(String(change({ currency: "EUR", split: { mode: "equal", out: [], who: 1 } })), /no field "who"/);
  assert.match(String(change({ currency: "EUR", split: "everyone" })), /object/);

  const people = ["anna0001", "ben00002", "carl0003"];
  assert.deepEqual(usualAmong(people, { currency: "EUR" }), people, "no usual split: everyone");
  assert.deepEqual(usualAmong(people, { split: { mode: "equal", out: ["ben00002"] } }), ["anna0001", "carl0003"]);
  assert.deepEqual(usualAmong(people, { split: { mode: "equal", out: ["zoe00009"] } }), people, "someone who isn't here any more changes nothing");
  assert.deepEqual(usualAmong(["ben00002"], { split: { mode: "equal", out: ["ben00002"] } }), ["ben00002"], "never nobody");
  assert.equal(splitSettingOf({ split: { mode: "equal", out: "ben00002" } }), undefined, "not well-formed: as if there were none");
});

test("a change of the group's settings is in the activity for what it changed", () => {
  const info = (n: number, body: unknown): Op => ({ id: `info000${n}`, kind: "space.info", v: 1, at: n, author: "anna0001", seq: n, body: { info: body } }) as Op;
  const lines = (...ops: Op[]) => ops.reduce((state, op) => groupReducer.apply(state, op), groupReducer.apply(groupReducer.initial, info(0, { currency: "EUR" }))).activity.map((a) => (a.type === "group.split" ? `split:${a.out.join()}` : a.type === "group.currency" ? `currency:${a.currency}` : a.type));
  assert.deepEqual(lines(), ["currency:EUR"]);
  assert.deepEqual(lines(info(1, { currency: "EUR", split: { mode: "equal", out: ["ben00002"] } })), ["currency:EUR", "split:ben00002"], "only the split");
  assert.deepEqual(lines(info(1, { currency: "EUR", split: { mode: "equal", out: ["ben00002"] } }), info(2, { currency: "EUR" })), ["currency:EUR", "split:ben00002", "split:"], "and back to everyone");
  assert.deepEqual(lines(info(1, { currency: "JPY" })), ["currency:EUR", "currency:JPY"]);
  assert.deepEqual(lines(info(1, { currency: "EUR" })), ["currency:EUR"], "nothing changed, nothing said");
  const first = groupReducer.apply(groupReducer.initial, info(1, { currency: "EUR", split: { mode: "equal", out: ["ben00002"] } })).activity.map((a) => a.type);
  assert.deepEqual(first, ["group.split"], "a group's first settings op that sets a split isn't a change of currency");
});

// ---- export ----

test("the CSV has a row per expense and payment, and the balances", () => {
  const state: GroupState = fold([
    addExpense(1000, ANNA, [ANNA, BOB], { description: 'Pizza, "the good one"' }),
    op("payment.add", { from: BOB, to: ANNA, amount: 200, date: "2026-11-27" }, BOB),
    addExpense(300, BOB, [ANNA, BOB], { description: "=SUM(A1)", date: "2026-11-25" }),
  ]);
  const members = [{ ...member(ANNA), name: "Anna" }, { ...member(BOB), name: "Bob" }, { ...member(CARL), name: "Carl" }];
  const lines = toCsv(state, members, "EUR").trim().split("\r\n");
  assert.equal(lines[0], "Date,Type,Description,Paid by,Amount,Currency,Anna,Bob");
  assert.equal(lines[1], "2026-11-25,Expense,'=SUM(A1),Bob,3.00,EUR,1.50,1.50");
  assert.equal(lines[2], '2026-11-26,Expense,"Pizza, ""the good one""",Anna,10.00,EUR,5.00,5.00');
  assert.equal(lines[3], "2026-11-27,Payment,Bob paid Anna,Bob,2.00,EUR,2.00,");
  assert.equal(lines[4], ",Balance,above zero: is owed; below: owes,,,EUR,1.50,-1.50");
});

// ---- from a form to an op ----

test("a draft becomes a body the rules accept, for each kind of split", async () => {
  const { draftExpense } = await import("./index.ts");
  const base = { description: "Groceries", amount: 1000, payer: ANNA, date: "2026-11-26" };
  const equal = draftExpense({ ...base, split: { mode: "equal", among: [ANNA, BOB, CARL, ANNA] } }, "expense-0001");
  assert.equal(typeof equal, "object");
  assert.equal(rule("expense.add", equal), true);
  const exact = draftExpense({ ...base, split: { mode: "exact", amounts: { [ANNA]: 400, [BOB]: 600, [CARL]: 0 } } }, "expense-0001");
  assert.deepEqual((exact as ExpenseBody).owed, { [ANNA]: 400, [BOB]: 600 });
  assert.equal(rule("expense.add", exact), true);
  const shares = draftExpense({ ...base, split: { mode: "shares", weights: { [ANNA]: 1, [BOB]: 2, [CARL]: 0 } } }, "expense-0001");
  assert.deepEqual((shares as ExpenseBody).owed, { [ANNA]: 333, [BOB]: 667 });
  assert.equal(rule("expense.add", shares), true);
  assert.match(String(draftExpense({ ...base, split: { mode: "exact", amounts: { [ANNA]: 400, [BOB]: 500 } } }, "e")), /add up/);
  assert.match(String(draftExpense({ ...base, split: { mode: "equal", among: [] } }, "e")), /at least one person/);
});

test("initials: two letters, by what a person would call a letter", () => {
  assert.equal(initials("Phil Czek"), "PC");
  assert.equal(initials("Phil"), "Ph");
  assert.equal(initials("  anna maria   von trapp "), "AT");
  assert.equal(initials("p"), "P");
  assert.equal(initials(""), "?");
  assert.equal(initials("Émile"), "Ém");
  assert.equal(initials("李小龍"), "李小");
  assert.equal(initials("👩‍🚀 Sam"), "👩‍🚀S", "an emoji made of several code points is one letter");
  assert.equal(initials("Bartholomew Fitzgerald-Montgomery III"), "BF", "a suffix isn't the last name");
  assert.equal(initials("Martin Luther King Jr."), "MK");
  assert.equal(initials("Henry IV"), "HI", "with two words it's the name");
  assert.equal(initials("🇩🇪"), "🇩🇪");
  const group = groupInitials([
    { id: "a", name: "Phil" },
    { id: "b", name: "Philippa" },
    { id: "c", name: "Paula" },
    { id: "d", name: "Pia Czerny" },
    { id: "e", name: "Per Carlsen" },
  ]);
  assert.deepEqual([...group.values()], ["Phi", "Phi", "Pa", "PCz", "PCa"], "people who would share initials get a third letter");
});

// ---- fields nobody knows ----

test("a body has the fields the app knows, and nothing else", () => {
  const body = expense("expense-0001", 1000, ANNA, [ANNA, BOB]);
  assert.match(String(parseExpense({ ...body, note: "hi" }, "expense-0001")), /no field "note"/);
  assert.match(String(parseExpense({ ...body, id: "expense-0001" }, "expense-0001")), /no field "id"/);
  assert.equal(typeof parseExpense({ ...body, id: "expense-0001" }, "expense-0001", "edit"), "object");
  assert.match(String(parseExpense({ ...body, split: { mode: "equal", weights: {} } }, "expense-0001")), /a split has no field "weights"/);
  assert.match(String(parseExpense({ ...body, split: { mode: "equal", blob: "x".repeat(9000) } }, "expense-0001")), /a split has no field/);
  assert.match(String(parsePayment({ from: ANNA, to: BOB, amount: 100, date: "2026-11-26", memo: "x" })), /a payment has no field "memo"/);
  assert.match(String(rule("expense.add", { ...body, padding: "y".repeat(5000) })), /no field "padding"/);
  const there = context(anna, { "expense-0001": { type: "expense", removed: false, createdBy: ANNA }, "payment-0001": { type: "payment", removed: false, createdBy: ANNA } });
  assert.match(String(rule("expense.remove", { id: "expense-0001", why: "x".repeat(5000) }, there)), /a removal has no field "why"/);
  assert.match(String(rule("payment.remove", { id: "payment-0001", why: "x" }, there)), /a removal has no field "why"/);
  assert.equal(rule("expense.remove", { id: "expense-0001" }, there), true);
});

test("a client's own fields go in `x`: short keys, plain JSON, at most 1 KB", () => {
  const body = expense("expense-0001", 1000, ANNA, [ANNA, BOB]);
  const kept = parseExpense({ ...body, x: { "acme.category": "food", "acme.receipt": { id: 7, pages: [1, 2] } } }, "expense-0001");
  assert.deepEqual((kept as ExpenseBody).x, { "acme.category": "food", "acme.receipt": { id: 7, pages: [1, 2] } });
  assert.equal("x" in (parseExpense(body, "expense-0001") as ExpenseBody), false);
  assert.match(String(parseExpense({ ...body, x: "food" }, "expense-0001")), /"x" is an object/);
  assert.match(String(parseExpense({ ...body, x: ["food"] }, "expense-0001")), /"x" is an object/);
  assert.match(String(parseExpense({ ...body, x: { "Not A Key": 1 } }, "expense-0001")), /short lower-case names/);
  assert.match(String(parseExpense({ ...body, x: { blob: "y".repeat(MAX_EXTENSION_BYTES) } }, "expense-0001")), /at most 1024 bytes/);
  // Bytes, not characters: 400 "€" are 1200 bytes.
  assert.match(String(parseExpense({ ...body, x: { blob: "€".repeat(400) } }, "expense-0001")), /at most 1024 bytes/);
  assert.equal(rule("expense.add", { ...body, x: { "acme.category": "food" } }), true);
  assert.deepEqual((parsePayment({ from: ANNA, to: BOB, amount: 100, date: "2026-11-26", x: { "acme.ref": "abc" } }) as { x?: unknown }).x, { "acme.ref": "abc" });
  assert.deepEqual(parseExtension(undefined), undefined);
});

test("an edit by a client that has never heard of `x` keeps it; `null` removes a key", () => {
  const add = addExpense(3000, ANNA, [ANNA, BOB], { icon: "pizza", x: { "acme.category": "food", "other.tag": 1 } });
  // Our own app's edit: no `x` in it at all.
  const plain = op("expense.edit", { id: add.id, ...expense(add.id, 4000, ANNA, [ANNA, BOB]) }, BOB);
  let state = fold([add, plain]);
  assert.equal(state.expenses[0]!.amount, 4000);
  assert.deepEqual(state.expenses[0]!.x, { "acme.category": "food", "other.tag": 1 });
  // (The picture is the expense's own field: an edit without one takes it off.)
  assert.equal(state.expenses[0]!.icon, undefined);
  // A client changes its own key, removes another, and leaves the rest.
  state = groupReducer.apply(state, op("expense.edit", { id: add.id, ...expense(add.id, 4000, ANNA, [ANNA, BOB], { x: { "acme.category": "drinks", "other.tag": null, "acme.new": true } }) }));
  assert.deepEqual(state.expenses[0]!.x, { "acme.category": "drinks", "acme.new": true });
  state = groupReducer.apply(state, op("expense.edit", { id: add.id, ...expense(add.id, 4000, ANNA, [ANNA, BOB], { x: { "acme.category": null, "acme.new": null } }) }));
  assert.equal(state.expenses[0]!.x, undefined);
  assert.deepEqual(mergeExtension({ a: 1 }, undefined), { a: 1 });
  // An op with a field nobody knows isn't folded at all: the server would never have taken it.
  assert.equal(fold([op("expense.add", { ...expense("op-junk", 1000, ANNA, [ANNA]), junk: 1 })]).expenses.length, 0);
});

// ---- avatars (an experiment) ----

test("an avatar is one's own: it's folded for whoever wrote the op, and only its shape is checked", () => {
  const state = fold([op("avatar.set", { animal: "fox" }, ANNA), op("avatar.set", { animal: "frog" }, BOB), op("avatar.set", { animal: "wolf" }, ANNA)]);
  assert.deepEqual(state.avatars, { [ANNA]: "wolf", [BOB]: "frog" });
  assert.equal(state.activity.length, 0);
  assert.equal(rule("avatar.set", { animal: "fox" }), true);
  // Any short id: a newer app may know animals this one doesn't, and shows its own pick for them.
  assert.equal(rule("avatar.set", { animal: "axolotl" }), true);
  assert.match(String(rule("avatar.set", { animal: "A Fox!" })), /short id/);
  assert.match(String(rule("avatar.set", { animal: "fox", memberId: BOB })), /an avatar has no field "memberId"/);
  assert.match(String(rule("avatar.set", { animal: "fox" }, context(member(BOB, "viewer")))), /can look/);
  assert.deepEqual(fold([op("avatar.set", { animal: "fox", for: BOB }, ANNA)]).avatars, {});
});

test("folding many ops at once (applyAll) gives the same state as one at a time, whatever the log holds", () => {
  // A mixed log, the same every run: additions, edits (some of expenses that don't exist), removals, duplicates,
  // payments, avatars, the kit's member and settings ops, unknown kinds, a newer version, bodies that don't parse,
  // and the last stretch still pending.
  let seed = 7;
  const next = (k: number) => ((seed = (seed * 1103515245 + 12345) % 2147483648), seed % k);
  const people = [ANNA, BOB, CARL, DANA];
  const ids: string[] = [];
  const payments: string[] = [];
  const log: Op[] = [];
  for (let i = 0; i < 600; i++) {
    const who = people[next(4)]!;
    const pending = i > 520 ? { seq: undefined } : {};
    const pick = next(14);
    if (pick < 5) {
      const o = addExpense(100 + next(5000), who, people.slice(0, 2 + next(3)), { description: `thing ${i}` });
      log.push({ ...o, ...pending });
      ids.push(o.id);
    } else if (pick === 5 && ids.length) log.push(op("expense.add", (log.find((o) => o.id === ids[0])!.body), who, { id: ids[0]!, ...pending }));
    else if (pick === 6 && ids.length) {
      const id = next(5) ? ids[next(ids.length)]! : "op-nothere";
      log.push(op("expense.edit", { id, ...expense(id, 200 + next(900), who, people, { description: `edited ${i}`, ...(next(2) ? { x: { "acme.n": i } } : {}) }) }, who, pending));
    } else if (pick === 7 && ids.length) log.push(op("expense.remove", { id: ids.splice(next(ids.length), 1)[0] }, who, pending));
    else if (pick === 8) {
      const o = op("payment.add", { from: who, to: who === ANNA ? BOB : ANNA, amount: 100 + next(400), date: "2026-11-27" }, who, pending);
      log.push(o);
      payments.push(o.id);
    } else if (pick === 9 && payments.length) log.push(op("payment.remove", { id: payments.splice(next(payments.length), 1)[0] }, who, pending));
    else if (pick === 10) log.push(op("avatar.set", { animal: ["fox", "owl", "cat"][next(3)] }, who, pending));
    else if (pick === 11) log.push(op(["member.add", "member.name", "member.remove", "space.title", "space.info", "member.join"][next(6)]!, { name: `N${i}`, memberId: who, title: `T${i}`, info: { currency: "CHF" }, by: ANNA }, who, pending));
    else if (pick === 12) log.push(op(next(2) ? "expense.someday" : "expense.add", next(2) ? { nonsense: true } : expense("x", 100, who, people), who, { ...pending, ...(next(3) ? {} : { v: 2 }) }));
    else log.push(op("payment.add", { from: who, to: who, amount: 5, date: "2026-11-27" }, who, pending));
  }
  const oneByOne = log.reduce(groupReducer.apply, groupReducer.initial);
  assert.ok(oneByOne.expenses.length > 50 && oneByOne.unread > 0 && oneByOne.activity.length > 300, "the log exercises the fold");
  assert.deepEqual(groupReducer.applyAll(groupReducer.initial, log), oneByOne);
  // In pieces, as the client folds them (the log on opening, then a batch from the server, then the pending ops).
  const pieces = [log.slice(0, 200), log.slice(200, 201), log.slice(201, 521), log.slice(521)].reduce(groupReducer.applyAll, groupReducer.initial);
  assert.deepEqual(pieces, oneByOne);
  // Nothing that changes anything: the same state back.
  assert.equal(groupReducer.applyAll(oneByOne, [op("expense.someday", {}, ANNA, { seq: undefined })]), oneByOne);
});
