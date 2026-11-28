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

test("an edit made offline, after someone else's newer edit, is refused instead of undoing it", async () => {
  const { o, b, owner, expenseId } = await group();
  await b.wait((m) => m.t === "ops" && m.ops.some((op: { id: string }) => op.id === expenseId));
  const seenByOlivia = seqOf(o, expenseId);
  // Bob changes the amount to 60.00 €, online.
  const fresh = await b.push("expense.edit", { id: expenseId, ...dinner(expenseId, owner.memberId, 6000) }, { seen: seqOf(b, expenseId) });
  assert.ok(fresh.ok, fresh.reason);
  // Olivia's typo fix was made days ago, offline, from the 50.00 € version.
  const stale = await o.push("expense.edit", { id: expenseId, ...dinner(expenseId, owner.memberId, 5000, "Dinner (typo fixed)") }, { seen: seenByOlivia, at: Date.now() - 3 * 864e5 });
  assert.equal(stale.ok, false);
  assert.equal(stale.reason, "someone else changed this expense in the meantime");
  // Having seen Bob's edit, hers goes through.
  const after = await o.push("expense.edit", { id: expenseId, ...dinner(expenseId, owner.memberId, 6000, "Dinner (typo fixed)") }, { seen: seqOf(o, fresh.id) });
  assert.ok(after.ok, after.reason);
});

test("several edits of one's own made offline all go through", async () => {
  const { o, owner, expenseId } = await group();
  const seen = seqOf(o, expenseId);
  for (const amount of [5100, 5200, 5300]) assert.ok((await o.push("expense.edit", { id: expenseId, ...dinner(expenseId, owner.memberId, amount) }, { seen })).ok);
});

test("a client that doesn't say what it had seen still has its edit taken: the last one wins, as before", async () => {
  const { o, b, owner, expenseId } = await group();
  assert.ok((await b.push("expense.edit", { id: expenseId, ...dinner(expenseId, owner.memberId, 6000) })).ok);
  assert.ok((await o.push("expense.edit", { id: expenseId, ...dinner(expenseId, owner.memberId, 5000) })).ok);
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
  const bobsEdit = await b.push("expense.edit", { id: expenseId, ...dinner(expenseId, owner.memberId, 6000) });
  assert.ok(bobsEdit.ok);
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
      { id: expenseId, changed_seq: seqOf(o, bobsEdit.id), changed_by: bob.memberId },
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
