/**
 * The commands. Each takes what's on the command line, asks for what's missing when a person is at
 * the terminal (ui.ts `need`), and otherwise fails with a usage error. Results: `say`/`done` for a
 * person, `data` for --json.
 */
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { acceptLink, acceptTransfer, createInvite, createLocalSpace, createTransferLink, deleteSpace, forgetSpace, inspectLink, isCreateLimit, isOtherMember, joinSpace, lastName, leaveSpace, parseLink, peekSpace, publishSpace, store, uid, type LocalSpace } from "spaces-kit/client";
import { isPresent } from "spaces-kit/protocol";
import { deviceCurrency } from "../src/core/currencies.ts";
import { balances, currencyOf, draftExpense, groupReducer, formatMoney, isCurrency, isDate, MAX_DESCRIPTION, plainAmount, REFUSED, settle, sum, today, toCsv, type Expense, type ExpenseDraft, type Payment } from "../src/core/index.ts";
import { CliError, EXIT, flagText, NAME, usage, type Parsed } from "./args.ts";
import { amountOf, balancesText, canWrite, currency, describe, entry, find, groupJson, meOf, mine, money, myBalance, nameOf, open, parseSplit, present, removedAt, send, settleText, setUp, showText, standing, unusedText, usual, who, type Client } from "./groups.ts";
import { ask, aside, data, done, inFrame, mode, need, onInterrupt, say, waiting, type Choice } from "./ui.ts";

type Flags = Parsed["flags"];

export async function run(command: string, args: string[], flags: Flags): Promise<void> {
  switch (command) {
    case "link":
    case "join":
      return link(command, args, flags);
    case "ls":
      return ls();
    case "new":
      return newGroup(args, flags);
    case "show":
      return show(args);
    case "add":
      return add(args, flags);
    case "edit":
      return edit(args, flags);
    case "rm":
      return remove(args, flags);
    case "settle":
      return settleUp(args, flags);
    case "invite":
      return invite(args, flags);
    case "device":
      return device(args);
    case "export":
      return exportGroup(args);
    case "watch":
      return watch(args);
    case "leave":
      return leave(args, flags);
    case "forget":
      return forget(args, flags);
  }
  throw usage(`Unknown command "${command}". See: ${NAME} --help`);
}

// ---- finding things ----

/** Everything piped in, for `link -`. */
async function stdin(): Promise<string> {
  let text = "";
  for await (const chunk of process.stdin) text += chunk;
  return text.trim();
}

/** The group a command is about: named, or picked in a terminal (the only one, if there's one). */
async function group(wanted: string | undefined, command: string, which: (s: LocalSpace) => boolean = () => true): Promise<LocalSpace> {
  if (wanted) return find(wanted, which);
  const spaces = (await store.spaces()).filter(which);
  if (!mode.ask) throw usage(`Which group? ${NAME} ${command} <group>${spaces.length ? "" : `. There are none on this machine yet: ${NAME} link '<url>'`}`);
  if (!spaces.length) throw new CliError(`No groups on this machine yet. Add yours with: ${NAME} link '<url>'`);
  if (spaces.length === 1) return spaces[0]!;
  const options = await Promise.all(spaces.map(async (s) => ({ value: s, label: s.title || "Untitled", hint: await balanceHint(s) })));
  return ask.select("Which group?", options);
}

/** "you owe 12,00 €", "you're owed …", "settled up", "watching": a group's line in a list. */
export async function balanceHint(s: LocalSpace): Promise<string> {
  const where = standing(s);
  if (where === "watching") return "watching";
  if (where === "no access") return "no access";
  const mine = await myBalance(s);
  const amount = formatMoney(Math.abs(mine), currencyOf(s.info));
  return mine < 0 ? `you owe ${amount}` : mine > 0 ? `you're owed ${amount}` : "settled up";
}

const people = (client: Client): Choice<string>[] => present(client).map((m) => ({ value: m.id, label: m.id === meOf(client) ? `${m.name} (you)` : m.name, ...(m.status === "placeholder" ? { hint: "not joined yet" } : {}) }));

function writable(client: Client) {
  if (!meOf(client) || client.view.space?.viewToken) throw new CliError("This is a view-only link: nothing can be changed here.");
  if (client.view.space?.denied) throw new CliError("This machine has no access to this group any more.");
}

// ---- links ----

async function link(command: "link" | "join", args: string[], flags: Flags) {
  const given = args[0] === "-" ? await stdin() : args[0];
  const url = await need(given, () => ask.text("Paste the link", { validate: (v) => (parseLink(v) ? undefined : "That isn't a link from the app.") }), `Give the link: ${NAME} ${command} '<url>', or pipe it in: pbpaste | ${NAME} ${command} -`);
  if (!parseLink(url)) throw usage("That isn't a link from the app. Quote it in the shell: the part after # matters.");
  setUp({ link: url, keep: true });
  // Ask first what the link is for: only joining as someone new needs a name.
  const { kind, link: parsed, preview } = await waiting("Reading the link", inspectLink(url));
  if (preview && preview.status !== "ok" && !preview.member) throw new CliError(`This link ${{ used: "was already used", revoked: "was revoked", expired: "has expired" }[preview.status]}.`);
  let name = flagText(flags, "name");
  let as: string | undefined;
  if (kind === "invite" && !preview?.member) {
    const listed = preview?.placeholders ?? [];
    const asName = flagText(flags, "as");
    if (asName) {
      const hit = listed.filter((m) => m.name.toLowerCase() === asName.toLowerCase());
      if (hit.length !== 1) throw new CliError(`Nobody called "${asName}" is waiting to join. ${listed.length ? `There's: ${listed.map((m) => m.name).join(", ")}` : "Join with --name instead."}`);
      as = hit[0]!.id;
    } else if (!name && mode.ask && listed.length) {
      as = (await ask.select(`Who are you in "${preview?.space?.title}"?`, [...listed.map((m) => ({ value: m.id, label: m.name })), { value: "", label: "Someone new" }])) || undefined;
    }
    if (!as && !name) {
      const suggested = preview?.invite?.forName || lastName.get() || undefined;
      name = await need(undefined, () => ask.text("Your name in the group", { initial: suggested, validate: (v) => (v ? undefined : "A name, so the others know who you are") }), `${preview?.invite?.invitedBy ?? "Someone"} invited you to "${preview?.space?.title}". Join with: ${NAME} join '<url>' --name <you>`);
    }
  }
  // In a group already as someone else: the link is for another member, and nothing changes (spaces-kit 1.1.0).
  const other = (member?: string) => `This link is for another member of this group. You're already in it${member ? ` as ${member}` : ""}, and nothing changed.`;
  if (kind !== "transfer" && preview?.member && preview.invite?.memberId && preview.invite.memberId !== preview.member.id && preview.status === "ok") throw new CliError(other(preview.member.name));
  // Groups this machine is in already: a link of your own for one of them changes nothing there (spaces-kit 1.1.0).
  const had = new Set((await store.spaces()).filter((s) => s.key && !s.denied && !s.viewToken).map((s) => s.id));
  const transfer = kind === "transfer" ? await waiting("Adding", acceptTransfer(url)) : undefined;
  const added = transfer
    ? transfer.spaces
    : await waiting("Joining", as ? joinSpace(url, name, { as }).then(() => [(parsed as { spaceId: string }).spaceId]) : acceptLink(url, name)).catch((e: unknown) => {
        throw isOtherMember(e) ? new CliError(other(e.member.name)) : e;
      });
  if (transfer?.otherMember.length) {
    const titles = await Promise.all(transfer.otherMember.map(async (id) => `"${(await store.space(id))?.title ?? id.slice(0, 8)}"`));
    aside(`This link is for another member of ${titles.join(" and ")}. You're already in ${titles.length === 1 ? "it" : "them"}, and nothing changed there: a link like this only works for the person who made it.`);
  }
  // Only refused for that reason: it said why already.
  if (!added.length && transfer?.otherMember.length && transfer.otherMember.length === transfer.failed) throw new CliError("Nothing was added.");
  if (!added.length) throw new CliError("Nothing was added: the link was already used, or is more than an hour old. Make a new one in the app.");
  const rows = await Promise.all(added.map(async (id) => ({ id, space: await store.space(id) })));
  for (const { id, space } of rows) done(`${space?.viewToken ? "watching" : had.has(id) ? "already in" : "joined"}  ${id.slice(0, 8)}  ${space?.title}`);
  data({ added: rows.map(({ id, space }) => ({ id, title: space?.title, role: space?.role, watching: Boolean(space?.viewToken), ...(had.has(id) ? { already: true } : {}) })) });
}

// ---- groups ----

/** The server's limit on new groups from one address, said as a wait. */
const waitText = (minutes: number) => `You can make another group in ${minutes} minute${minutes === 1 ? "" : "s"}.`;

async function ls() {
  setUp();
  const spaces = await store.spaces();
  if (!spaces.length && !mode.json) aside(`No groups on this machine yet. Add yours with: ${NAME} link '<url>'`);
  // When an unused group will be removed, read from this machine's copy (what it hasn't sent counts too).
  const until = await Promise.all(spaces.map(async (s) => (s.expiresAt ? await peekSpace(s.id, groupReducer).then((p) => p && removedAt(s, p.members, p.state)) : undefined)));
  for (const [i, s] of spaces.entries()) {
    const where = s.denied === "unused" ? "removed: nobody used it" : s.denied ? "no access" : s.viewToken ? "watching" : (s.role ?? "local");
    const unused = unusedText(until[i], { short: true });
    say(`${s.id.slice(0, 8)}  ${s.title}  ${currencyOf(s.info)}  (${where}${unused ? `; ${unused}` : ""})`);
  }
  if (until.some((at) => at !== undefined) && !mode.json) aside("A group nobody joins or adds anything to is removed 30 days after it was shared.");
  data(await Promise.all(spaces.map(async (s, i) => ({ id: s.id, title: s.title, currency: currencyOf(s.info), role: s.role ?? null, standing: standing(s), me: s.me ?? null, balance: s.me && !s.denied ? await myBalance(s) : null, expiresAt: until[i] === undefined ? null : new Date(until[i]!).toISOString() }))));
}

async function newGroup(args: string[], flags: Flags) {
  setUp({ keep: true });
  const given = args.join(" ").trim() || undefined;
  const asking = mode.ask && !given;
  const title = await need(given, () => ask.text("What's the group for?", { placeholder: "Lisbon trip", validate: (v) => (v ? undefined : "A few words, like Lisbon trip") }), `Give it a title: ${NAME} new 'Lisbon trip' --name <you>`);
  const currencyFlag = flagText(flags, "currency")?.toUpperCase();
  if (currencyFlag !== undefined && !isCurrency(currencyFlag)) throw usage(`"${currencyFlag}" isn't a currency: a three-letter code, like EUR`);
  const suggested = deviceCurrency(undefined);
  const code = currencyFlag ?? (asking ? (await ask.text("Currency", { defaultValue: suggested, placeholder: suggested, validate: (v) => (isCurrency(v.toUpperCase()) ? undefined : "A three-letter code, like EUR") })).toUpperCase() : suggested);
  const known = lastName.get() || undefined;
  const name = flagText(flags, "name") ?? (asking || (mode.ask && !known) ? await ask.text("Your name in the group", { initial: known, validate: (v) => (v ? undefined : "A name, so the others know who you are") }) : known);
  if (!name) throw usage(`Give your name in the group: ${NAME} new '<title>' --name <you>`);
  const space = await createLocalSpace(title.slice(0, 120), { info: { currency: code }, name });
  lastName.set(name);
  // On the server at once, so it can be shared and handed to your phone; offline, it waits until an invite.
  let limit: { minutes: number } | undefined;
  const shared = await waiting("Creating", publishSpace(space.id, name)).then(
    () => true,
    (e: unknown) => ((limit = isCreateLimit(e)), false),
  );
  done(`created  ${space.id.slice(0, 8)}  ${space.title}  ${code}`);
  // Over the limit on new groups from this address: not a failure, the group is here; it waits.
  if (limit) aside(`${waitText(limit.minutes)} This one is on this machine until then: it goes to the server with its first invite.`);
  else if (!shared) aside("Made on this machine only (no connection): it goes to the server with the first invite.");
  else aside("A group nobody joins or adds anything to is removed after 30 days.");
  const expiresAt = (await store.space(space.id))?.expiresAt;
  data({ id: space.id, title: space.title, currency: code, name, shared, expiresAt: expiresAt ? new Date(expiresAt).toISOString() : null, ...(limit ? { waitMinutes: limit.minutes } : {}) });
}

async function show(args: string[]) {
  setUp();
  const space = await group(args[0], "show");
  const { client, synced } = await open(space);
  say(showText(client));
  data(groupJson(client, synced));
}

// ---- expenses ----

async function askAmount(client: Client, message: string, initial?: number) {
  const cur = currency(client);
  return amountOf(client, await ask.text(`${message} (${cur})`, { initial: initial ? plainAmount(initial, cur) : undefined, placeholder: plainAmount(0, cur), validate: (v) => (tryAmount(client, v) ? undefined : "An amount, like 12.50") }));
}

const tryAmount = (client: Client, text: string) => {
  try {
    return amountOf(client, text);
  } catch {
    return undefined;
  }
};

const askDescription = (initial?: string) => ask.text("What for?", { initial, placeholder: "Dinner", validate: (v) => (!v ? "A few words, like Dinner" : [...v].length > MAX_DESCRIPTION ? `At most ${MAX_DESCRIPTION} characters` : undefined) });
const askPayer = (client: Client, initial?: string) => ask.select("Who paid?", people(client), initial ?? meOf(client));
const askDate = (initial = today()) => ask.text("When? (YYYY-MM-DD)", { defaultValue: initial, placeholder: initial, validate: (v) => (isDate(v) ? undefined : "A day, like 2026-12-01") });

function dateFlag(flags: Flags) {
  const date = flagText(flags, "date");
  if (date !== undefined && !isDate(date)) throw usage(`"${date}" isn't a day: write it YYYY-MM-DD`);
  return date;
}

/** How an expense is divided, asked: equally between everyone by default; or some of them, exact amounts, shares. */
async function askSplit(client: Client, amount: number, current?: Expense): Promise<ExpenseDraft["split"]> {
  const everyone = present(client);
  const keep = current ? splitOf(current) : undefined;
  // The group's settings may leave someone out of a new expense: that's where a new one starts.
  const usualIds = usual(client);
  const leavesOut = !current && usualIds.length < everyone.length;
  const how = await ask.select<"keep" | "usual" | "all" | "some" | "exact" | "shares">(
    "Split how?",
    [
      ...(keep && !(keep.mode === "exact" && current!.amount !== amount) ? [{ value: "keep" as const, label: "As it was", hint: describeSplit(client, current!) }] : []),
      ...(leavesOut ? [{ value: "usual" as const, label: "As usual in this group", hint: usualIds.map((id) => nameOf(client, id)).join(", ") }] : []),
      { value: "all", label: "Equally between everyone", hint: `${everyone.length} people` },
      { value: "some", label: "Equally between some" },
      { value: "exact", label: "Exact amounts" },
      { value: "shares", label: "By shares" },
    ],
    keep ? "keep" : leavesOut ? "usual" : "all",
  );
  if (how === "keep") return keep!;
  if (how === "usual") return { mode: "equal", among: usualIds };
  if (how === "all") return { mode: "equal", among: everyone.map((m) => m.id) };
  if (how === "some") return { mode: "equal", among: await ask.multiselect("Between whom?", people(client), current ? Object.keys(current.owed) : everyone.map((m) => m.id)) };
  if (how === "shares") {
    const weights: Record<string, number> = {};
    for (const m of everyone) weights[m.id] = Number(await ask.text(`Shares for ${m.name}`, { defaultValue: "1", placeholder: "1", validate: (v) => (/^\d+$/.test(v) ? undefined : "A whole number; 0 leaves them out") }));
    return { mode: "shares", weights };
  }
  for (;;) {
    const amounts: Record<string, number> = {};
    for (const [i, m] of everyone.entries()) {
      const left = amount - sum(Object.values(amounts));
      const last = i === everyone.length - 1;
      const text = await ask.text(`${m.name} owes (${currency(client)})`, { ...(last && left > 0 ? { defaultValue: plainAmount(left, currency(client)), placeholder: plainAmount(left, currency(client)) } : { placeholder: "0" }), validate: (v) => (!v || v === "0" || tryAmount(client, v) ? undefined : "An amount, or nothing") });
      amounts[m.id] = text && text !== "0" ? amountOf(client, text) : 0;
    }
    const total = sum(Object.values(amounts));
    if (total === amount) return { mode: "exact", amounts };
    aside(`That's ${money(client, total)}, not ${money(client, amount)}. Once more.`);
  }
}

/** An expense's split, as a draft to redo it with: the same people, weights or amounts. */
function splitOf(e: Expense): ExpenseDraft["split"] {
  if (e.split.mode === "shares") return { mode: "shares", weights: e.split.weights };
  if (e.split.mode === "exact") return { mode: "exact", amounts: e.owed };
  return { mode: "equal", among: Object.keys(e.owed) };
}

const describeSplit = (client: Client, e: Expense) => `${e.split.mode === "equal" ? "equally" : e.split.mode === "exact" ? "by amounts" : "by shares"} between ${Object.keys(e.owed).map((id) => nameOf(client, id)).join(", ")}`;

async function add(args: string[], flags: Flags) {
  setUp();
  const space = await group(args[0], "add", canWrite);
  const { client } = await open(space);
  writable(client);
  const [amountText, ...words] = args.slice(1);
  const asking = mode.ask && (!amountText || !words.length);
  const missing = `Usage: ${NAME} add <group> <amount> <description…> [--paid-by <name>] [--split <how>] [--date YYYY-MM-DD]`;
  const amount = amountText ? amountOf(client, amountText) : await need(undefined, () => askAmount(client, "How much?"), missing);
  const description = words.join(" ").trim() || (await need(undefined, () => askDescription(), missing));
  const paidBy = flagText(flags, "paid-by");
  const payer = paidBy ? who(client, paidBy).id : asking ? await askPayer(client) : meOf(client)!;
  const splitFlag = flagText(flags, "split");
  const split = splitFlag || !asking ? parseSplit(client, splitFlag) : await askSplit(client, amount);
  const date = dateFlag(flags) ?? (asking ? await askDate() : today());
  // The expense's id decides who gets a leftover cent, so it's made before the op is.
  const id = uid();
  const body = draftExpense({ description, amount, payer, date, split }, id);
  if (typeof body === "string") throw usage(body);
  const sent = await send(client, "expense.add", body, `added  ${money(client, amount)}  ${description}  (${nameOf(client, payer)} paid, between ${Object.keys(body.owed).length})`, id);
  data({ id, group: space.id, ...body, synced: sent.synced });
}

function notYours(client: Client) {
  const owner = client.view.space?.role === "owner";
  return new CliError(owner ? "Only whoever added it can change it while they're in the group." : `Not yours: ${REFUSED.notYours}.`);
}

async function edit(args: string[], flags: Flags) {
  setUp();
  const space = await group(args[0], "edit", canWrite);
  const { client } = await open(space);
  writable(client);
  const missing = `Usage: ${NAME} edit <group> <expense> [--amount <amount>] [--description <text>] [--paid-by <name>] [--split <how>] [--date YYYY-MM-DD]`;
  const yours = client.view.state.expenses.filter((e) => mine(client, e));
  const picked = args[1] ? entry(client, args[1]) : undefined;
  if (picked && picked.type !== "expense") throw usage(`A payment can't be changed, only deleted: ${NAME} rm <group> <payment>`);
  if (!picked && mode.ask && !yours.length) throw new CliError("There's nothing of yours to change in this group.");
  const e = picked?.expense ?? (await need(undefined, () => ask.select("Which expense?", yours.map((x) => ({ value: x, label: x.description, hint: `${money(client, x.amount)}, ${x.date}` }))), missing));
  if (!mine(client, e)) throw notYours(client);
  const changes = ["amount", "description", "paid-by", "split", "date"].filter((f) => flags[f] !== undefined);
  if (!changes.length && !mode.ask) throw usage(`Nothing to change. ${missing}`);
  const asking = !changes.length;
  const amountFlag = flagText(flags, "amount");
  const amount = amountFlag ? amountOf(client, amountFlag) : asking ? await askAmount(client, "How much?", e.amount) : e.amount;
  const description = flagText(flags, "description")?.trim() || (asking ? await askDescription(e.description) : e.description);
  const paidBy = flagText(flags, "paid-by");
  const payer = paidBy ? who(client, paidBy).id : asking ? await askPayer(client, e.payer) : e.payer;
  const splitFlag = flagText(flags, "split");
  let split: ExpenseDraft["split"];
  if (splitFlag) split = parseSplit(client, splitFlag);
  else if (asking) split = await askSplit(client, amount, e);
  else if (e.split.mode === "exact" && amount !== e.amount) throw usage("It's split by exact amounts: give the new ones with --split too, like --split anna=6,bob=4");
  else split = splitOf(e);
  const date = dateFlag(flags) ?? (asking ? await askDate(e.date) : e.date);
  const body = draftExpense({ description, amount, payer, date, split, ...(e.icon ? { icon: e.icon } : {}) }, e.id);
  if (typeof body === "string") throw usage(body);
  const sent = await send(client, "expense.edit", { id: e.id, ...body }, `changed  ${money(client, amount)}  ${description}`);
  data({ id: e.id, group: space.id, ...body, synced: sent.synced });
}

async function remove(args: string[], flags: Flags) {
  setUp();
  const space = await group(args[0], "rm", canWrite);
  const { client } = await open(space);
  writable(client);
  type Entry = { type: "expense"; expense: Expense } | { type: "payment"; payment: Payment };
  const yours: Entry[] = [...client.view.state.expenses.filter((e) => mine(client, e)).map((expense) => ({ type: "expense" as const, expense })), ...client.view.state.payments.filter((x) => mine(client, x)).map((payment) => ({ type: "payment" as const, payment }))];
  const label = (it: Entry) => (it.type === "expense" ? `"${it.expense.description}" (${money(client, it.expense.amount)})` : `${nameOf(client, it.payment.from)} paid ${nameOf(client, it.payment.to)} ${money(client, it.payment.amount)}`);
  if (!args[1] && mode.ask && !yours.length) throw new CliError("There's nothing of yours to delete in this group.");
  const it: Entry = args[1] ? entry(client, args[1]) : await need(undefined, () => ask.select("Delete which?", yours.map((x) => ({ value: x, label: label(x), hint: x.type === "expense" ? x.expense.date : x.payment.date }))), `Usage: ${NAME} rm <group> <entry> --yes`);
  const target = it.type === "expense" ? it.expense : it.payment;
  if (!mine(client, target)) throw notYours(client);
  if (!flags.yes) {
    const sure = await need(undefined, () => ask.confirm(`Delete ${label(it)}? Everyone in the group sees it go.`), `This deletes ${label(it)} for everyone. Add --yes to do it without being asked.`);
    if (!sure) return say("Nothing deleted.");
  }
  const sent = await send(client, it.type === "expense" ? "expense.remove" : "payment.remove", { id: target.id }, `deleted  ${label(it)}`);
  data({ id: target.id, type: it.type, group: space.id, synced: sent.synced });
}

// ---- settling up ----

async function settleUp(args: string[], flags: Flags) {
  setUp();
  const space = await group(args[0], "settle");
  const { client, synced } = await open(space);
  if (args.length > 1) return record(client, space, { from: args[1], to: args[2], amount: args[3], date: dateFlag(flags) });
  const transfers = settle(balances(client.view.state));
  say(balancesText(client) + "\n" + settleText(client));
  data({ group: space.id, currency: currency(client), synced, balances: groupJson(client, synced).balances, settle: transfers });
  if (!transfers.length || !canWrite(space) || !meOf(client)) return;
  if (!mode.ask) return say(`\nRecord one with: ${NAME} settle '${space.title}' <from> <to> [amount]`);
  const pick = await ask.select(
    "Record one of these?",
    // Not `undefined` for "Not now": clack would start on it, as the initial value nobody gave.
    [...transfers.map((t) => ({ value: t as typeof t | null, label: `${nameOf(client, t.from)} paid ${nameOf(client, t.to)} ${money(client, t.amount)}` })), { value: null, label: "Not now" }],
  );
  if (pick) await record(client, space, { from: pick.from, to: pick.to, amount: plainAmount(pick.amount, currency(client)), date: dateFlag(flags), ids: true });
}

/** Record that someone paid someone: names (or member ids, from a pick), an amount (default: what settling up suggests). */
export async function record(client: Client, space: LocalSpace, given: { from?: string; to?: string; amount?: string; date?: string; ids?: boolean }) {
  writable(client);
  const missing = `Usage: ${NAME} settle <group> <from> <to> [<amount>] [--date YYYY-MM-DD]`;
  const asking = mode.ask && !given.to;
  const id = (name: string) => (given.ids ? name : who(client, name).id);
  const from = given.from ? id(given.from) : await need(undefined, () => ask.select("Who paid?", people(client), meOf(client)), missing);
  const to = given.to ? id(given.to) : await need(undefined, () => ask.select("Who got the money?", people(client).filter((p) => p.value !== from)), missing);
  if (from === to) throw usage("A payment is between two different people.");
  const suggested = settle(balances(client.view.state)).find((t) => t.from === from && t.to === to)?.amount;
  let amount = given.amount ? amountOf(client, given.amount) : suggested;
  if (asking) amount = await askAmount(client, "How much?", suggested);
  if (!amount) throw usage(`${nameOf(client, from)} doesn't owe ${nameOf(client, to)} anything; give an amount to record a payment anyway`);
  const date = given.date ?? (asking ? await askDate() : today());
  const sent = await send(client, "payment.add", { from, to, amount, date }, `recorded  ${nameOf(client, from)} paid ${nameOf(client, to)} ${money(client, amount)}`);
  data({ id: sent.id, group: space.id, from, to, amount, date, synced: sent.synced });
}

// ---- sharing ----

async function invite(args: string[], flags: Flags) {
  setUp();
  const space = await group(args[0], "invite", canWrite);
  const { client } = await open(space);
  writable(client);
  const kindFlag = flagText(flags, "kind");
  if (kindFlag !== undefined && !["personal", "group", "view"].includes(kindFlag)) throw usage(`--kind is personal, group or view, not "${kindFlag}"`);
  let kind = (kindFlag ?? "personal") as "personal" | "group" | "view";
  const forName = flagText(flags, "for");
  if (forName && kind !== "personal") throw usage("--for makes a personal link; leave out --kind");
  let target = forName ? who(client, forName) : undefined;
  if (!kindFlag && !forName && mode.ask) {
    const waitingToJoin = client.view.members.filter((m) => m.status === "placeholder");
    const pick = await ask.select<string>("What kind of link?", [
      { value: "personal", label: "For one person", hint: "works once" },
      { value: "group", label: "For anyone with the link", hint: "for a day" },
      { value: "view", label: "View only", hint: "they can look, not change anything" },
      ...waitingToJoin.map((m) => ({ value: `for:${m.id}`, label: `For ${m.name}`, hint: "joins as them" })),
    ]);
    if (pick.startsWith("for:")) target = client.view.members.find((m) => m.id === pick.slice(4));
    else kind = pick as typeof kind;
  }
  if (target && !isPresent(target)) throw new CliError(`${target.name} isn't in the group any more.`);
  if (target?.id === meOf(client)) throw usage(`That's you: for another device of yours, use ${NAME} device`);
  const made = await waiting(
    "Making the link",
    (async () => {
      await publishSpace(space.id, space.name).catch((e: unknown) => {
        const limit = isCreateLimit(e);
        throw limit ? new CliError(`${waitText(limit.minutes)} This group stays on this machine until then.`) : e;
      });
      // Someone added a moment ago has to have reached the server before a link can be made for them.
      if (target && client.view.pending > 0) await client.whenSynced(8000);
      // Refused by the group (too many links that work, made too fast, a full group): its own sentence, never the wait for a new group.
      return createInvite(space.id, { role: "editor", kind, ...(target ? { memberId: target.id } : {}) }).catch((e: Error & { status?: number }) => {
        throw e.status ? new CliError(`Couldn't make the link: ${e.message}.`) : e;
      });
    })(),
  );
  say(made.url);
  const note = target ? `Send it to ${target.name} only: whoever opens it joins as them. Works once.` : kind === "view" ? "Anyone with it can look, not change anything." : kind === "group" ? "Anyone with it can join, for a day." : "For one person: it works once.";
  aside(note);
  data({ url: made.url, kind, for: target ? { id: target.id, name: target.name } : null, expiresAt: made.invite.expiresAt ?? null });
}

async function device(args: string[]) {
  setUp();
  const one = args[0] ? await find(args[0]) : undefined;
  const made = await waiting("Making the link", createTransferLink({ spaceId: one?.id })).catch((e: Error) => {
    throw new CliError(/no shared spaces/.test(e.message) ? "No shared groups to hand over yet." : `Couldn't make the link: ${e.message}`);
  });
  say(made.url);
  aside(`Open it on your phone or another computer within the hour; it works once. ${made.count === 1 ? "1 group goes" : `${made.count} groups go`} along, and you're the same person on both.${made.skipped.length ? ` ${made.skipped.length} that only live here stay behind.` : ""}`);
  data({ url: made.url, count: made.count, skipped: made.skipped.map((s) => ({ id: s.id, title: s.title })) });
}

async function exportGroup(args: string[]) {
  setUp();
  const space = await group(args[0], "export");
  const { client, synced } = await open(space);
  const csv = toCsv(client.view.state, client.view.members, currency(client));
  if (mode.json) return data({ ...groupJson(client, synced), activity: client.view.state.activity });
  if (!inFrame()) return void process.stdout.write(csv);
  const file = await ask.text("Save as", { defaultValue: `${slug(space.title)}.csv`, placeholder: `${slug(space.title)}.csv` });
  writeFileSync(resolve(file), csv);
  done(`saved  ${resolve(file)}`);
}

const slug = (title: string) => title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "group";

async function watch(args: string[]) {
  setUp();
  const space = await group(args[0], "watch");
  const { client } = await open(space);
  let shown = 0;
  const print = () => {
    const feed = client.view.state.activity;
    for (const a of feed.slice(shown)) {
      if (mode.json) process.stdout.write(JSON.stringify({ ...a, text: describe(client, a) }) + "\n");
      else say(`${new Date(a.at).toISOString().slice(0, 16).replace("T", " ")}  ${describe(client, a)}`);
    }
    shown = feed.length;
  };
  print();
  if (!mode.json && inFrame()) aside("Watching. Ctrl-C to stop.");
  const unsubscribe = client.subscribe(print);
  // In the menu, Ctrl-C stops watching and goes back; on its own, it ends the run (exit code 130).
  if (inFrame()) await new Promise<void>((done) => onInterrupt(done));
  else await new Promise(() => {});
  unsubscribe();
}

async function leave(args: string[], flags: Flags) {
  setUp();
  const space = await group(args[0], "leave");
  const title = `"${space.title}"`;
  const where = standing(space);
  const confirm = async (question: string, missing: string) => flags.yes || (await need(undefined, () => ask.confirm(question), missing));
  let result: "left" | "deleted" | "forgotten";
  if (where === "watching" || where === "no access") {
    if (!(await confirm(`Remove ${title} from this machine?`, `Add --yes to remove ${title} from this machine.`))) return say("Nothing changed.");
    await forgetSpace(space.id);
    result = "forgotten";
  } else if (where === "local") {
    if (!(await confirm(`Delete ${title}? It's only on this machine, so it's gone for good.`, `${title} is only on this machine: add --yes to delete it.`))) return say("Nothing changed.");
    await deleteSpace(space.id);
    result = "deleted";
  } else if (space.role === "owner") {
    if (!flags.delete && !mode.ask) throw usage(`You own ${title}, so you can't leave it, only delete it for everyone: ${NAME} leave '${space.title}' --delete --yes`);
    if (!(await confirm(`You own ${title}, so leaving deletes it for everyone, with every expense. No undo. Delete it?`, `This deletes ${title} for everyone. Add --yes as well.`))) return say("Nothing changed.");
    await waiting("Deleting", deleteSpace(space.id));
    result = "deleted";
  } else {
    const net = await myBalance(space);
    const owes = net < 0 ? ` You still owe ${formatMoney(-net, currencyOf(space.info))}.` : net > 0 ? ` You're still owed ${formatMoney(net, currencyOf(space.info))}.` : "";
    if (!(await confirm(`Leave ${title}? You leave on every device of yours, your phone too; your name stays on what you added.${owes}`, `Leaving ${title} signs out every device of yours, your phone too. Add --yes to leave. To remove it from this machine only: ${NAME} forget '${space.title}'`))) return say("Nothing changed.");
    await waiting("Leaving", leaveSpace(space.id));
    result = "left";
  }
  done(`${result}  ${space.title}`);
  data({ id: space.id, title: space.title, result });
}

async function forget(args: string[], flags: Flags) {
  setUp();
  const space = await group(args[0], "forget");
  if (standing(space) === "local") throw new CliError(`"${space.title}" is only on this machine; forgetting it would delete it. To do that: ${NAME} leave '${space.title}'`);
  const sure = flags.yes || (await need(undefined, () => ask.confirm(`Remove "${space.title}" from this machine? You stay in the group on your other devices.`), `Add --yes to remove "${space.title}" from this machine. You stay in it on your other devices.`));
  if (!sure) return say("Nothing changed.");
  await forgetSpace(space.id);
  done(`forgotten  ${space.title}`);
  data({ id: space.id, title: space.title, result: "forgotten" });
}

export { EXIT };
