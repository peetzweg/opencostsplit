import type { Op } from "@peetzweg/spaces-kit/protocol";
import { MAX_AMOUNT, MAX_WEIGHT, splitByWeights, splitEqually, sum } from "./money.ts";

/**
 * The app's ops. Ids of members are the kit's member ids; amounts are minor units.
 *
 *   expense.add     ExpenseBody                the op's id is the expense's id
 *   expense.edit    ExpenseBody & { id }       replaces the expense; refused if someone else changed it after the op's `seen`
 *   expense.remove  { id }
 *   payment.add     PaymentBody                a settle-up: `from` gave `to` money. The op's id is the payment's id
 *   payment.remove  { id }
 *   avatar.set      { animal }                 the author's own avatar: the id of a picture (an experiment, see src/identity/animals.ts)
 *
 * The group's currency lives in the space's info (`{ currency: "EUR" }`), its title is the space's title.
 * The currency is fixed once the group has an expense or a payment: amounts have no currency of their
 * own, so changing it would turn 12.50 € into ¥1250.
 */
export const OP_VERSION = 1;

export const MAX_DESCRIPTION = 140;
export const MAX_PARTICIPANTS = 200;
/** How much a client may keep in `x`, per op, as UTF-8 JSON. */
export const MAX_EXTENSION_BYTES = 1024;

/**
 * Room for what this app doesn't know about. A body has exactly the fields listed here, and anything
 * else is refused: otherwise the log is free storage for whoever finds it, and another client's edit
 * silently drops what it didn't understand. A client with something of its own to keep (a receipt's
 * id, a category) puts it in `x`, under a key it owns ("acme.category"): short keys, any JSON values,
 * at most 1 KB per op. On an edit, `x` is merged into what the expense already had, key by key, and a
 * key set to `null` is removed. So a client that has never heard of `x` can edit an expense without
 * losing anyone's entries.
 */
export type Extension = Record<string, unknown>;

/** How the total was divided. `owed` always holds the result; this says how to redo it when editing. */
export type Split =
  | { mode: "equal" }
  /** Amounts typed in per person. */
  | { mode: "exact" }
  /** In proportion: 2 shares for the couple, 1 for everyone else. */
  | { mode: "shares"; weights: Record<string, number> };

export interface ExpenseBody {
  description: string;
  /** The total, in minor units, above zero. */
  amount: number;
  /** Member id of who paid. */
  payer: string;
  /** The day it happened, `YYYY-MM-DD`. */
  date: string;
  split: Split;
  /** What each participant owes of the total, by member id. Sums to `amount`. */
  owed: Record<string, number>;
  /** The picture that stands for it, when someone chose one: the id of one of the app's objects. Without it, the app picks from the description. */
  icon?: string;
  /** Other clients' own fields: see `Extension`. */
  x?: Extension;
}

export interface PaymentBody {
  from: string;
  to: string;
  amount: number;
  date: string;
  x?: Extension;
}

export interface Expense extends ExpenseBody {
  id: string;
  createdBy?: string;
  createdAt: number;
  editedBy?: string;
  editedAt?: number;
  /** Not confirmed by the server yet. */
  pending: boolean;
}

export interface Payment extends PaymentBody {
  id: string;
  createdBy?: string;
  createdAt: number;
  pending: boolean;
}

/** One line of the activity feed. Folded from every op, the kit's member and settings ops included. */
export type Activity = { id: string; at: number; by?: string; pending: boolean } & (
  | { type: "expense.add" | "expense.edit" | "expense.remove"; expenseId: string; description: string; amount: number }
  | { type: "payment.add" | "payment.remove"; from: string; to: string; amount: number }
  | { type: "member.add"; memberId: string; name: string }
  | { type: "member.remove"; memberId: string }
  /**
   * Someone came in, written by the server when it happened (since 2026-11-28; joins before that are
   * read from the member list by `activityFeed`). `inviter`: who made the link. `was`: they were on the
   * list already, by name (`placeholder`), or had left or been removed. `founder`: only on lines
   * `activityFeed` makes for whoever started the group.
   */
  | { type: "member.join"; memberId: string; inviter?: string; was?: "placeholder" | "left" | "removed"; founder?: boolean }
  /** Someone who had joined is on another device now, through a link `inviter` made; the old one was signed out. */
  | { type: "member.claim"; memberId: string; inviter?: string }
  | { type: "member.name"; memberId?: string; name: string }
  | { type: "group.title"; title: string }
  | { type: "group.currency"; currency: string }
  | { type: "group.split"; out: string[] }
);

export interface GroupState {
  /** In the order they were added. */
  expenses: Expense[];
  payments: Payment[];
  /** The picture each member chose for themselves, by member id. Members who chose none aren't in it. */
  avatars: Record<string, string>;
  /** When each of them chose it (the op's own time), so a client can tell which of two choices is the newer. */
  avatarAt: Record<string, number>;
  /** Oldest first. */
  activity: Activity[];
  /**
   * How many of the app's own confirmed ops this build couldn't read: a kind or version it doesn't know,
   * or a body it can't parse. The server accepted them, so a newer version can. The kit's ops never count
   * (`member.join` and `member.claim` least of all: they're informational, see the kit's `INFORMATIONAL_KINDS`).
   */
  unread: number;
  /**
   * The group's settings as the last `space.info` op left them, so the next one is logged for what it
   * changed: the currency, or the usual split (`out`, sorted, comma-separated). Missing before the first.
   */
  settings?: { currency: string; out: string };
}

export const DEFAULT_CURRENCY = "EUR";

export const currencyOf = (info: unknown): string => {
  const currency = (info as { currency?: unknown } | undefined)?.currency;
  return typeof currency === "string" && /^[A-Z]{3}$/.test(currency) ? currency : DEFAULT_CURRENCY;
};

/**
 * The group's usual split, `space.info.split`: who a new expense leaves out of its equal split unless
 * it's changed there (`{ "mode": "equal", "out": ["ben00002"] }`). Missing, or not well-formed, means
 * everyone. It only decides where a new expense starts, never what one already says. See the spec,
 * section 9.
 */
export type GroupSplit = { mode: "equal"; out: string[] };

/** Why `space.info.split` isn't well-formed, or nothing if it is. */
export function splitSettingProblem(split: unknown): string | undefined {
  if (!isRecord(split)) return "the group's split is an object, like {\"mode\":\"equal\",\"out\":[]}";
  const extra = unknownField(split, ["mode", "out"], "the group's split");
  if (extra) return extra;
  if (split.mode !== "equal") return "the group's split is \"equal\" for now; update the app";
  const out = split.out;
  if (!Array.isArray(out) || !out.every(isId)) return "the group's split leaves people out by their member ids";
  if (out.length > MAX_PARTICIPANTS || new Set(out).size !== out.length) return "the group's split names each person once";
  return undefined;
}

export const splitSettingOf = (info: unknown): GroupSplit | undefined => {
  const split = (info as { split?: unknown } | undefined)?.split;
  return split !== undefined && !splitSettingProblem(split) ? (split as GroupSplit) : undefined;
};

/**
 * Who a new expense is split between, of `people` (the ids of everyone it could be for): all of them but
 * those the group's usual split leaves out. Never nobody: a usual split that leaves out everyone there
 * is (they were the only ones in it, and left) counts as everyone.
 */
export function usualAmong(people: readonly string[], info: unknown): string[] {
  const out = new Set(splitSettingOf(info)?.out ?? []);
  const among = people.filter((id) => !out.has(id));
  return among.length ? among : [...people];
}

const isId = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9_-]{8,64}$/.test(v);
const isAmount = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 0 && v <= MAX_AMOUNT;
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** The first field of `body` that isn't one of `known`, as a sentence; nothing if there is none. */
const unknownField = (body: Record<string, unknown>, known: readonly string[], what: string) => {
  const extra = Object.keys(body).find((k) => !known.includes(k));
  return extra === undefined ? undefined : `${what} has no field "${extra.slice(0, 40)}"; other data goes in "x"`;
};

const bytes = (text: string) => new TextEncoder().encode(text).length;

/** `x` as a clean copy, nothing if there is none, or a sentence saying what's wrong with it. */
export function parseExtension(x: unknown): Extension | undefined | string {
  if (x === undefined) return undefined;
  if (!isRecord(x)) return `"x" is an object of a client's own fields`;
  if (!Object.keys(x).every((k) => /^[a-z0-9][a-z0-9._-]{0,39}$/.test(k))) return `the keys in "x" are short lower-case names`;
  let json: string;
  try {
    json = JSON.stringify(x);
  } catch {
    return `"x" has to be plain JSON`;
  }
  if (bytes(json) > MAX_EXTENSION_BYTES) return `"x" holds at most ${MAX_EXTENSION_BYTES} bytes`;
  return JSON.parse(json) as Extension;
}

/** What an expense's `x` is after an edit: the edit's keys over the old ones, without those set to `null`. */
export function mergeExtension(old: Extension | undefined, edit: Extension | undefined): Extension | undefined {
  const merged = Object.fromEntries(Object.entries({ ...old, ...edit }).filter(([, v]) => v !== null));
  return Object.keys(merged).length ? merged : undefined;
}

/** A real calendar day, written `YYYY-MM-DD`. */
export function isDate(v: unknown): v is string {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

/** Today in the device's own timezone, as `YYYY-MM-DD`. */
export function today(now = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

/** What everyone owes for a total divided this way. `weights` only matter for a split by shares. */
export function computeOwed(amount: number, split: Split, participants: readonly string[], id: string): Record<string, number> {
  if (split.mode === "shares") return splitByWeights(amount, split.weights, id);
  return splitEqually(amount, participants, id);
}

const sameAmounts = (a: Record<string, number>, b: Record<string, number>) => Object.keys(a).length === Object.keys(b).length && Object.keys(a).every((k) => a[k] === b[k]);

/**
 * Check an expense body's shape and arithmetic: the expense as a clean object, or a sentence saying
 * what's wrong with it. `id` is the expense's id, which decides who gets the leftover cent. Whether the
 * people in it are members is the caller's question (`canApply`). An edit's body also names the expense
 * it replaces (`id`); nothing else may be in either.
 */
export function parseExpense(body: unknown, id: string, kind: "add" | "edit" = "add"): ExpenseBody | string {
  if (!isRecord(body)) return "not an expense";
  const extra = unknownField(body, kind === "edit" ? EXPENSE_FIELDS_EDIT : EXPENSE_FIELDS, "an expense");
  if (extra) return extra;
  const { description, amount, payer, date, split, owed, icon } = body;
  const x = parseExtension(body.x);
  if (typeof x === "string") return x;
  // Any short id: a newer app may know objects this build doesn't, and then shows its own pick instead.
  if (icon !== undefined && (typeof icon !== "string" || !/^[a-z0-9-]{1,40}$/.test(icon))) return "the icon isn't a short id";
  if (typeof description !== "string" || !description.trim() || [...description].length > MAX_DESCRIPTION) return `an expense needs a description of at most ${MAX_DESCRIPTION} characters`;
  if (!isAmount(amount) || amount <= 0) return "the amount must be a whole number of cents above zero";
  if (!isId(payer)) return "someone has to have paid";
  if (!isDate(date)) return "the date isn't a day";
  if (!isRecord(owed) || !isRecord(split)) return "the split is missing";
  const extraInSplit = unknownField(split, split.mode === "shares" ? ["mode", "weights"] : ["mode"], "a split");
  if (extraInSplit) return extraInSplit;
  const ids = Object.keys(owed);
  if (!ids.length) return "an expense is split between at least one person";
  if (ids.length > MAX_PARTICIPANTS) return "too many people in one expense";
  if (!ids.every(isId) || !Object.values(owed).every(isAmount)) return "the split has to be whole cents per person";
  const amounts = owed as Record<string, number>;
  if (sum(Object.values(amounts)) !== amount) return "the split doesn't add up to the total";
  let clean: Split;
  switch (split.mode) {
    case "equal":
      clean = { mode: "equal" };
      if (!sameAmounts(amounts, splitEqually(amount, ids, id))) return "that isn't an equal split";
      break;
    case "exact":
      clean = { mode: "exact" };
      if (Object.values(amounts).some((n) => n === 0)) return "everyone in an exact split owes something";
      break;
    case "shares": {
      const weights = split.weights;
      if (!isRecord(weights) || Object.keys(weights).length !== ids.length || !ids.every((k) => Number.isInteger(weights[k]) && (weights[k] as number) >= 1 && (weights[k] as number) <= MAX_WEIGHT))
        return `shares are whole numbers from 1 to ${MAX_WEIGHT}, one per person`;
      clean = { mode: "shares", weights: Object.fromEntries(ids.map((k) => [k, weights[k] as number])) };
      if (!sameAmounts(amounts, splitByWeights(amount, clean.weights, id))) return "the amounts don't match the shares";
      break;
    }
    default:
      return "unknown kind of split; update the app";
  }
  return { description: description.trim(), amount, payer, date, split: clean, owed: { ...amounts }, ...(icon ? { icon } : {}), ...(x ? { x } : {}) };
}

/** What a form or a command line knows about a new expense, before the arithmetic. */
export interface ExpenseDraft {
  description: string;
  amount: number;
  payer: string;
  date: string;
  /** A picture chosen by hand, if one was. */
  icon?: string;
  /** Another client's fields, carried along. */
  x?: Extension;
  split:
    | { mode: "equal"; among: readonly string[] }
    /** What each person owes, as typed. Zero and missing mean "not in it". */
    | { mode: "exact"; amounts: Record<string, number> }
    | { mode: "shares"; weights: Record<string, number> };
}

/**
 * Do the split and check the result: the body for `expense.add` / `expense.edit`, or a sentence saying
 * what's wrong. `id` is the expense's id (the add op's id), which decides who gets the leftover cent.
 */
export function draftExpense(draft: ExpenseDraft, id: string): ExpenseBody | string {
  const { split } = draft;
  let body: Pick<ExpenseBody, "split" | "owed">;
  if (split.mode === "equal") body = { split: { mode: "equal" }, owed: splitEqually(draft.amount, [...new Set(split.among)], id) };
  else if (split.mode === "exact") body = { split: { mode: "exact" }, owed: Object.fromEntries(Object.entries(split.amounts).filter(([, n]) => n > 0)) };
  else {
    const weights = Object.fromEntries(Object.entries(split.weights).filter(([, n]) => n > 0));
    body = { split: { mode: "shares", weights }, owed: splitByWeights(draft.amount, weights, id) };
  }
  if (!Object.keys(body.owed).length) return "pick at least one person to split it between";
  return parseExpense({ description: draft.description, amount: draft.amount, payer: draft.payer, date: draft.date, ...(draft.icon ? { icon: draft.icon } : {}), ...(draft.x ? { x: draft.x } : {}), ...body }, id);
}

export function parsePayment(body: unknown): PaymentBody | string {
  if (!isRecord(body)) return "not a payment";
  const extra = unknownField(body, PAYMENT_FIELDS, "a payment");
  if (extra) return extra;
  const { from, to, amount, date } = body;
  const x = parseExtension(body.x);
  if (typeof x === "string") return x;
  if (!isId(from) || !isId(to)) return "a payment goes from one person to another";
  if (from === to) return "a payment goes from one person to another";
  if (!isAmount(amount) || amount <= 0) return "the amount must be a whole number of cents above zero";
  if (!isDate(date)) return "the date isn't a day";
  return { from, to, amount, date, ...(x ? { x } : {}) };
}

const EXPENSE_FIELDS = ["description", "amount", "payer", "date", "split", "owed", "icon", "x"] as const;
const EXPENSE_FIELDS_EDIT = [...EXPENSE_FIELDS, "id"] as const;
const PAYMENT_FIELDS = ["from", "to", "amount", "date", "x"] as const;

/** The body of `avatar.set`: `{ animal }`, a short id like an icon's. A sentence if it's anything else. */
export function parseAvatar(body: unknown): { animal: string } | string {
  if (!isRecord(body)) return "not an avatar";
  const extra = unknownField(body, ["animal"], "an avatar");
  if (extra) return extra;
  if (typeof body.animal !== "string" || !/^[a-z0-9-]{1,40}$/.test(body.animal)) return "the avatar isn't a short id";
  return { animal: body.animal };
}

/** The body of `expense.remove` and `payment.remove`: `{ id }` and nothing else. A sentence if it's anything more. */
export function parseRemoval(body: unknown): { id: string } | string {
  if (!isRecord(body) || !isId(body.id)) return "which one?";
  return unknownField(body, ["id"], "a removal") ?? { id: body.id };
}

const refId = (body: unknown) => (isRecord(body) && isId(body.id) ? body.id : undefined);

/**
 * Expenses or payments while ops are folded into them: copied the first time an op changes them, then
 * changed in place, with an index by id made the first time one is looked up after that. A removal
 * leaves a gap that's closed at the end. The order is the arrays': an edit stays where it was, an
 * addition goes at the end.
 */
class Entries<T extends { id: string }> {
  private list?: (T | undefined)[];
  private index?: Map<string, number>;
  private gaps = false;
  constructor(private readonly from: T[]) {}
  get(id: string | undefined): T | undefined {
    if (id === undefined) return undefined;
    if (!this.list) return this.from.find((x) => x.id === id);
    this.index ??= new Map(this.list.flatMap((x, i) => (x ? [[x.id, i] as const] : [])));
    const i = this.index.get(id);
    return i === undefined ? undefined : this.list[i];
  }
  add(entry: T) {
    const list = (this.list ??= [...this.from]);
    this.index?.set(entry.id, list.length);
    list.push(entry);
  }
  /** Replaces or removes (`undefined`) an entry that's there. */
  set(id: string, entry: T | undefined) {
    const list = (this.list ??= [...this.from]);
    const i = this.index ? this.index.get(id)! : list.findIndex((x) => x?.id === id);
    list[i] = entry;
    if (!entry) {
      this.gaps = true;
      this.index?.delete(id);
    }
  }
  /** The entries now, or undefined if nothing changed. */
  done = (): T[] | undefined => (this.list && this.gaps ? this.list.filter((x): x is T => x !== undefined) : (this.list as T[] | undefined));
}

/**
 * A group's state while ops are folded into it: each part is copied the first time an op changes it,
 * so a batch of ops costs one copy instead of one per op.
 */
class Fold {
  readonly expenses: Entries<Expense>;
  readonly payments: Entries<Payment>;
  private activity?: Activity[];
  private avatars?: Record<string, string>;
  private avatarAt?: Record<string, number>;
  private unread?: number;
  private settings?: GroupState["settings"];
  constructor(private readonly from: GroupState) {
    this.expenses = new Entries(from.expenses);
    this.payments = new Entries(from.payments);
  }
  log(entry: Activity) {
    (this.activity ??= [...this.from.activity]).push(entry);
  }
  setAvatar(author: string, animal: string, at: number) {
    (this.avatars ??= { ...this.from.avatars })[author] = animal;
    (this.avatarAt ??= { ...this.from.avatarAt })[author] = at;
  }
  /** Takes the settings a `space.info` op sets, and says what it changed. */
  setSettings(next: NonNullable<GroupState["settings"]>) {
    const was = this.settings ?? this.from.settings;
    this.settings = next;
    // The first one has nothing to compare with (a group's first settings come with it, not as an op): it set
    // the usual split if it has one, and the currency otherwise, as every one of them did before there was a split.
    if (!was) return { currency: !next.out, out: Boolean(next.out) };
    return { currency: was.currency !== next.currency, out: was.out !== next.out };
  }
  countUnread() {
    this.unread = (this.unread ?? this.from.unread ?? 0) + 1;
  }
  /** The state the ops made: the one it started from, if none of them changed anything. */
  done(): GroupState {
    const [expenses, payments] = [this.expenses.done(), this.payments.done()];
    if (!expenses && !payments && !this.activity && !this.avatars && this.unread === undefined && !this.settings) return this.from;
    return {
      ...this.from,
      ...(expenses ? { expenses } : {}),
      ...(payments ? { payments } : {}),
      ...(this.activity ? { activity: this.activity } : {}),
      ...(this.avatars ? { avatars: this.avatars, avatarAt: this.avatarAt! } : {}),
      ...(this.unread !== undefined ? { unread: this.unread } : {}),
      ...(this.settings ? { settings: this.settings } : {}),
    };
  }
}

/** Folds one op into `fold`. Kinds, versions and bodies this build doesn't understand change nothing, or only count. */
function fold(f: Fold, op: Op) {
  const stamp = { id: op.id, at: op.at, by: op.author, pending: op.seq === undefined };
  const body = op.body;
  // The kit's own ops only feed the activity list; the member list itself comes from the kit.
  if (op.kind.startsWith("member.") || op.kind.startsWith("space.")) {
    const b = (isRecord(body) ? body : {}) as { name?: unknown; memberId?: unknown; title?: unknown; info?: unknown; by?: unknown; was?: unknown };
    switch (op.kind) {
      case "member.add":
        if (typeof b.name === "string") f.log({ ...stamp, type: "member.add", memberId: op.id, name: b.name });
        return;
      case "member.remove":
        if (typeof b.memberId === "string") f.log({ ...stamp, type: "member.remove", memberId: b.memberId });
        return;
      case "member.name":
        if (typeof b.name === "string") f.log({ ...stamp, type: "member.name", memberId: typeof b.memberId === "string" ? b.memberId : op.author, name: b.name });
        return;
      // The space's own records of who came in. Bodies from a server other than ours are read as far as they make sense.
      case "member.join":
      case "member.claim": {
        if (!op.author) return;
        const inviter = typeof b.by === "string" ? b.by : undefined;
        const was = b.was;
        f.log(
          op.kind === "member.claim"
            ? { ...stamp, type: "member.claim", memberId: op.author, ...(inviter ? { inviter } : {}) }
            : { ...stamp, type: "member.join", memberId: op.author, ...(inviter ? { inviter } : {}), ...(was === "placeholder" || was === "left" || was === "removed" ? { was } : {}) },
        );
        return;
      }
      case "space.title":
        if (typeof b.title === "string") f.log({ ...stamp, type: "group.title", title: b.title });
        return;
      case "space.info": {
        // Logged for what it changed: the currency (always, the first time), the usual split, or both.
        const out = [...(splitSettingOf(b.info)?.out ?? [])].sort();
        const changed = f.setSettings({ currency: currencyOf(b.info), out: out.join() });
        if (changed.currency) f.log({ ...stamp, type: "group.currency", currency: currencyOf(b.info) });
        if (changed.out) f.log({ ...stamp, type: "group.split", out });
        return;
      }
      default:
        return;
    }
  }
  // Left out, but counted: an op of the app's own the server took and this build can't read is one a newer version can.
  const unread = () => void (stamp.pending || f.countUnread());
  if ((op.v ?? 1) !== OP_VERSION) return unread();
  switch (op.kind) {
    case "expense.add": {
      const e = parseExpense(body, op.id);
      if (typeof e === "string") return unread();
      if (f.expenses.get(op.id)) return;
      f.expenses.add({ ...e, id: op.id, createdBy: op.author, createdAt: op.at, pending: stamp.pending });
      return f.log({ ...stamp, type: "expense.add", expenseId: op.id, description: e.description, amount: e.amount });
    }
    case "expense.edit": {
      const id = refId(body);
      const old = f.expenses.get(id);
      const e = id ? parseExpense(body, id, "edit") : "no id";
      if (typeof e === "string") return unread();
      if (!id || !old) return;
      // The edit replaces the expense, except for `x`: what other clients keep there survives an edit that doesn't mention it.
      const { icon: _icon, x: _x, ...kept } = old;
      const x = mergeExtension(old.x, e.x);
      f.expenses.set(id, { ...kept, ...e, x, editedBy: op.author, editedAt: op.at, pending: stamp.pending });
      return f.log({ ...stamp, type: "expense.edit", expenseId: id, description: e.description, amount: e.amount });
    }
    case "expense.remove": {
      const id = refId(body);
      const old = f.expenses.get(id);
      if (!id || !old) return;
      f.expenses.set(id, undefined);
      return f.log({ ...stamp, type: "expense.remove", expenseId: id, description: old.description, amount: old.amount });
    }
    case "payment.add": {
      const p = parsePayment(body);
      if (typeof p === "string") return unread();
      if (f.payments.get(op.id)) return;
      f.payments.add({ ...p, id: op.id, createdBy: op.author, createdAt: op.at, pending: stamp.pending });
      return f.log({ ...stamp, type: "payment.add", from: p.from, to: p.to, amount: p.amount });
    }
    case "payment.remove": {
      const id = refId(body);
      const old = f.payments.get(id);
      if (!id || !old) return;
      f.payments.set(id, undefined);
      return f.log({ ...stamp, type: "payment.remove", from: old.from, to: old.to, amount: old.amount });
    }
    case "avatar.set": {
      // One's own, and nobody else's: it goes by who wrote the op. Not a line in the activity list.
      const avatar = parseAvatar(body);
      if (typeof avatar === "string") return unread();
      if (!op.author) return;
      return f.setAvatar(op.author, avatar.animal, op.at);
    }
    default:
      return unread();
  }
}

export const groupReducer = {
  initial: { expenses: [], payments: [], avatars: {}, avatarAt: {}, activity: [], unread: 0 } as GroupState,
  /** Folds one op. Kinds, versions and bodies this build doesn't understand leave the state as it is. */
  apply(state: GroupState, op: Op): GroupState {
    const f = new Fold(state);
    fold(f, op);
    return f.done();
  },
  /**
   * Folds many ops, with the same result as one at a time, copying each part of the state once: one op
   * at a time copies the expenses and the activity for each, which at 5,000 ops took a quarter of a
   * second on a fast computer and four times that on a cheap phone (review 2026-11-28, finding 11).
   */
  applyAll(state: GroupState, ops: readonly Op[]): GroupState {
    const f = new Fold(state);
    for (const op of ops) fold(f, op);
    return f.done();
  },
};

/** A line of the feed: an op's, or a join read from the member list. */
export type FeedEntry = Activity;

/**
 * The activity list as shown, newest first: what the ops say, plus who joined when for joins the log
 * doesn't have. Since 2026-11-28 the server writes `member.join` when someone comes in; before that
 * joining left no op, so for those the time is read from the member list. People added by name have
 * their line already ("Anna added Ben"), and their joining is only known when the server wrote it.
 */
export function activityFeed(state: Pick<GroupState, "activity">, members: readonly { id: string; joinedAt: number; role: string }[]): FeedEntry[] {
  const known = new Set(state.activity.flatMap((a) => (a.type === "member.add" || (a.type === "member.join" && !a.was) ? [a.memberId] : [])));
  const joins: FeedEntry[] = members.filter((m) => !known.has(m.id) && m.joinedAt > 0).map((m) => ({ id: `join-${m.id}`, at: m.joinedAt, by: m.id, pending: false, type: "member.join", memberId: m.id, founder: m.role === "owner" }));
  // Stable for equal times: ops keep their log order.
  return [...joins, ...state.activity].map((entry, i) => ({ entry, i })).sort((a, b) => b.entry.at - a.entry.at || b.i - a.i).map((x) => x.entry);
}

/** What an expense did to one person's balance: above zero, they're owed that much for it. */
export const effectOn = (expense: Pick<ExpenseBody, "payer" | "amount" | "owed">, memberId: string | undefined): number =>
  memberId === undefined ? 0 : (expense.payer === memberId ? expense.amount : 0) - (expense.owed[memberId] ?? 0);
