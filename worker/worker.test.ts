// The group's server (`ExpenseGroup`) with the kit around it, in one Node process: what the Worker
// decides that the shared rules can't on their own. Reproductions from the review of 2026-11-27.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { Sock, join, key, newAuth, req, serve, space, type Auth } from "@peetzweg/spaces-kit/testing";
import { draftExpense, type ExpenseBody } from "../src/core/index.ts";
import worker, { ExpenseGroup } from "./index.ts";

const ns = serve(ExpenseGroup as never);

function dinner(id: string, payer: string, amount: number, description = "Dinner"): ExpenseBody {
  const body = draftExpense({ description, amount, payer, date: "2026-11-20", split: { mode: "equal", among: [payer] } }, id);
  if (typeof body === "string") throw new Error(body);
  return body;
}

/** A group with Olivia (owner) and Bob, both connected, and one expense of 50.00 € by Olivia. */
async function group() {
  const { id, owner } = await space({ currency: "EUR" });
  const bob = await join(id, owner, "Bob");
  const o = (await Sock.open(id, key(owner)))!;
  const b = (await Sock.open(id, key(bob)))!;
  const expenseId = randomUUID();
  assert.ok((await o.push("expense.add", dinner(expenseId, owner.memberId, 5000), { id: expenseId })).ok);
  return { id, owner, bob, o, b, expenseId };
}

const seqOf = (s: Sock, opId: string) => s.ops().find((op) => op.id === opId)?.seq as number;

/**
 * An edit by someone else, as a group from before 2026-11-30 has them in its log: the space took edits of
 * anyone's expense then, and refuses them now. Written the way the space wrote it then, op and table.
 */
function editFromBefore(id: string, author: string, body: unknown) {
  const db = ns.db(id);
  const opId = randomUUID();
  const { seq } = db.prepare("INSERT INTO kit_ops (id, kind, v, body, author, at) VALUES (?, 'expense.edit', 1, ?, ?, ?) RETURNING seq").get(opId, JSON.stringify(body), author, Date.now()) as { seq: number };
  db.prepare("UPDATE entries SET changed_seq = ?, changed_by = ? WHERE id = ?").run(seq, author, (body as { id: string }).id);
  return { id: opId, seq };
}

test("an edit made offline, after someone else's newer edit, is refused instead of undoing it", async () => {
  const { id, o, b, owner, bob, expenseId } = await group();
  await b.wait((m) => m.t === "ops" && m.ops.some((op: { id: string }) => op.id === expenseId));
  const seenByOlivia = seqOf(o, expenseId);
  // Bob changed the amount to 60.00 €, back when anyone could (today the space refuses it: below).
  assert.equal((await b.push("expense.edit", { id: expenseId, ...dinner(expenseId, owner.memberId, 6000) }, { seen: seqOf(b, expenseId) })).reason, "only whoever added this can change it");
  const fresh = editFromBefore(id, bob.memberId, { id: expenseId, ...dinner(expenseId, owner.memberId, 6000) });
  // Olivia's typo fix was made days ago, offline, from the 50.00 € version.
  const stale = await o.push("expense.edit", { id: expenseId, ...dinner(expenseId, owner.memberId, 5000, "Dinner (typo fixed)") }, { seen: seenByOlivia, at: Date.now() - 3 * 864e5 });
  assert.equal(stale.ok, false);
  assert.equal(stale.reason, "someone else changed this expense in the meantime");
  // Having seen Bob's edit, hers goes through.
  const after = await o.push("expense.edit", { id: expenseId, ...dinner(expenseId, owner.memberId, 6000, "Dinner (typo fixed)") }, { seen: fresh.seq });
  assert.ok(after.ok, after.reason);
});

test("several edits of one's own made offline all go through", async () => {
  const { o, owner, expenseId } = await group();
  const seen = seqOf(o, expenseId);
  for (const amount of [5100, 5200, 5300]) assert.ok((await o.push("expense.edit", { id: expenseId, ...dinner(expenseId, owner.memberId, amount) }, { seen })).ok);
});

test("a client that doesn't say what it had seen still has its edit taken: the last one wins, as before", async () => {
  const { id, o, owner, bob, expenseId } = await group();
  editFromBefore(id, bob.memberId, { id: expenseId, ...dinner(expenseId, owner.memberId, 6000) });
  assert.ok((await o.push("expense.edit", { id: expenseId, ...dinner(expenseId, owner.memberId, 5000) })).ok);
});

test("only whoever added an expense or a payment may change or delete it, whoever paid, whatever their role", async () => {
  const { id, owner, bob, o, b, expenseId } = await group();
  const refused = "only whoever added this can change it";
  // Olivia's dinner: Bob can't touch it, though he's in it.
  assert.equal((await b.push("expense.edit", { id: expenseId, ...dinner(expenseId, owner.memberId, 1) })).reason, refused);
  assert.equal((await b.push("expense.remove", { id: expenseId })).reason, refused);
  // Bob enters a taxi Olivia paid for: his to change, not hers, though she's the owner.
  const taxi = randomUUID();
  assert.ok((await b.push("expense.add", dinner(taxi, owner.memberId, 1200, "Taxi"), { id: taxi })).ok);
  assert.equal((await o.push("expense.edit", { id: taxi, ...dinner(taxi, owner.memberId, 1300, "Taxi") })).reason, refused);
  assert.equal((await o.push("expense.remove", { id: taxi })).reason, refused);
  assert.ok((await b.push("expense.edit", { id: taxi, ...dinner(taxi, owner.memberId, 1300, "Taxi") })).ok);
  // A payment: whoever recorded it takes it back, not whoever got the money.
  const paid = await b.push("payment.add", { from: bob.memberId, to: owner.memberId, amount: 500, date: "2026-11-30" });
  assert.ok(paid.ok);
  assert.equal((await o.push("payment.remove", { id: paid.id })).reason, refused);
  assert.ok((await b.push("payment.remove", { id: paid.id })).ok);
  // Her own: as before.
  assert.ok((await o.push("expense.edit", { id: expenseId, ...dinner(expenseId, owner.memberId, 5100) })).ok);
  assert.ok((await o.push("expense.remove", { id: expenseId })).ok);
  // Nothing refused is in the log.
  const log = ns.db(id).prepare("SELECT kind, author FROM kit_ops WHERE kind LIKE 'expense.%' OR kind LIKE 'payment.%' ORDER BY seq").all().map((r) => ({ ...r }));
  assert.deepEqual(log, [
    { kind: "expense.add", author: owner.memberId },
    { kind: "expense.add", author: bob.memberId },
    { kind: "expense.edit", author: bob.memberId },
    { kind: "payment.add", author: bob.memberId },
    { kind: "payment.remove", author: bob.memberId },
    { kind: "expense.edit", author: owner.memberId },
    { kind: "expense.remove", author: owner.memberId },
  ]);
});

test("who added an expense is the same member after a new device or coming back; once they're gone, the owner may fix it, and nobody else", async () => {
  const { id, owner, bob, o, b } = await group();
  const refused = "only whoever added this can change it";
  const carl = await join(id, owner, "Carl");
  const c = (await Sock.open(id, key(carl)))!;
  const mine = randomUUID();
  assert.ok((await b.push("expense.add", dinner(mine, bob.memberId, 800, "Bread"), { id: mine })).ok);
  const paid = await b.push("payment.add", { from: bob.memberId, to: carl.memberId, amount: 300, date: "2026-11-30" });
  assert.ok(paid.ok);
  b.close();
  // Bob's new phone, through Olivia's link: the same member, so the bread is still his.
  const link = async () => (await req("POST", `/api/spaces/${id}/invites`, { kind: "personal", memberId: bob.memberId }, owner)).data.token as string;
  const phone = newAuth();
  const claimed = await req("POST", `/api/spaces/${id}/join`, { token: await link(), ...phone });
  assert.equal(claimed.data.memberId, bob.memberId);
  const b2 = (await Sock.open(id, key({ memberId: bob.memberId, key: phone.key })))!;
  assert.ok((await b2.push("expense.edit", { id: mine, ...dinner(mine, bob.memberId, 900, "Bread") })).ok, "after a new device");
  // While he's in, the owner can't touch it.
  assert.equal((await o.push("expense.edit", { id: mine, ...dinner(mine, bob.memberId, 1, "Bread") })).reason, refused);
  // He leaves: now Olivia, the owner, may fix his bread; Carl, still in, may not.
  assert.equal((await req("POST", `/api/spaces/${id}/leave`, undefined, { memberId: bob.memberId, key: phone.key })).status, 200);
  assert.ok((await o.push("expense.edit", { id: mine, ...dinner(mine, bob.memberId, 850, "Bread") })).ok, "the owner, once he's gone");
  assert.equal((await c.push("expense.edit", { id: mine, ...dinner(mine, bob.memberId, 1, "Bread") })).reason, refused, "a member still in: no");
  assert.equal((await c.push("expense.remove", { id: mine })).reason, refused);
  assert.equal((await c.push("payment.remove", { id: paid.id })).reason, refused, "Carl got the money, but Bob recorded it");
  // He comes back through a claim link: himself again, so it's his, and no longer the owner's.
  const back = newAuth();
  assert.equal((await req("POST", `/api/spaces/${id}/join`, { token: await link(), ...back })).data.memberId, bob.memberId);
  const b3 = (await Sock.open(id, key({ memberId: bob.memberId, key: back.key })))!;
  assert.equal((await o.push("expense.edit", { id: mine, ...dinner(mine, bob.memberId, 1, "Bread") })).reason, refused, "he's back");
  assert.ok((await b3.push("expense.edit", { id: mine, ...dinner(mine, bob.memberId, 1000, "Bread") })).ok, "after coming back");
  // Olivia removes him: the owner may fix his bread and take back his payment; Carl still may not.
  assert.ok((await o.push("member.remove", { memberId: bob.memberId })).ok);
  assert.equal((await c.push("expense.remove", { id: mine })).reason, refused);
  assert.ok((await o.push("payment.remove", { id: paid.id })).ok, "the owner takes back what a removed member recorded");
  assert.ok((await o.push("expense.remove", { id: mine })).ok);
});

test("an owner who hands the group over and leaves: the new owner may fix what they added, an admin may not", async () => {
  const { id, owner, o, expenseId } = await group();
  const carl = await join(id, owner, "Carl");
  const c = (await Sock.open(id, key(carl)))!;
  const dana = await join(id, owner, "Dana");
  assert.ok((await o.push("member.role", { memberId: dana.memberId, role: "admin" })).ok);
  const d = (await Sock.open(id, key(dana)))!;
  assert.ok((await o.push("space.owner", { memberId: carl.memberId })).ok);
  assert.equal((await req("POST", `/api/spaces/${id}/leave`, undefined, owner)).status, 200);
  assert.equal((await d.push("expense.edit", { id: expenseId, ...dinner(expenseId, owner.memberId, 1) })).reason, "only whoever added this can change it", "an admin isn't the owner");
  assert.ok((await c.push("expense.edit", { id: expenseId, ...dinner(expenseId, owner.memberId, 5500) })).ok, "the new owner");
});

test("a group from before keeps its history: an edit someone else made then stays in the log, and the rule reads who added what from the log", async () => {
  const { id, owner, bob, o, expenseId } = await group();
  editFromBefore(id, bob.memberId, { id: expenseId, ...dinner(expenseId, owner.memberId, 6000, "Dinner, Bob's numbers") });
  ns.restart(id);
  const fresh = (await Sock.open(id, key(owner as Auth)))!;
  const edits = fresh.ops().filter((op) => op.kind === "expense.edit");
  assert.deepEqual(edits.map((op) => [op.author, op.body.amount]), [[bob.memberId, 6000]], "still there, as it was");
  // The dinner is still Olivia's to change, and still not Bob's.
  assert.ok((await fresh.push("expense.edit", { id: expenseId, ...dinner(expenseId, owner.memberId, 5000) })).ok);
  const b = (await Sock.open(id, key(bob as Auth)))!;
  assert.equal((await b.push("expense.edit", { id: expenseId, ...dinner(expenseId, owner.memberId, 6000) })).reason, "only whoever added this can change it");
  assert.ok(o);
});

test("the currency can't change once there's an expense, and has to be a real one", async () => {
  const { o, owner } = await group();
  assert.equal((await o.push("space.info", { info: { currency: "JPY" } })).reason, "the currency can't change once there are expenses");
  assert.equal((await o.push("space.info", { info: { currency: 12, anything: "goes" } })).ok, false);
  assert.ok((await o.push("space.info", { info: { currency: "EUR" } })).ok, "the same one again is fine");
  // A group with nothing in it yet can still pick.
  const empty = await space({ currency: "EUR" });
  const e = (await Sock.open(empty.id, key(empty.owner)))!;
  assert.ok((await e.push("space.info", { info: { currency: "JPY" } })).ok);
  assert.equal((await e.push("space.info", { info: { currency: "QQQ" } })).reason, "the currency is a three-letter code, like EUR");
  assert.ok(owner);
});

test("once every expense is deleted, the currency can change again", async () => {
  const { o, expenseId } = await group();
  assert.ok((await o.push("expense.remove", { id: expenseId })).ok);
  assert.ok((await o.push("space.info", { info: { currency: "GBP" } })).ok);
});

test("a group from before learns who last changed each expense from its log", async () => {
  const { id, owner, bob, o, b, expenseId } = await group();
  await b.wait((m) => m.t === "ops" && m.ops.some((op: { id: string }) => op.id === expenseId));
  const bobsEdit = editFromBefore(id, bob.memberId, { id: expenseId, ...dinner(expenseId, owner.memberId, 6000) });
  const other = randomUUID();
  assert.ok((await o.push("expense.add", dinner(other, owner.memberId, 1000, "Taxi"), { id: other })).ok);
  // Put the tables back the way the deployed version left them: one migration, no columns for who changed what.
  const db = ns.db(id);
  const rows = db.prepare("SELECT id, type, removed FROM entries").all() as { id: string; type: string; removed: number }[];
  db.exec("DROP TABLE entries");
  db.exec("CREATE TABLE entries (id TEXT PRIMARY KEY, type TEXT NOT NULL, removed INTEGER NOT NULL DEFAULT 0)");
  for (const r of rows) db.prepare("INSERT INTO entries (id, type, removed) VALUES (?, ?, ?)").run(r.id, r.type, r.removed);
  db.exec("UPDATE kit_meta SET value = '1' WHERE key = 'appSchema'");
  ns.restart(id);
  ns.get(id); // wakes, and brings its tables up to date

  const after = db.prepare("SELECT id, changed_seq, changed_by FROM entries ORDER BY changed_seq").all();
  assert.deepEqual(
    after.map((r) => ({ ...r })),
    [
      { id: other, changed_seq: seqOf(o, other), changed_by: owner.memberId },
      { id: expenseId, changed_seq: bobsEdit.seq, changed_by: bob.memberId },
    ].sort((x, y) => x.changed_seq - y.changed_seq),
  );
  // And the rule works on it: Olivia's edit from before Bob's is refused.
  const o2 = (await Sock.open(id, key(owner as Auth)))!;
  const stale = await o2.push("expense.edit", { id: expenseId, ...dinner(expenseId, owner.memberId, 4000) }, { seen: seqOf(o, expenseId) });
  assert.equal(stale.reason, "someone else changed this expense in the meantime");
});

test("someone joining or changing phone between seeing an expense and editing it doesn't make the edit stale", async () => {
  const { id, owner, bob, o, expenseId } = await group();
  const seen = seqOf(o, expenseId);
  // Carl joins through Bob's link, and Bob moves to a new phone through Olivia's.
  const carl = await join(id, bob, "Carl");
  const claim = await req("POST", `/api/spaces/${id}/invites`, { kind: "personal", memberId: bob.memberId }, owner);
  assert.equal((await req("POST", `/api/spaces/${id}/join`, { token: claim.data.token, ...newAuth() })).status, 200);
  await o.wait((m) => m.t === "ops" && m.ops.some((op: { kind: string }) => op.kind === "member.claim"));
  const records = o.ops().filter((op) => op.seq > seen && (op.kind === "member.join" || op.kind === "member.claim"));
  assert.deepEqual(
    records.map((op) => [op.kind, op.author, op.body]),
    [
      ["member.join", carl.memberId, { by: bob.memberId }],
      ["member.claim", bob.memberId, { by: owner.memberId }],
    ],
  );
  const edit = await o.push("expense.edit", { id: expenseId, ...dinner(expenseId, owner.memberId, 4500) }, { seen });
  assert.ok(edit.ok, edit.reason);
  assert.equal((ns.db(id).prepare("SELECT count(*) AS n FROM entries").get() as { n: number }).n, 1, "the group's own table only knows expenses and payments");
});

test("a file under /assets/ that isn't there is a 404 kept nowhere, not the app's page, and so is an unknown address under /api/; the app's routes and real files are as before", async () => {
  // The asset store as Cloudflare runs it here: the page for anything it doesn't have (single-page-application).
  const page = () => new Response("<!doctype html>", { headers: { "content-type": "text/html" } });
  const ASSETS = { fetch: async (r: Request) => (new URL(r.url).pathname === "/assets/real.js" ? new Response("x", { headers: { "content-type": "text/javascript" } }) : page()) };
  const env = { ASSETS } as never;
  const get = (path: string) => worker.fetch(new Request(`https://split.example${path}`) as never, env);
  const missing = await get("/assets/index-OLD.js");
  assert.equal(missing.status, 404);
  assert.equal(missing.headers.get("cache-control"), "no-store");
  assert.equal((await get("/assets/real.js")).headers.get("content-type"), "text/javascript");
  assert.equal((await get("/api/nothing-here")).status, 404, "an address under /api/ the kit doesn't know");
  const route = await get("/g/abc");
  assert.equal(route.status, 200);
  assert.equal(route.headers.get("content-type"), "text/html");
});
