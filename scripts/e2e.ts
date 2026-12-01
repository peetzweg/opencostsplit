// End-to-end check of Open Cost Split against a running server: "devices" holding their own member ids and
// keys talk to the real API and Durable Objects over plain fetch and WebSocket, the way a client
// written by someone else would. Then the CLI, as a child process, and the kit's client in Node.
//   BASE=http://localhost:5175 pnpm e2e
// Works against `vite dev` or the deployed Worker. Creates three groups and deletes them again.
import { execFile, spawn } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { configure, createLocalSpace, openSpace, peekSpace, publishSpace, store, uid } from "@peetzweg/spaces-kit/client";
import { fileStorage } from "@peetzweg/spaces-kit/node";
import { isInformationalKind, type Member, type Op } from "@peetzweg/spaces-kit/protocol";
import { balances, currencyOf, draftExpense, groupReducer, settle, type ExpenseBody, type ExpenseDraft, type GroupState } from "../src/core/index.ts";

const BASE = (process.env.BASE ?? "http://localhost:5175").replace(/\/$/, "");
const WS_BASE = BASE.replace(/^http/, "ws");
const APP = join(import.meta.dirname, "..");
let failures = 0;
let checks = 0;

function check(name: string, ok: unknown, detail?: unknown) {
  checks++;
  console.log(`${ok ? "✅" : "❌"} ${name}${!ok && detail !== undefined ? `  → ${JSON.stringify(detail)}` : ""}`);
  if (!ok) failures++;
}

type Auth = { memberId: string; key: string };
const newAuth = (): Auth => ({ memberId: randomBytes(16).toString("base64url"), key: randomBytes(32).toString("base64url") });
const newSpaceId = () => randomUUID().replace(/-/g, "");

/** One browser: what it would keep in IndexedDB (an id and key per space), plus helpers. */
class Device {
  auth = new Map<string, Auth>();
  constructor(readonly label: string) {}

  get id() {
    return [...this.auth.values()][0]!.memberId;
  }

  async req(method: string, path: string, body?: unknown, auth: Auth | undefined = this.auth.get(path.split("/")[3] ?? "")) {
    const res = await fetch(BASE + path, {
      method,
      headers: { ...(auth ? { authorization: `Bearer ${auth.memberId}.${auth.key}` } : {}), ...(body ? { "content-type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let data: Record<string, any> = {};
    try {
      data = JSON.parse(text);
    } catch {
      data = { text };
    }
    return { status: res.status, data };
  }

  /** Join the way the client does: offer an id and key, keep them if it works. */
  async join(spaceId: string, token: string, name?: string, offer = newAuth()) {
    const res = await this.req("POST", `/api/spaces/${spaceId}/join`, { token, name, ...offer });
    if (res.status === 200) this.auth.set(spaceId, { memberId: res.data.memberId, key: offer.key });
    return res;
  }

  /** Connected and caught up from seq 0. */
  async live(spaceId: string, protocols?: string[]) {
    const auth = this.auth.get(spaceId);
    const s = await Socket.open(`${WS_BASE}/api/spaces/${spaceId}/ws`, protocols ?? ["spaces.v1", ...(auth ? [`key.${auth.memberId}.${auth.key}`] : [])], this.label);
    s.send({ t: "hello", since: 0 });
    await s.waitFor((m) => m.t === "welcome");
    return s;
  }
}

/** A sync connection that records everything the server says. */
class Socket {
  msgs: any[] = [];
  closed?: { code: number; reason: string };
  private waiters: (() => void)[] = [];

  private constructor(private ws: WebSocket) {
    ws.addEventListener("message", (e) => {
      this.msgs.push(JSON.parse(String(e.data)));
      this.waiters.splice(0).forEach((w) => w());
    });
    ws.addEventListener("close", (e) => {
      this.closed = { code: e.code, reason: e.reason };
      this.waiters.splice(0).forEach((w) => w());
    });
  }

  static open(url: string, protocols: string[], label: string) {
    const ws = new WebSocket(url, protocols);
    return new Promise<Socket>((resolve, reject) => {
      const s = new Socket(ws);
      ws.addEventListener("open", () => resolve(s), { once: true });
      ws.addEventListener("error", () => reject(new Error(`${label}: socket refused`)), { once: true });
    });
  }

  send(msg: unknown) {
    this.ws.send(JSON.stringify(msg));
  }

  async waitFor(pred: (m: any) => boolean, ms = 5000): Promise<any> {
    const deadline = Date.now() + ms;
    while (Date.now() < deadline) {
      const hit = this.msgs.find(pred);
      if (hit) return hit;
      if (this.closed) return undefined;
      await new Promise<void>((r) => {
        this.waiters.push(r);
        setTimeout(r, deadline - Date.now());
      });
    }
    return this.msgs.find(pred);
  }

  /** Push one op and wait for the verdict: true, or the reason it was refused. */
  async push(kind: string, body: unknown, extra: Record<string, unknown> = {}): Promise<{ id: string; ok: boolean; reason?: string }> {
    const op = { id: randomUUID(), kind, body, at: Date.now(), ...extra };
    this.send({ t: "push", ops: [op] });
    const answer = await this.waitFor((m) => (m.t === "ack" && m.ids.includes(op.id)) || (m.t === "reject" && m.id === op.id));
    return { id: op.id, ok: answer?.t === "ack", reason: answer?.reason };
  }

  ops = (): Op[] => this.msgs.filter((m) => m.t === "ops").flatMap((m) => m.ops);
  state = (): GroupState => this.ops().sort((a, b) => a.seq! - b.seq!).reduce(groupReducer.apply, groupReducer.initial);
  got = (id: string) => this.waitFor((m) => m.t === "ops" && m.ops.some((o: any) => o.id === id));
  gotWhere = (pred: (op: Op) => boolean) => this.waitFor((m) => m.t === "ops" && m.ops.some(pred)).then((m) => (m?.ops as Op[] | undefined)?.find(pred));
  members = (): Member[] => this.msgs.filter((m) => m.t === "members" || m.t === "welcome").at(-1)?.members ?? [];
  membersWhere = (pred: (members: Member[]) => boolean) => this.waitFor((m) => (m.t === "members" || m.t === "welcome") && pred(m.members));

  async waitClosed(ms = 4000) {
    const deadline = Date.now() + ms;
    while (!this.closed && Date.now() < deadline) await new Promise((r) => setTimeout(r, 25));
    return this.closed;
  }

  close() {
    this.ws.close();
  }
}

/** Its own data directory, the server from the link, and amounts written the same way on every machine. */
function cliEnv(dir: string) {
  const env: NodeJS.ProcessEnv = { ...process.env, SPACES_DIR: dir, LC_ALL: "en_US.UTF-8", LANG: "en_US.UTF-8" };
  delete env.SPACES_URL;
  return env;
}

/** The CLI as a child process with its own data directory: a separate device. */
function cli(dir: string, ...args: string[]) {
  return new Promise<{ code: number; out: string; err: string }>((resolve) => {
    const env = cliEnv(dir);
    execFile(join(APP, "node_modules/.bin/tsx"), [join(APP, "cli/index.ts"), ...args], { env, timeout: 30_000 }, (error, out, err) => resolve({ code: error ? (typeof error.code === "number" ? error.code : 1) : 0, out, err }));
  });
}

const DAY = "2026-11-26";
/** A correct expense body, made by the same core the app uses. */
function expense(description: string, amount: number, payer: string, split: ExpenseDraft["split"], id: string): ExpenseBody {
  const body = draftExpense({ description, amount, payer, date: DAY, split }, id);
  if (typeof body === "string") throw new Error(body);
  return body;
}
/** Push a correct expense: its id has to be known first, since it decides who gets the leftover cent. */
async function addExpense(s: Socket, description: string, amount: number, payer: string, split: ExpenseDraft["split"]) {
  const id = randomUUID();
  return s.push("expense.add", expense(description, amount, payer, split, id), { id });
}
/** The same amounts for the same people, whatever order the keys come in. */
const same = (a: Record<string, number> | undefined, b: Record<string, number>) => JSON.stringify(Object.entries(a ?? {}).sort()) === JSON.stringify(Object.entries(b).sort());
const plain = (net: Map<string, number>) => Object.fromEntries([...net].filter(([, v]) => v !== 0).sort());

// ------------------------------------------------------------------

const groupId = newSpaceId();
const G = `/api/spaces/${groupId}`;
const alice = new Device("alice");
const bob = new Device("bob");
const carol = new Device("carol");
const dan = new Device("dan");
const stranger = new Device("stranger");

console.log(`Against ${BASE}, group ${groupId}\n`);

// 1. A group is a space with a currency in its info ------------------------------------------------
alice.auth.set(groupId, newAuth());
const created = await alice.req("PUT", G, { title: "Lisbon trip", name: "Alice", info: { currency: "EUR" }, ...alice.auth.get(groupId)! });
check("alice creates a group with a currency", created.status === 200 && created.data.created === true, created);
if (created.status === 429) {
  console.log("\nThis IP has used up its new spaces for the hour (60). Try again later, or clear .wrangler/state locally.");
  process.exit(1);
}
const A = alice.id;
const forBob = await alice.req("POST", `${G}/invites`, { role: "editor" });
const preview = await stranger.req("POST", `${G}/preview`, { token: forBob.data.token });
check("the invite preview shows the group's title and currency before joining", preview.data.preview?.space?.title === "Lisbon trip" && currencyOf(preview.data.preview.space.info) === "EUR" && preview.data.preview.invite?.invitedBy === "Alice", preview.data);
check("bob joins with a name", (await bob.join(groupId, forBob.data.token, "Bob")).status === 200);
const B = bob.id;
const a1 = await alice.live(groupId);
const b1 = await bob.live(groupId);

// 2. Expenses, one of each kind of split -----------------------------------------------------------
const dinner = await addExpense(a1, "Dinner", 9000, A, { mode: "equal", among: [A, B] });
check("an expense split equally is accepted", dinner.ok, dinner);
const taxi = await addExpense(b1, "Taxi", 2500, B, { mode: "exact", amounts: { [A]: 1000, [B]: 1500 } });
check("an expense split by exact amounts is accepted", taxi.ok, taxi);
const wine = await addExpense(a1, "Wine", 1000, A, { mode: "shares", weights: { [A]: 1, [B]: 2 } });
check("an expense split by shares is accepted", wine.ok, wine);
await b1.got(wine.id);
await a1.got(taxi.id);
check("…with the odd cent given to one person, the same on every device", same(a1.state().expenses.find((e) => e.id === wine.id)?.owed, { [A]: 333, [B]: 667 }) && JSON.stringify(a1.state().expenses) === JSON.stringify(b1.state().expenses));
// Dinner: bob owes 45. Taxi: alice owes 10. Wine: bob owes 6.67.
check("both devices fold the same balances", JSON.stringify(plain(balances(a1.state()))) === JSON.stringify(plain(new Map([[A, 4167], [B, -4167]]))) && JSON.stringify(plain(balances(b1.state()))) === JSON.stringify(plain(balances(a1.state()))), plain(balances(a1.state())));
check("ops carry their author, set by the server", a1.ops().find((o) => o.id === taxi.id)?.author === B);

// 3. The server checks every expense: a forged client gets nowhere ---------------------------------
const good = () => expense("Forged", 1000, A, { mode: "equal", among: [A, B] }, "x".repeat(12));
const forge = async (label: string, body: unknown, reason: RegExp, extra: Record<string, unknown> = {}, kind = "expense.add") => {
  const res = await b1.push(kind, body, extra);
  check(`refused: ${label}`, !res.ok && reason.test(res.reason ?? ""), res);
};
await forge("a split that doesn't add up to the total", { ...good(), split: { mode: "exact" }, owed: { [A]: 500, [B]: 400 } }, /add up/);
await forge("an 'equal' split that isn't equal", { ...good(), owed: { [A]: 999, [B]: 1 } }, /equal split/);
await forge("shares whose amounts don't follow the weights", { ...good(), split: { mode: "shares", weights: { [A]: 1, [B]: 1 } }, owed: { [A]: 900, [B]: 100 } }, /match the shares/);
await forge("an amount that isn't whole cents", { ...good(), amount: 10.5, owed: { [A]: 5.25, [B]: 5.25 } }, /whole number/);
await forge("a negative share", { ...good(), split: { mode: "exact" }, owed: { [A]: 1500, [B]: -500 } }, /whole cents/);
await forge("an amount of zero", { ...good(), amount: 0, owed: { [A]: 0, [B]: 0 } }, /above zero/);
await forge("an absurdly large amount", { ...good(), amount: 2 ** 53, owed: { [A]: 2 ** 52, [B]: 2 ** 52 } }, /whole number/);
await forge("a payer who isn't in the group", { ...good(), payer: newAuth().memberId }, /paid isn't in this group/);
const ghost = newAuth().memberId;
await forge("a participant who isn't in the group", { ...good(), split: { mode: "exact" }, owed: { [A]: 500, [ghost]: 500 } }, /split isn't in this group/);
await forge("no description", { ...good(), description: "   " }, /description/);
await forge("a description of 5000 characters", { ...good(), description: "x".repeat(5000) }, /description/);
await forge("a date that isn't one", { ...good(), date: "yesterday" }, /date/);
await forge("an unknown kind of split", { ...good(), split: { mode: "by-vibes" } }, /unknown kind of split/);
await forge("a body that isn't an object", "1000 for dinner", /not an expense/);
await forge("an op version from the future", good(), /unknown op version/, { v: 2 });
await forge("an op kind the app doesn't have", good(), /unknown op kind/, {}, "expense.launder");
await forge("a body over the size limit", { ...good(), description: "x", padding: "y".repeat(20_000) }, /too large/);
// Fields nobody knows: the log isn't free storage, and another client's edit can't drop what it never saw.
await forge("a field the app doesn't have, however small", { ...good(), note: "hi" }, /no field "note"/);
await forge("…or large (8 KB of padding under the op limit)", { ...good(), padding: "y".repeat(8000) }, /no field "padding"/);
await forge("…or tucked into the split", { ...good(), split: { mode: "equal", blob: "y".repeat(4000) } }, /a split has no field "blob"/);
await forge("more than 1 KB in the extension object", { ...good(), x: { "acme.blob": "y".repeat(1100) } }, /at most 1024 bytes/);
await forge("an extension object that isn't one", { ...good(), x: "y".repeat(100) }, /"x" is an object/);
await forge("a payment with a field too many", { from: B, to: A, amount: 100, date: DAY, memo: "y".repeat(2000) }, /a payment has no field "memo"/, {}, "payment.add");
await forge("a removal with a field too many", { id: dinner.id, why: "y".repeat(2000) }, /a removal has no field "why"/, {}, "expense.remove");
check("none of that reached the log or the other device", a1.state().expenses.length === 3 && a1.ops().filter((o) => !isInformationalKind(o.kind)).length === 3);
const bobsJoin = a1.ops().find((o) => o.kind === "member.join");
check("bob's joining is in the log, written by the server: as him, with who made the link", bobsJoin?.author === B && JSON.stringify(bobsJoin.body) === JSON.stringify({ by: A }), bobsJoin);

// 4. Only whoever added an expense edits or deletes it, and only while it's still there --------------
const notHis = await b1.push("expense.edit", { id: dinner.id, ...expense("Dinner and dessert", 10000, A, { mode: "equal", among: [A, B] }, dinner.id) });
check("bob can't edit alice's dinner, though he's in it", !notHis.ok && notHis.reason === "only whoever added this can change it", notHis);
const notHisToDelete = await b1.push("expense.remove", { id: dinner.id });
check("…or delete it", !notHisToDelete.ok && notHisToDelete.reason === "only whoever added this can change it", notHisToDelete);
const edit = await a1.push("expense.edit", { id: dinner.id, ...expense("Dinner and dessert", 10000, A, { mode: "equal", among: [A, B] }, dinner.id) });
check("alice, who added it, can", edit.ok && (await b1.got(edit.id)) && b1.state().expenses.find((e) => e.id === dinner.id)?.amount === 10000, edit);
check("an edit is checked like a new expense", !(await a1.push("expense.edit", { id: dinner.id, ...good(), owed: { [A]: 1, [B]: 1 } })).ok);
const noSuch = await b1.push("expense.edit", { id: randomUUID(), ...good() });
check("editing an expense that never existed is refused", !noSuch.ok && /no such expense/.test(noSuch.reason ?? ""), noSuch);
check("alice can't delete bob's taxi, though she's in it", (await a1.push("expense.remove", { id: taxi.id })).reason === "only whoever added this can change it");
const removed = await b1.push("expense.remove", { id: taxi.id });
check("bob, who added it, deletes it", removed.ok && (await a1.got(removed.id)) && a1.state().expenses.length === 2);
const stale = await b1.push("expense.edit", { id: taxi.id, ...expense("Taxi", 3000, B, { mode: "equal", among: [A, B] }, taxi.id) });
check("editing one that was deleted meanwhile is refused, with the reason", !stale.ok && /deleted in the meantime/.test(stale.reason ?? ""), stale);
check("deleting it a second time (another device was offline) is harmless", (await b1.push("expense.remove", { id: taxi.id })).ok);

// 5. Settling up is its own op ----------------------------------------------------------------------
await a1.got(edit.id);
const before = balances(a1.state());
const suggestion = settle(before);
check("who owes whom: bob pays alice, one payment", suggestion.length === 1 && suggestion[0]!.from === B && suggestion[0]!.to === A && suggestion[0]!.amount === 5667, suggestion);
const partPay = await b1.push("payment.add", { from: B, to: A, amount: 2000, date: DAY });
check("bob records a part payment", partPay.ok && (await a1.got(partPay.id)) && balances(a1.state()).get(B) === -3667, plain(balances(a1.state())));
check("a payment to yourself is refused", !(await b1.push("payment.add", { from: B, to: B, amount: 100, date: DAY })).ok);
check("a payment to someone outside the group is refused", !(await b1.push("payment.add", { from: B, to: ghost, amount: 100, date: DAY })).ok);
check("a payment of nothing is refused", !(await b1.push("payment.add", { from: B, to: A, amount: 0, date: DAY })).ok);
check("an expense can't be deleted as if it were a payment", !(await b1.push("payment.remove", { id: dinner.id })).ok);
check("alice, who got it, can't take bob's payment back", (await a1.push("payment.remove", { id: partPay.id })).reason === "only whoever added this can change it");
const undo = await b1.push("payment.remove", { id: partPay.id });
check("bob, who recorded it, takes it back", undo.ok && (await a1.got(undo.id)) && balances(a1.state()).get(B) === -5667);
const paid = await b1.push("payment.add", { from: B, to: A, amount: 5667, date: DAY });
await a1.got(paid.id);
check("paying the suggested amount settles the group", paid.ok && settle(balances(a1.state())).length === 0 && plain(balances(a1.state())) && Object.keys(plain(balances(a1.state()))).length === 0);

// 6. Friends are equals: anyone can add people and invite them --------------------------------------
const placeholderId = randomUUID();
const lunchId = randomUUID();
// As an offline device would send it: the person and the expense that includes them, in one push.
b1.send({ t: "push", ops: [
  { id: placeholderId, kind: "member.add", body: { name: "Carol" }, at: Date.now() },
  { id: lunchId, kind: "expense.add", body: expense("Lunch", 3000, B, { mode: "equal", among: [A, B, placeholderId] }, lunchId), at: Date.now() },
] });
const batch = await b1.waitFor((m) => m.t === "ack" && m.ids.includes(lunchId));
check("bob (not an admin) adds Carol by name and an expense with her, in one push", batch?.ids.includes(placeholderId) && (await a1.membersWhere((ms) => ms.some((m) => m.id === placeholderId && m.status === "placeholder"))), batch);
await a1.got(lunchId);
check("…and Carol owes her third before she has joined", balances(a1.state()).get(placeholderId) === -1000);
const claim = await bob.req("POST", `${G}/invites`, { memberId: placeholderId });
check("bob makes Carol's claim link", claim.status === 200 && claim.data.invite?.memberId === placeholderId, claim);
const claimPreview = await stranger.req("POST", `${G}/preview`, { token: claim.data.token });
check("its preview says who she'll be", claimPreview.data.preview?.invite?.forName === "Carol" && claimPreview.data.preview.invite.memberId === placeholderId, claimPreview.data);
const claimed = await carol.join(groupId, claim.data.token, "Carol");
check("carol opens it and is that member, debts and all", claimed.status === 200 && claimed.data.memberId === placeholderId && (await a1.membersWhere((ms) => ms.some((m) => m.id === placeholderId && m.status === "active"))));
const C = placeholderId;
const forDan = await bob.req("POST", `${G}/invites`, { role: "editor", kind: "group" });
check("bob makes a link for the group chat", forDan.status === 200 && forDan.data.invite?.kind === "group", forDan);
check("dan joins through it", (await dan.join(groupId, forDan.data.token, "Dan")).status === 200);
const D = dan.id;
check("but bob can't hand out more than he has", (await bob.req("POST", `${G}/invites`, { role: "admin" })).status === 403);
check("…or make a link that takes over the owner", (await bob.req("POST", `${G}/invites`, { memberId: A })).status === 403);
const kick = await b1.push("member.remove", { memberId: D });
check("…or remove people, or rename the group, or change its currency", !kick.ok && !(await b1.push("space.title", { title: "Bob's trip" })).ok && !(await b1.push("space.info", { info: { currency: "USD" } })).ok, kick);
const c1 = await carol.live(groupId);
await c1.got(lunchId);
check("carol, just joined, folds the same balances as alice", JSON.stringify(plain(balances(c1.state()))) === JSON.stringify(plain(balances(a1.state()))) && balances(c1.state()).get(C) === -1000, plain(balances(c1.state())));

// 7. Three people: the fewest payments ---------------------------------------------------------------
// Bob paid lunch (30, three ways). Carol pays 60 for the tram for alice and dan only.
const tram = await addExpense(c1, "Tram passes", 6000, C, { mode: "equal", among: [A, D] });
await a1.got(tram.id);
const net = balances(a1.state());
check("balances: alice −40, bob +20, carol +50, dan −30", JSON.stringify(plain(net)) === JSON.stringify(plain(new Map([[A, -4000], [B, 2000], [C, 5000], [D, -3000]]))), plain(net));
const plan = settle(net);
check("settling four people takes three payments at most, and brings everyone to zero", plan.length <= 3 && (() => {
  const left = new Map(net);
  for (const t of plan) (left.set(t.from, left.get(t.from)! + t.amount), left.set(t.to, left.get(t.to)! - t.amount));
  return [...left.values()].every((v) => v === 0);
})(), plan);

// 8. People who leave stay in the balances -----------------------------------------------------------
// Before he goes, dan adds snacks he bought for himself (nobody else's balance moves).
const d1 = await dan.live(groupId);
const snacks = await addExpense(d1, "Snacks", 800, D, { mode: "equal", among: [D] });
check("dan adds snacks; while he's in, alice (the owner) can't change them", snacks.ok && (await a1.got(snacks.id)) && (await a1.push("expense.remove", { id: snacks.id })).reason === "only whoever added this can change it", snacks);
check("dan leaves", (await dan.req("POST", `${G}/leave`)).status === 200 && (await a1.membersWhere((ms) => ms.find((m) => m.id === D)?.status === "left")));
check("…and still owes his 30", balances(a1.state()).get(D) === -3000 && a1.members().find((m) => m.id === D)?.name === "Dan");
await b1.membersWhere((ms) => ms.find((m) => m.id === D)?.status === "left");
check("now that dan is gone, bob still can't change his snacks", (await b1.push("expense.edit", { id: snacks.id, ...expense("Snacks", 1, D, { mode: "equal", among: [D] }, snacks.id) })).reason === "only whoever added this can change it");
const fixed = await a1.push("expense.edit", { id: snacks.id, ...expense("Snacks", 900, D, { mode: "equal", among: [D] }, snacks.id) });
check("…but alice, the owner, can fix them, and delete them", fixed.ok && (await b1.got(fixed.id)) && (await a1.push("expense.remove", { id: snacks.id })).ok && balances(a1.state()).get(D) === -3000, fixed);
const settleDan = await a1.push("payment.add", { from: D, to: C, amount: 3000, date: DAY });
check("a payment from someone who left can still be recorded", settleDan.ok, settleDan);
check("dan's own key no longer works", (await dan.req("POST", `${G}/invites`, { kind: "device" })).status === 403);

// 9. View-only links see everything and change nothing ----------------------------------------------
const viewLink = await bob.req("POST", `${G}/invites`, { kind: "view", role: "viewer" });
check("bob makes a view-only link", viewLink.status === 200, viewLink);
const v1 = await stranger.live(groupId, ["spaces.v1", `view.${viewLink.data.token}`]);
await v1.got(settleDan.id);
check("a watcher gets the names and the same balances", v1.members().some((m) => m.name === "Carol") && JSON.stringify(plain(balances(v1.state()))) === JSON.stringify(plain(balances(a1.state()))), v1.members().length);
const viewerPush = await v1.push("expense.add", good());
check("…and can't add anything", !viewerPush.ok && /view-only/.test(viewerPush.reason ?? ""), viewerPush);
await a1.push("member.role", { memberId: C, role: "viewer" });
const asViewer = await addExpense(c1, "Sneaky", 500, C, { mode: "equal", among: [A, C] });
check("a member turned viewer can't either, and is told why", !asViewer.ok && /can look/.test(asViewer.reason ?? ""), asViewer);
await a1.push("member.role", { memberId: C, role: "editor" });

// 10. The CLI: the same core, against the same server ------------------------------------------------
{
  const dir = mkdtempSync(join(tmpdir(), "costsplit-cli-"));
  const pass = await alice.req("POST", `${G}/invites`, { kind: "device" });
  const linked = await cli(dir, "link", `${BASE}/transfer#${groupId}.${pass.data.token}`);
  check("cli link: alice's group arrives on the command line", linked.code === 0 && /joined\s+\w{8}\s+Lisbon trip/.test(linked.out), linked);
  const ls = await cli(dir, "ls");
  check("cli ls: lists it with its currency and her role", /Lisbon trip\s+EUR\s+\(owner\)/.test(ls.out), ls);
  const show = await cli(dir, "show", "Lisbon trip");
  check("cli show: expenses, balances and who owes whom", /Dinner and dessert/.test(show.out) && /Tram passes/.test(show.out) && /Balances/.test(show.out) && /Alice\s+-€40\.00\s+owes/.test(show.out) && /Dan \(left\)/.test(show.out) && /To settle up/.test(show.out), show);
  const added = await cli(dir, "add", "Lisbon trip", "12,50", "Pastéis", "de", "nata", "--paid-by", "bob", "--split", "alice,bob");
  const pasteis = await a1.gotWhere((o) => o.kind === "expense.add" && (o.body as ExpenseBody).description === "Pastéis de nata");
  check("cli add: an expense paid by someone else, split equally between two", added.code === 0 && /added\s+€12\.50\s+Pastéis de nata/.test(added.out) && (pasteis?.body as ExpenseBody)?.payer === B && same((pasteis?.body as ExpenseBody).owed, { [A]: 625, [B]: 625 }) && pasteis?.author === A, [added, pasteis]);
  const shares = await cli(dir, "add", "Lisbon trip", "10", "Beer", "--split", "alice:1,bob:2");
  const beer = await a1.gotWhere((o) => o.kind === "expense.add" && (o.body as ExpenseBody).description === "Beer");
  check("cli add --split by shares", shares.code === 0 && same((beer?.body as ExpenseBody)?.owed, { [A]: 333, [B]: 667 }), [shares, beer]);
  const exact = await cli(dir, "add", "Lisbon trip", "10", "Tips", "--split", "alice=4,bob=6", "--date", "2026-11-25");
  const tips = await a1.gotWhere((o) => o.kind === "expense.add" && (o.body as ExpenseBody).description === "Tips");
  check("cli add --split by amounts, with a date", exact.code === 0 && (tips?.body as ExpenseBody)?.date === "2026-11-25" && (tips?.body as ExpenseBody).owed[B] === 600, [exact, tips]);
  const wrong = await cli(dir, "add", "Lisbon trip", "10", "Wrong", "--split", "alice=4,bob=5");
  check("cli add: amounts that don't add up never leave the machine (exit code 2: the command line is wrong)", wrong.code === 2 && /add up/.test(wrong.err), wrong);
  const nobody = await cli(dir, "add", "Lisbon trip", "10", "Nobody", "--paid-by", "zed");
  check("cli add: an unknown name is caught", nobody.code === 1 && /Nobody called "zed"/.test(nobody.err), nobody);
  const plan = await cli(dir, "settle", "Lisbon trip");
  check("cli settle: prints who should pay whom", plan.code === 0 && /To settle up/.test(plan.out) && /pays .* €/.test(plan.out), plan);
  const first = settle(balances(a1.state()))[0]!;
  const nameOf = (id: string) => a1.members().find((m) => m.id === id)!.name;
  const record = await cli(dir, "settle", "Lisbon trip", nameOf(first.from), nameOf(first.to));
  const payment = await a1.gotWhere((o) => o.kind === "payment.add" && (o.body as { from: string; amount: number }).from === first.from && (o.body as { amount: number }).amount === first.amount && o.id !== settleDan.id && o.id !== paid.id);
  check("cli settle <from> <to>: records the suggested payment", record.code === 0 && /recorded/.test(record.out) && payment !== undefined, [record, first]);
  const csv = await cli(dir, "export", "Lisbon trip");
  check("cli export: the group as CSV", csv.code === 0 && csv.out.startsWith("Date,Type,Description,Paid by,Amount,Currency,") && /Expense,Beer,Alice,10\.00,EUR/.test(csv.out) && /,Balance,/.test(csv.out), csv.out.slice(0, 200));

  // watch prints changes as they arrive, until it's stopped.
  const watcher = spawn(join(APP, "node_modules/.bin/tsx"), [join(APP, "cli/index.ts"), "watch", "Lisbon trip"], { env: cliEnv(dir) });
  let watched = "";
  watcher.stdout.on("data", (d) => (watched += d));
  const until = async (re: RegExp, ms = 15_000) => {
    for (const end = Date.now() + ms; Date.now() < end && !re.test(watched); ) await new Promise((r) => setTimeout(r, 100));
    return re.test(watched);
  };
  const caughtUp = await until(/Beer/);
  await addExpense(b1, "Postcards", 400, B, { mode: "equal", among: [A, B] });
  check("cli watch: prints the history, then what happens next", caughtUp && (await until(/Bob added "Postcards" \(€4\.00\)/)), watched.slice(-300));
  watcher.kill();

  // Someone new, joining from the command line with an invite.
  const dir2 = mkdtempSync(join(tmpdir(), "costsplit-cli-"));
  const forEve = await alice.req("POST", `${G}/invites`, { role: "editor" });
  const eveUrl = `${BASE}/join/${groupId}#${forEve.data.token}`;
  const unnamed = await cli(dir2, "join", eveUrl);
  check("cli join without a name, from a script, says what the invite is for and how to join (exit code 2)", unnamed.code === 2 && /Alice invited you to "Lisbon trip"/.test(unnamed.err), unnamed);
  const joined = await cli(dir2, "join", eveUrl, "--name", "Eve");
  check("cli join --name: a new member", joined.code === 0 && /joined/.test(joined.out) && (await a1.membersWhere((ms) => ms.some((m) => m.name === "Eve" && m.status === "active"))), joined);
  const eveAdds = await cli(dir2, "add", "Lisbon", "3", "Coffee");
  check("…who can't find a group by half its title, but can by its id", eveAdds.code === 1 && (await cli(dir2, "add", groupId.slice(0, 8), "3", "Coffee")).code === 0);
  rmSync(dir, { recursive: true });
  rmSync(dir2, { recursive: true });
}

// 11. What the kit's client gained for this app, in Node ---------------------------------------------
const cleanup: (() => Promise<unknown>)[] = [];
{
  const dir = mkdtempSync(join(tmpdir(), "costsplit-kit-"));
  configure({ baseUrl: BASE, storage: fileStorage(dir) });
  const local = await createLocalSpace("Flat", { info: { currency: "EUR" }, name: "Phil" });
  const client = openSpace(local.id, groupReducer);
  await client.open();
  const me = local.me!;
  const flatmate = await client.dispatch("member.add", { name: "Sam" });
  const rentId = uid();
  await client.dispatch("expense.add", expense("Rent", 100001, me, { mode: "equal", among: [me, flatmate] }, rentId), { id: rentId });
  check("dispatch takes an id made beforehand (an expense's split depends on its own id)", client.view.state.expenses[0]?.id === rentId && balances(client.view.state).get(flatmate)! + balances(client.view.state).get(me)! === 0, client.view.state.expenses);
  await client.dispatch("space.info", { info: { currency: "CHF" } });
  await client.dispatch("space.title", { title: "Flat 4b" });
  check("a local group's new currency and title show at once, and are stored", currencyOf(client.view.space?.info) === "CHF" && client.view.space?.title === "Flat 4b" && currencyOf((await store.space(local.id))?.info) === "CHF");
  const peek = await peekSpace(local.id, groupReducer);
  check("peekSpace folds a group from storage without opening it", peek?.state.expenses.length === 1 && peek.members.length === 2 && peek.pending === 4, peek?.pending);
  await publishSpace(local.id);
  cleanup.push(async () => {
    client.close();
    await fetch(`${BASE}/api/spaces/${local.id}`, { method: "DELETE", headers: { authorization: `Bearer ${me}.${local.key}` } });
    rmSync(dir, { recursive: true });
  });
  check("sharing it sends everything made offline, in order, and the server accepts it all", (await client.whenSynced()) && client.view.rejected.length === 0 && client.view.pending === 0 && client.view.state.expenses[0]?.pending === false && client.view.members.some((m) => m.id === flatmate && m.status === "placeholder"), [client.view.status, client.view.pending, client.view.rejected, client.view.members, client.view.state.expenses]);
  check("…and the server's copy has the currency set while offline", currencyOf(client.view.space?.info) === "CHF" && client.view.space?.title === "Flat 4b", client.view.space);

  // Someone who joins can't change the group's settings.
  const invite = await fetch(`${BASE}/api/spaces/${local.id}/invites`, { method: "POST", headers: { authorization: `Bearer ${me}.${local.key}`, "content-type": "application/json" }, body: JSON.stringify({ role: "editor" }) }).then((r) => r.json() as Promise<{ token: string }>);
  const guest = new Device("guest");
  await guest.join(local.id, invite.token, "Guest");
  const g1 = await guest.live(local.id);
  const sneaky = await g1.push("space.info", { info: { currency: "JPY" } });
  check("only the owner changes the currency", !sneaky.ok && currencyOf(client.view.space?.info) === "CHF", sneaky);
  g1.close();
}

// 11b. A client's own fields: kept in `x`, and kept through an edit by a client that doesn't know them -----------
{
  const tagged = await b1.push("expense.add", { ...expense("Museum", 2400, B, { mode: "equal", among: [A, B] }, "m".repeat(12)), x: { "acme.category": "culture", "other.receipt": { id: 7 } } }, { id: "m".repeat(12) });
  check("an expense may carry a client's own fields in `x`", tagged.ok && (await a1.got(tagged.id)) && JSON.stringify(a1.state().expenses.find((e) => e.id === tagged.id)?.x) === JSON.stringify({ "acme.category": "culture", "other.receipt": { id: 7 } }), tagged);
  // Bob again, from a client that doesn't know `x` (only whoever added an expense edits it).
  const plain = await b1.push("expense.edit", { id: tagged.id, ...expense("Museum and coffee", 3000, B, { mode: "equal", among: [A, B] }, tagged.id) });
  const afterPlain = (await a1.got(plain.id)) && a1.state().expenses.find((e) => e.id === tagged.id);
  check("an edit that never mentions `x` (ours) leaves it as it was", plain.ok && afterPlain && afterPlain.amount === 3000 && JSON.stringify(afterPlain.x) === JSON.stringify({ "acme.category": "culture", "other.receipt": { id: 7 } }), afterPlain);
  const own = await b1.push("expense.edit", { id: tagged.id, ...expense("Museum and coffee", 3000, B, { mode: "equal", among: [A, B] }, tagged.id), x: { "acme.category": null, "acme.rating": 5 } });
  const afterOwn = (await a1.got(own.id)) && a1.state().expenses.find((e) => e.id === tagged.id);
  check("a client changes its own keys (null removes one) without touching anyone else's", own.ok && afterOwn && JSON.stringify(afterOwn.x) === JSON.stringify({ "other.receipt": { id: 7 }, "acme.rating": 5 }), afterOwn);
  const gone = await b1.push("expense.remove", { id: tagged.id });
  check("…and the expense goes like any other", gone.ok && (await a1.got(gone.id)) && !a1.state().expenses.some((e) => e.id === tagged.id));
}

// 11c. An avatar of one's own (the animal experiment) ------------------------------------------------------------
{
  const mine = await b1.push("avatar.set", { animal: "fox" });
  check("a member sets their own avatar, and everyone folds it", mine.ok && (await a1.got(mine.id)) && a1.state().avatars[B] === "fox" && a1.state().avatars[A] === undefined, a1.state().avatars);
  const forOther = await b1.push("avatar.set", { animal: "frog", memberId: A });
  check("…but nobody else's", !forOther.ok && /no field "memberId"/.test(forOther.reason ?? ""), forOther);
  check("…and not with anything that isn't a short id", !(await b1.push("avatar.set", { animal: "y".repeat(500) })).ok);
}

// 11d. Links for people: one live link each, a new phone, and "already on the list" ------------------------------
{
  const id = newSpaceId();
  const P = `/api/spaces/${id}`;
  const [anna, ben, cleo, dora] = [new Device("anna"), new Device("ben"), new Device("cleo"), new Device("dora")];
  anna.auth.set(id, newAuth());
  await anna.req("PUT", P, { title: "Flat", name: "Anna", info: { currency: "EUR" }, ...anna.auth.get(id)! });
  const invite = async () => (await anna.req("POST", `${P}/invites`, { role: "editor" })).data.token as string;
  await ben.join(id, await invite(), "Ben");
  await cleo.join(id, await invite(), "Cleo");
  await dora.join(id, await invite(), "Dora");
  const [s1, s2, s3] = [await anna.live(id), await ben.live(id), await cleo.live(id)];
  const emil = await s2.push("member.add", { name: "Emil" });
  const fay = await s2.push("member.add", { name: "Fay" });

  // Not joined yet: sent again, the link before stops working.
  const first = await ben.req("POST", `${P}/invites`, { memberId: emil.id });
  const again = await cleo.req("POST", `${P}/invites`, { memberId: emil.id });
  check("an editor sends a placeholder's link again, and the one before stops working", again.status === 200 && (await stranger.req("POST", `${P}/preview`, { token: first.data.token })).data.preview?.status === "revoked" && (await stranger.req("POST", `${P}/preview`, { token: again.data.token })).data.preview?.status === "ok");

  // Already joined: an editor can make the link, and using it signs the old phone out.
  const forCleo = await ben.req("POST", `${P}/invites`, { memberId: cleo.id });
  check("an editor makes a link for someone who has joined (a new phone)", forCleo.status === 200 && forCleo.data.invite?.memberId === cleo.id, forCleo);
  check("…but not for the owner, and not for themselves", (await ben.req("POST", `${P}/invites`, { memberId: anna.id })).status === 403 && (await ben.req("POST", `${P}/invites`, { memberId: ben.id })).status === 403);
  const cleoNew = new Device("cleo-new");
  const moved = await cleoNew.join(id, forCleo.data.token);
  check("opened on the new phone, it is the same person", moved.status === 200 && moved.data.memberId === cleo.id, moved);
  check("…and the phone they had is signed out", (await s3.waitClosed())?.code === 4003 && (await cleo.req("GET", `${P}/ws`)).status === 403, s3.closed);
  check("…and the link is used up", (await new Device("y").join(id, forCleo.data.token)).status === 410);

  // Someone who left can be brought back by an editor; someone an admin removed can't.
  await dora.req("POST", `${P}/leave`);
  check("an editor makes a link to bring back someone who left", (await ben.req("POST", `${P}/invites`, { memberId: dora.id })).status === 200);
  const gus = new Device("gus");
  await gus.join(id, await invite(), "Gus");
  const removed = await s1.push("member.remove", { memberId: gus.id });
  check("…but not someone the owner removed", removed.ok && (await ben.req("POST", `${P}/invites`, { memberId: gus.id })).status === 403);

  // The group-chat link: whoever is on the list already says so.
  const chat = await ben.req("POST", `${P}/invites`, { kind: "group", role: "editor" });
  const offered = (await stranger.req("POST", `${P}/preview`, { token: chat.data.token })).data.preview?.placeholders ?? [];
  check("a group link's preview offers the names nobody has joined as: Emil and Fay, and nobody who has joined", offered.map((m: any) => m.name).sort().join() === "Emil,Fay", offered);
  const lunch = await addExpense(s2, "Lunch", 3000, ben.id, { mode: "equal", among: [ben.id, fay.id] });
  const fayPhone = new Device("fay");
  const offer = newAuth();
  const asFay = await fayPhone.req("POST", `${P}/join`, { token: chat.data.token, as: fay.id, ...offer });
  fayPhone.auth.set(id, { memberId: asFay.data.memberId, key: offer.key });
  check("Fay joins through it as herself: the member that was added by name", asFay.status === 200 && asFay.data.memberId === fay.id && (await s1.membersWhere((ms) => ms.some((m) => m.id === fay.id && m.status === "active"))), asFay);
  const f1 = await fayPhone.live(id);
  check("…and what was split with her before is hers", lunch.ok && (await f1.got(lunch.id)) && balances(f1.state()).get(fay.id) === -1500, plain(balances(f1.state())));
  check("nobody else gets in as Fay now, nor as anyone who has joined (409)", (await stranger.req("POST", `${P}/join`, { token: chat.data.token, as: fay.id, name: "Fay", ...newAuth() })).status === 409 && (await stranger.req("POST", `${P}/join`, { token: chat.data.token, as: ben.id, name: "Ben", ...newAuth() })).status === 409 && !f1.closed);
  check("…and the preview no longer offers her", ((await stranger.req("POST", `${P}/preview`, { token: chat.data.token })).data.preview?.placeholders ?? []).map((m: any) => m.name).join() === "Emil");
  for (const s of [s1, s2, f1]) s.close();
  await anna.req("DELETE", P);
}

// 12. Clean up ------------------------------------------------------------------------------------------
for (const s of [a1, b1, c1, v1]) s.close();
for (const fn of cleanup) await fn();
check("alice deletes the group", (await alice.req("DELETE", G)).status === 200 && (await stranger.req("POST", `${G}/preview`, { token: forBob.data.token })).status === 404);

console.log(`\n${failures ? `❌ ${failures} of ${checks} failed` : `✅ all ${checks} passed`}`);
process.exit(failures ? 1 : 0);
