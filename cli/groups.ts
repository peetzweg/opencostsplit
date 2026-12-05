/**
 * Groups on this machine, through the kit's client and the app's core: finding one, its people, its
 * entries, sending a change and saying how it went. No questions here (ui.ts, commands.ts ask them).
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { configure, openSpace, parseLink, peekSpace, store, type LocalSpace, type SpaceClient } from "@peetzweg/spaces-kit/client";
import { isPresent, type Member } from "@peetzweg/spaces-kit/protocol";
import { fileStorage } from "@peetzweg/spaces-kit/node";
import { OLD_HOSTS, SITE_URL } from "../app.config.ts";
import { balances, currencyDigits, currencyOf, formatMoney, groupReducer, mayChange, parseAmount, settle, totals, usualAmong, type Activity, type Expense, type ExpenseDraft, type GroupState, type Payment } from "../src/core/index.ts";
import { CliError, NAME, usage } from "./args.ts";
import { daysLeft, unusedUntil } from "../src/view/unused.ts";
import { aside, done, waiting } from "./ui.ts";

export const dir = process.env.SPACES_DIR ?? join(homedir(), ".costsplit");
const serverFile = join(dir, "server.txt");

/**
 * Where the app lived before (app.config.ts, OLD_HOSTS) is the same server as where it lives now: one Worker
 * answers at both. Keys and groups are kept per directory and space, never per address, so a machine's groups
 * there are its groups here. An old address, saved or in a pasted link, is read as today's.
 */
export const currentServer = (url: string) => {
  const trimmed = url.trim().replace(/\/+$/, "");
  try {
    return OLD_HOSTS.includes(new URL(trimmed).host) ? SITE_URL : trimmed;
  } catch {
    return trimmed;
  }
};

/** The server this machine uses, if it has one. Saved as the app's old address, it's written down again as today's, quietly. */
function savedServer() {
  let saved: string | undefined;
  try {
    saved = readFileSync(serverFile, "utf8").trim() || undefined;
  } catch {
    return undefined;
  }
  if (!saved || currentServer(saved) === saved) return saved;
  try {
    writeFileSync(serverFile, currentServer(saved));
  } catch {
    // Read-only: still today's address for this run.
  }
  return currentServer(saved);
}

/**
 * Point the kit at the server and at this machine's directory. The server: $SPACES_URL, else the one this
 * machine already uses, else the one a pasted link points at, else the app's own. It's written down
 * only once something is on it (`keep`), so looking around first doesn't tie this machine to a server.
 */
export function setUp({ link, keep = false }: { link?: string; keep?: boolean } = {}) {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const saved = savedServer();
  const origin = link ? parseLink(link)?.origin : undefined;
  const linked = origin && currentServer(origin);
  if (!process.env.SPACES_URL && saved && linked && saved !== linked)
    throw new CliError(`That link is for ${linked}, and this machine's groups are on ${saved}. For another server, use another directory: SPACES_DIR=~/.costsplit-other`);
  const baseUrl = process.env.SPACES_URL ?? saved ?? linked ?? SITE_URL;
  if (keep && !saved) writeFileSync(serverFile, baseUrl);
  configure({ baseUrl, storage: fileStorage(dir) });
  return baseUrl;
}

export type Client = SpaceClient<GroupState>;

/** A group's place in the list: a member, watching, signed out, removed for being unused, or only on this machine. */
export function standing(s: LocalSpace): "member" | "watching" | "no access" | "removed" | "local" {
  if (s.denied === "unused") return "removed";
  if (s.denied) return "no access";
  if (s.viewToken) return "watching";
  if (!s.shared) return "local";
  return "member";
}

/** Groups you can change things in: a member here (or one only on this machine). */
export const canWrite = (s: LocalSpace) => standing(s) === "member" || standing(s) === "local";

/** A group on this machine, by the start of its id or by its title (any case). */
export async function find(wanted: string, which: (s: LocalSpace) => boolean = () => true): Promise<LocalSpace> {
  const spaces = (await store.spaces()).filter(which);
  const lower = wanted.toLowerCase();
  const byTitle = spaces.filter((s) => s.title.toLowerCase() === lower);
  const hits = byTitle.length ? byTitle : spaces.filter((s) => wanted && s.id.startsWith(wanted));
  if (hits.length === 1) return hits[0]!;
  if (hits.length) throw new CliError(`"${wanted}" matches ${hits.length} groups; use the start of an id from: ${NAME} ls`);
  throw new CliError(`No group "${wanted}" on this machine. See: ${NAME} ls`);
}

/** A balance per group, read from this machine's copy without connecting. */
export async function myBalance(s: LocalSpace) {
  const peek = await peekSpace(s.id, groupReducer);
  return peek && s.me ? (balances(peek.state).get(s.me) ?? 0) : 0;
}

/** Open a group and wait until it's in step with the server, or say that it isn't. */
export async function open(space: LocalSpace): Promise<{ client: Client; synced: boolean }> {
  const client = openSpace(space.id, groupReducer);
  const synced = space.shared ? await waiting("Syncing", client.whenSynced()) : (await client.opened(), false);
  if (space.shared && !synced) aside(client.view.space?.denied === "unused" ? REMOVED : client.view.status === "denied" ? "No access any more: this is the copy on this machine." : "Offline: this is the copy on this machine.");
  return { client, synced };
}

export const currency = (client: Client) => currencyOf(client.view.space?.info);
export const money = (client: Client, minor: number, sign = false) => formatMoney(minor, currency(client), { sign });
export const meOf = (client: Client) => client.view.space?.me;

export function nameOf(client: Client, id: string | undefined) {
  const m = client.view.members.find((x) => x.id === id);
  if (!m) return "someone";
  return (m.name || "someone") + (m.status === "placeholder" ? " (not joined yet)" : m.status === "active" ? "" : " (left)");
}

/** Whoever's in the group now: joined, or on the list by name. */
export const present = (client: Client) => client.view.members.filter(isPresent);
/** Who a new expense is for when nobody says otherwise (the spec, section 9.1). */
export const usual = (client: Client) => usualAmong(present(client).map((m) => m.id), client.view.space?.info);

/** A member by name ("me" is you): exactly, or else by the start of it. */
export function who(client: Client, wanted: string): Member {
  if (wanted.toLowerCase() === "me") {
    const me = client.view.members.find((m) => m.id === meOf(client));
    if (me) return me;
  }
  const lower = wanted.toLowerCase();
  const members = client.view.members;
  const exact = members.filter((m) => m.name.toLowerCase() === lower);
  const hits = exact.length ? exact : members.filter((m) => m.name.toLowerCase().startsWith(lower));
  const here = hits.filter(isPresent);
  const pick = here.length ? here : hits;
  if (pick.length === 1) return pick[0]!;
  if (pick.length) throw new CliError(`"${wanted}" matches ${pick.map((m) => m.name).join(", ")}`);
  throw new CliError(`Nobody called "${wanted}" in this group. There's: ${present(client).map((m) => m.name).join(", ")}`);
}

/** An amount typed in the group's currency, or a usage error. */
export function amountOf(client: Client, text: string): number {
  const amount = parseAmount(text, currency(client));
  if (!amount || amount <= 0) throw usage(`"${text}" isn't an amount in ${currency(client)}`);
  return amount;
}

/** `--split`: "anna,bob" equally between them, "anna=12.50,bob=7.50" exact amounts, "anna:2,bob:1" shares; nothing: equally between everyone. */
export function parseSplit(client: Client, text: string | undefined): ExpenseDraft["split"] {
  // Nothing said: the group's usual split, which is everyone unless its settings leave someone out.
  if (!text) return { mode: "equal", among: usual(client) };
  const parts = text.split(",").map((part) => part.trim()).filter(Boolean);
  if (parts.length && parts.every((part) => part.includes("="))) {
    return {
      mode: "exact",
      amounts: Object.fromEntries(
        parts.map((part) => {
          const [name = "", amount = ""] = part.split("=");
          return [who(client, name.trim()).id, amountOf(client, amount.trim())];
        }),
      ),
    };
  }
  if (parts.length && parts.every((part) => part.includes(":"))) {
    return {
      mode: "shares",
      weights: Object.fromEntries(
        parts.map((part) => {
          const [name = "", weight = ""] = part.split(":");
          if (!/^\d+$/.test(weight.trim())) throw usage(`"${weight}" isn't a number of shares`);
          return [who(client, name.trim()).id, Number(weight)];
        }),
      ),
    };
  }
  if (parts.some((part) => /[=:]/.test(part))) throw usage("--split is all names, all name=amount, or all name:shares");
  return { mode: "equal", among: parts.map((part) => who(client, part).id) };
}

/** Whether you may change or delete an entry: the app's rule (core/rules.ts). */
export function mine(client: Client, entry: { createdBy?: string }) {
  const { space, members } = client.view;
  return mayChange(entry, { me: space?.me, role: space?.role ?? "viewer", member: (id) => members.find((m) => m.id === id) });
}

/** An expense or payment by the start of its id, or an expense by its description (any case). */
export function entry(client: Client, wanted: string): { type: "expense"; expense: Expense } | { type: "payment"; payment: Payment } {
  const { expenses, payments } = client.view.state;
  const lower = wanted.toLowerCase();
  const byWords = expenses.filter((e) => e.description.toLowerCase() === lower);
  const byId = [...expenses.filter((e) => e.id.startsWith(wanted)), ...payments.filter((x) => x.id.startsWith(wanted))];
  const hits: (Expense | Payment)[] = byWords.length ? byWords : wanted.length >= 4 ? byId : [];
  if (hits.length > 1) throw new CliError(`"${wanted}" matches ${hits.length} entries; use the start of an id from: ${NAME} show <group> --json`);
  const hit = hits[0];
  if (!hit) throw new CliError(`No expense or payment "${wanted}" in this group.`);
  return "description" in hit ? { type: "expense", expense: hit } : { type: "payment", payment: hit };
}

/**
 * Send one change and say how it went. It's stored on this machine first, like in the app, and the
 * server may still refuse it: then the exit code is 1. Offline, it waits on this machine and goes with
 * the next command that connects.
 */
export async function send(client: Client, kind: string, body: unknown, message: string, id?: string): Promise<{ id: string; synced: boolean }> {
  const opId = await client.dispatch(kind, body, { id });
  const synced = await waiting("Sending", client.whenSynced());
  const refused = client.view.rejected.find((r) => r.id === opId);
  if (refused) {
    await client.dismissRejected(opId);
    throw new CliError(`Refused: ${refused.reason}`);
  }
  done(message);
  if (!synced) aside("Saved on this machine; it goes to the server with the next command that connects.");
  return { id: opId, synced };
}

/** The group as JSON: what `show --json` prints. Amounts are whole minor units (cents) of `currency`. */
/** What a group removed for being unused says, once. */
export const REMOVED = "This group was removed because nobody joined it or added anything in 30 days: this is the copy on this machine.";

/** A day as YYYY-MM-DD, here. */
const isoDay = (ms: number) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/** When an unused group will be removed (protocol, "Unused spaces"), from what's on this machine; undefined once it's used. */
export function removedAt(space: LocalSpace | undefined, members: Member[], state: GroupState): number | undefined {
  return unusedUntil(space, members, state.expenses.length + state.payments.length);
}

/** The line for a group nobody has used yet, or undefined. `short` for the list. */
export function unusedText(at: number | undefined, { short = false } = {}): string | undefined {
  if (at === undefined) return undefined;
  const days = daysLeft(at);
  const when = days === 0 ? "today" : days === 1 ? "tomorrow" : `on ${isoDay(at)} (in ${days} days)`;
  if (short) return `removed ${days === 0 ? "today" : days === 1 ? "tomorrow" : isoDay(at)} unless used`;
  return `Nobody has joined or added anything yet, so this group will be removed ${when}. Invite someone (${NAME} invite) or add an expense to keep it.`;
}

export function groupJson(client: Client, synced: boolean) {
  const { state, space, members } = client.view;
  const until = removedAt(space, members, state);
  const net = balances(state);
  const cur = currency(client);
  return {
    id: space?.id,
    title: space?.title,
    currency: cur,
    minorUnits: currencyDigits(cur),
    me: space?.me,
    role: space?.role,
    synced,
    standing: space ? standing(space) : null,
    /** While nobody has used it: when the server removes it (ISO 8601). Null once it's used, or for a group only on this machine. */
    expiresAt: until === undefined ? null : new Date(until).toISOString(),
    members: members.map((m) => ({ id: m.id, name: m.name, status: m.status, role: m.role })),
    expenses: state.expenses.map((e) => ({ id: e.id, date: e.date, description: e.description, amount: e.amount, payer: e.payer, split: e.split, owed: e.owed, createdBy: e.createdBy, mine: mine(client, e), pending: e.pending, ...(e.x ? { x: e.x } : {}) })),
    payments: state.payments.map((x) => ({ id: x.id, date: x.date, from: x.from, to: x.to, amount: x.amount, createdBy: x.createdBy, mine: mine(client, x), pending: x.pending })),
    balances: members.filter((m) => isPresent(m) || net.get(m.id)).map((m) => ({ member: m.id, name: m.name, amount: net.get(m.id) ?? 0 })),
    settle: settle(net),
  };
}

/** One line of the activity, in words. */
export function describe(client: Client, a: Activity): string {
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
    case "group.split":
      return a.out.length ? `${by} set new expenses to leave out ${a.out.map((id) => nameOf(client, id)).join(", ")}` : `${by} set new expenses to be for everyone`;
    case "member.join": {
      const via = a.inviter ? `, invited by ${nameOf(client, a.inviter)}` : "";
      return `${by} ${a.was === "placeholder" ? "claimed their spot" : a.was ? "is back" : "joined"}${via}`;
    }
    case "member.claim":
      return `${by} is on a new device now${a.inviter ? `, with ${nameOf(client, a.inviter)}'s link` : ""}`;
  }
}

/** The text of `show`: expenses, payments, balances, who should pay whom. */
export function showText(client: Client): string {
  const { state } = client.view;
  const lines = [`${client.view.space?.title}  (${currency(client)}, ${present(client).length} people, ${money(client, totals(state).spent)} spent)`];
  lines.push(state.expenses.length ? "\nExpenses" : "\nNo expenses yet.");
  for (const e of [...state.expenses].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.createdAt - b.createdAt)))
    lines.push(`  ${e.date}  ${money(client, e.amount).padStart(12)}  ${e.description}  (${nameOf(client, e.payer)} paid, split ${e.split.mode === "equal" ? "equally" : e.split.mode === "exact" ? "by amounts" : "by shares"} between ${Object.keys(e.owed).length})`);
  if (state.payments.length) lines.push("\nPayments");
  for (const x of state.payments) lines.push(`  ${x.date}  ${money(client, x.amount).padStart(12)}  ${nameOf(client, x.from)} paid ${nameOf(client, x.to)}`);
  lines.push(balancesText(client), settleText(client));
  const unused = unusedText(removedAt(client.view.space, client.view.members, state));
  if (unused) lines.push("", unused);
  if (client.view.space?.denied === "unused") lines.push("", `${REMOVED} Remove it with: ${NAME} forget ${client.view.space.id.slice(0, 8)}`);
  return lines.join("\n");
}

export function balancesText(client: Client): string {
  const net = balances(client.view.state);
  const rows = client.view.members.filter((m) => isPresent(m) || net.get(m.id)).map((m) => ({ name: nameOf(client, m.id), amount: net.get(m.id) ?? 0 }));
  const width = Math.max(0, ...rows.map((r) => r.name.length));
  return ["\nBalances", ...rows.map((r) => `  ${r.name.padEnd(width)}  ${money(client, r.amount, true).padStart(12)}  ${r.amount > 0 ? "is owed" : r.amount < 0 ? "owes" : "settled"}`)].join("\n");
}

export function settleText(client: Client): string {
  const transfers = settle(balances(client.view.state));
  return [transfers.length ? "\nTo settle up" : "\nEveryone is settled up.", ...transfers.map((t) => `  ${nameOf(client, t.from)} pays ${nameOf(client, t.to)} ${money(client, t.amount)}`)].join("\n");
}
