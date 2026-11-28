// Open Cost Split from a terminal: the same groups, the same core (`src/core`), the same server-side rules as
// the web app. A bot or a script would look the same.
//
//   pnpm cli link '<transfer url>'                 add your groups from the app ("Use on another device or CLI")
//   pnpm cli join '<invite url>' --name Phil       accept an invite (or a claim link, or a view-only link)
//   pnpm cli ls
//   pnpm cli show <group>                          expenses, balances, who owes whom
//   pnpm cli add <group> <amount> <description…>   [--paid-by <name>] [--split <how>] [--date YYYY-MM-DD]
//   pnpm cli settle <group>                        who should pay whom
//   pnpm cli settle <group> <from> <to> [amount]   record that payment
//   pnpm cli export <group>                        the group as CSV
//   pnpm cli watch <group>                         print changes as they happen
//
// <group>: the start of its id, or its title. <name>: a member's name, or "me".
// --split: nothing = equally between everyone; "anna,bob" = equally between them;
//          "anna=12.50,bob=7.50" = exact amounts; "anna:2,bob:1" = by shares.
//
// Quote the links: they contain a #. Keys and data live in ~/.costsplit (or $SPACES_DIR). The server is
// taken from the first link you paste, or from $SPACES_URL.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { acceptLink, configure, inspectLink, openSpace, parseLink, store, uid, type SpaceClient } from "@peetzweg/spaces-kit/client";
import { isPresent, type Member } from "@peetzweg/spaces-kit/protocol";
import { fileStorage } from "@peetzweg/spaces-kit/node";
import { balances, currencyOf, draftExpense, formatMoney, groupReducer, parseAmount, settle, today, toCsv, totals, type Activity, type ExpenseDraft, type GroupState } from "../src/core/index.ts";

const dir = process.env.SPACES_DIR ?? join(homedir(), ".costsplit");
const serverFile = join(dir, "server.txt");
mkdirSync(dir, { recursive: true, mode: 0o700 });

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

function savedServer() {
  try {
    return readFileSync(serverFile, "utf8").trim();
  } catch {
    return undefined;
  }
}

/** Point the kit at the server and at this directory. A pasted link says where the server is. */
function setUp(link?: string) {
  const baseUrl = process.env.SPACES_URL ?? savedServer() ?? (link ? parseLink(link)?.origin : undefined);
  if (!baseUrl) fail("No server yet. Start with: link '<transfer url>'  or  join '<invite url>' --name <you>");
  if (!savedServer()) writeFileSync(serverFile, baseUrl);
  configure({ baseUrl, storage: fileStorage(dir) });
}

/** A group on this device, by the start of its id or by its title. */
async function find(wanted = "") {
  const spaces = await store.spaces();
  const hits = spaces.filter((s) => (wanted && s.id.startsWith(wanted)) || s.title.toLowerCase() === wanted.toLowerCase());
  if (hits.length !== 1) fail(hits.length ? `"${wanted}" matches ${hits.length} groups; use the id from ls` : `No group "${wanted}" on this device. Try: ls`);
  return hits[0]!;
}

type Client = SpaceClient<GroupState>;

/** Open a group and wait until it's in step with the server (or say that it isn't). */
async function open(wanted: string | undefined): Promise<Client> {
  const space = await find(wanted);
  const client = openSpace(space.id, groupReducer);
  if (!(await client.whenSynced())) console.error(client.view.status === "denied" ? "(no access any more: showing this device's copy)" : "(offline: showing this device's copy)");
  return client;
}

const currency = (client: Client) => currencyOf(client.view.space?.info);
const money = (client: Client, minor: number, sign = false) => formatMoney(minor, currency(client), { sign });
const nameOf = (client: Client, id: string | undefined) => {
  const m = client.view.members.find((x) => x.id === id);
  if (!m) return "someone";
  return (m.name || "someone") + (m.status === "placeholder" ? " (not joined yet)" : m.status === "active" ? "" : " (left)");
};

/** A member by name ("me" is yourself): exactly, or else by the start of it. */
function who(client: Client, wanted: string): Member {
  if (wanted.toLowerCase() === "me") {
    const me = client.view.members.find((m) => m.id === client.view.space?.me);
    if (me) return me;
  }
  const lower = wanted.toLowerCase();
  const members = client.view.members;
  const exact = members.filter((m) => m.name.toLowerCase() === lower);
  const hits = exact.length ? exact : members.filter((m) => m.name.toLowerCase().startsWith(lower));
  const present = hits.filter(isPresent);
  const pick = present.length ? present : hits;
  if (pick.length !== 1) fail(pick.length ? `"${wanted}" matches ${pick.map((m) => m.name).join(", ")}` : `Nobody called "${wanted}" in this group. There's: ${members.filter(isPresent).map((m) => m.name).join(", ")}`);
  return pick[0]!;
}

/** `--split`: see the top of the file. */
function parseSplit(client: Client, text: string | undefined): ExpenseDraft["split"] {
  if (!text) return { mode: "equal", among: client.view.members.filter(isPresent).map((m) => m.id) };
  const parts = text.split(",").map((p) => p.trim()).filter(Boolean);
  if (parts.every((p) => p.includes("="))) {
    return { mode: "exact", amounts: Object.fromEntries(parts.map((p) => {
      const [name = "", amount = ""] = p.split("=");
      return [who(client, name).id, parseAmount(amount, currency(client)) ?? fail(`"${amount}" isn't an amount`)];
    })) };
  }
  if (parts.every((p) => p.includes(":"))) {
    return { mode: "shares", weights: Object.fromEntries(parts.map((p) => {
      const [name = "", weight = ""] = p.split(":");
      return [who(client, name).id, /^\d+$/.test(weight) ? Number(weight) : fail(`"${weight}" isn't a number of shares`)];
    })) };
  }
  if (parts.some((p) => /[=:]/.test(p))) fail("--split is all names, all name=amount, or all name:shares");
  return { mode: "equal", among: parts.map((p) => who(client, p).id) };
}

/** Send one op and say how it went: stored here first, like in the app; the server may still refuse it. */
async function send(client: Client, kind: string, body: unknown, done: string, id?: string) {
  const opId = await client.dispatch(kind, body, { id });
  const synced = await client.whenSynced();
  const refused = client.view.rejected.find((r) => r.id === opId);
  if (refused) await client.dismissRejected(opId);
  console.log(refused ? `refused: ${refused.reason}` : synced ? done : `${done} (saved on this device; it syncs the next time a command connects)`);
  client.close();
  if (refused) process.exit(1);
}

function printBalances(client: Client) {
  const net = balances(client.view.state);
  const rows = client.view.members.filter((m) => isPresent(m) || net.get(m.id)).map((m) => ({ name: nameOf(client, m.id), amount: net.get(m.id) ?? 0 }));
  const width = Math.max(0, ...rows.map((r) => r.name.length));
  console.log("\nBalances");
  for (const r of rows) console.log(`  ${r.name.padEnd(width)}  ${money(client, r.amount, true).padStart(12)}  ${r.amount > 0 ? "is owed" : r.amount < 0 ? "owes" : "settled"}`);
}

function printSettle(client: Client) {
  const transfers = settle(balances(client.view.state));
  console.log(transfers.length ? "\nTo settle up" : "\nEveryone is settled up.");
  for (const t of transfers) console.log(`  ${nameOf(client, t.from)} pays ${nameOf(client, t.to)} ${money(client, t.amount)}`);
  return transfers;
}

function describe(client: Client, a: Activity): string {
  const by = nameOf(client, a.by);
  switch (a.type) {
    case "expense.add":
      return `${by} added "${a.description}" (${money(client, a.amount)})`;
    case "expense.edit":
      return `${by} changed "${a.description}" (${money(client, a.amount)})`;
    case "expense.remove":
      return `${by} deleted "${a.description}" (${money(client, a.amount)})`;
    case "payment.add":
      return `${nameOf(client, a.from)} paid ${nameOf(client, a.to)} ${money(client, a.amount)}`;
    case "payment.remove":
      return `${by} took back the payment of ${money(client, a.amount)} from ${nameOf(client, a.from)} to ${nameOf(client, a.to)}`;
    case "member.add":
      return `${by} added ${a.name}`;
    case "member.remove":
      return a.memberId === a.by ? `${by} left` : `${by} removed ${nameOf(client, a.memberId)}`;
    case "member.name":
      return `${by} renamed ${a.memberId === a.by ? "themselves" : "someone"} to ${a.name}`;
    case "group.title":
      return `${by} renamed the group to "${a.title}"`;
    case "group.currency":
      return `${by} set the currency to ${a.currency}`;
    case "member.join": {
      const via = a.inviter ? `, invited by ${nameOf(client, a.inviter)}` : "";
      return `${by} ${a.was === "placeholder" ? "claimed their spot" : a.was ? "is back" : "joined"}${via}`;
    }
    case "member.claim":
      return `${by} is on a new device now${a.inviter ? `, with ${nameOf(client, a.inviter)}'s link` : ""}`;
  }
}

const [command, ...args] = process.argv.slice(2);
const flag = (name: string) => (args.includes(`--${name}`) ? args.splice(args.indexOf(`--${name}`), 2)[1] : undefined);

switch (command) {
  case "link":
  case "join": {
    const name = flag("name");
    const url = args[0] ?? fail(`Usage: ${command} '<url>'${command === "join" ? " --name <you>" : ""}`);
    if (!parseLink(url)) fail("That isn't a link from the app. Quote it: the part after # matters.");
    setUp(url);
    // Ask first what the link is for: only joining as someone new needs a name.
    const { kind, preview } = await inspectLink(url);
    if (preview && preview.status !== "ok" && !preview.member) fail(`This link ${{ used: "was already used", revoked: "was revoked", expired: "has expired" }[preview.status]}.`);
    if (kind === "invite" && !preview?.member && !name) fail(`${preview?.invite?.invitedBy ?? "Someone"} invited you to "${preview?.space?.title}". Join with: join '<url>' --name <you>`);
    const added = await acceptLink(url, name);
    for (const id of added) console.log(`${kind === "view" ? "watching" : "joined"}  ${id.slice(0, 8)}  ${(await store.space(id))?.title}`);
    if (!added.length) fail("Nothing was added: the link was already used, or is more than an hour old.");
    break;
  }
  case "ls": {
    setUp();
    for (const s of await store.spaces()) console.log(`${s.id.slice(0, 8)}  ${s.title}  ${currencyOf(s.info)}  (${s.denied ? "no access" : s.viewToken ? "watching" : (s.role ?? "local")})`);
    break;
  }
  case "show": {
    setUp();
    const client = await open(args[0]);
    const { state } = client.view;
    console.log(`${client.view.space?.title}  (${currency(client)}, ${client.view.members.filter(isPresent).length} people, ${money(client, totals(state).spent)} spent)`);
    console.log(state.expenses.length ? "\nExpenses" : "\nNo expenses yet.");
    for (const e of [...state.expenses].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.createdAt - b.createdAt)))
      console.log(`  ${e.date}  ${money(client, e.amount).padStart(12)}  ${e.description}  (${nameOf(client, e.payer)} paid, split ${e.split.mode === "equal" ? "equally" : e.split.mode === "exact" ? "by amounts" : "by shares"} between ${Object.keys(e.owed).length})`);
    if (state.payments.length) console.log("\nPayments");
    for (const p of state.payments) console.log(`  ${p.date}  ${money(client, p.amount).padStart(12)}  ${nameOf(client, p.from)} paid ${nameOf(client, p.to)}`);
    printBalances(client);
    printSettle(client);
    client.close();
    break;
  }
  case "add": {
    setUp();
    const [paidBy, split, date] = [flag("paid-by"), flag("split"), flag("date")];
    const [group, amountText, ...words] = args;
    const description = words.join(" ").trim();
    if (!group || !amountText || !description) fail("Usage: add <group> <amount> <description…> [--paid-by <name>] [--split <how>] [--date YYYY-MM-DD]");
    const client = await open(group);
    const amount = parseAmount(amountText, currency(client)) ?? fail(`"${amountText}" isn't an amount in ${currency(client)}`);
    const payer = paidBy ? who(client, paidBy).id : (client.view.space?.me ?? fail("This is a view-only link: nothing can be added."));
    // The expense's id decides who gets a leftover cent, so it's made before the op is.
    const id = uid();
    const body = draftExpense({ description, amount, payer, date: date ?? today(), split: parseSplit(client, split) }, id);
    if (typeof body === "string") fail(body);
    await send(client, "expense.add", body, `added  ${money(client, amount)}  ${description}  (${nameOf(client, payer)} paid, between ${Object.keys(body.owed).length})`, id);
    break;
  }
  case "settle": {
    setUp();
    const client = await open(args[0]);
    if (args.length < 3) {
      printBalances(client);
      if (printSettle(client).length) console.log(`\nRecord one with: settle ${args[0]} <from> <to> [amount]`);
      client.close();
      break;
    }
    const [from, to] = [who(client, args[1]!), who(client, args[2]!)];
    const suggested = settle(balances(client.view.state)).find((t) => t.from === from.id && t.to === to.id)?.amount;
    const amount = args[3] ? parseAmount(args[3], currency(client)) : suggested;
    if (!amount) fail(args[3] ? `"${args[3]}" isn't an amount` : `${from.name} doesn't owe ${to.name} anything; give an amount to record a payment anyway`);
    await send(client, "payment.add", { from: from.id, to: to.id, amount, date: today() }, `recorded  ${from.name} paid ${to.name} ${money(client, amount)}`);
    break;
  }
  case "export": {
    setUp();
    const client = await open(args[0]);
    process.stdout.write(toCsv(client.view.state, client.view.members, currency(client)));
    client.close();
    break;
  }
  case "watch": {
    setUp();
    const client = await open(args[0]);
    let shown = 0;
    const print = () => {
      const feed = client.view.state.activity;
      for (const a of feed.slice(shown)) console.log(`${new Date(a.at).toISOString().slice(0, 16).replace("T", " ")}  ${describe(client, a)}`);
      shown = feed.length;
    };
    print();
    client.subscribe(print); // until Ctrl-C
    break;
  }
  default:
    console.log("Commands: link '<url>' | join '<url>' --name <you> | ls | show <group> | add <group> <amount> <description> [--paid-by <name>] [--split <how>] | settle <group> [<from> <to> [amount]] | export <group> | watch <group>");
}
