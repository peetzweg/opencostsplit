import { RANK, type Member, type Op, type Role } from "@peetzweg/spaces-kit/protocol";
import { isCurrency } from "./money.ts";
import { OP_VERSION, currencyOf, parseAvatar, parseExpense, parseExtension, parsePayment, parseRemoval, splitSettingProblem } from "./ops.ts";

/** What the rules need to know about the space. The Worker answers from its tables; a test from a map. */
export interface RuleContext {
  /** Who is pushing the op, with their role right now. */
  author: Pick<Member, "id" | "role">;
  /** Any member by id: placeholders and people who left included. */
  member(id: string): Pick<Member, "status"> | undefined;
  /**
   * An expense or payment that was added before, and whether it has been removed since; who added it
   * (the author of its add op, read from the log); and for an expense, the seq and author of the op that
   * last added or changed it, where the server knows them.
   */
  entry(id: string): { type: "expense" | "payment"; removed: boolean; createdBy?: string; changedSeq?: number; changedBy?: string } | undefined;
}

/** Who is asking `mayChange`: their member id and role, and the group's members (people who left included). The app's `Group` is one. */
export interface Asker {
  me: string | undefined;
  role: Role;
  member(id: string): Pick<Member, "status"> | undefined;
}

/**
 * Whether someone may change or delete an entry: whoever added it, which is the author of its add op,
 * not whoever paid; or, once that member has left or was removed, the group's owner (owner, 2026-11-30:
 * so that a gone member's mistake can still be fixed). Not an admin, and not the owner while the author
 * is still in the group, placeholder included. Someone who claimed a spot or came back keeps their member
 * id, and with it their own entries, so coming back makes them theirs again and no longer the owner's.
 * Not knowing who added it, or who that is, means no. The server's `canApply` and the app's screens both
 * ask this.
 */
export function mayChange(entry: { createdBy?: string } | undefined, asker: Asker): boolean {
  const { me, role } = asker;
  const by = entry?.createdBy;
  if (me === undefined || me === "" || !by) return false;
  if (by === me) return true;
  const status = asker.member(by)?.status;
  return role === "owner" && (status === "left" || status === "removed");
}

/**
 * The refusals a person can meet in normal use, by name. The sentences are what goes over the wire (the
 * protocol has no codes yet), so they don't change; the app shows each in the reader's language by
 * looking it up from these (src/view/rejected.ts), and a test checks that every one has a message in all
 * three languages. `split` is said by `parseExpense` (ops.ts), which can't import this file.
 */
export const REFUSED = {
  version: "unknown op version; update the app",
  kind: "unknown op kind; update the app",
  split: "unknown kind of split; update the app",
  viewer: "you can look, but not change anything here",
  noExpense: "there's no such expense",
  noPayment: "there's no such payment",
  deleted: "this expense was deleted in the meantime",
  changed: "someone else changed this expense in the meantime",
  notYours: "only whoever added this can change it",
  payer: "whoever paid isn't in this group",
  among: "someone in the split isn't in this group",
  between: "a payment is between two people in this group",
  currency: "the currency is a three-letter code, like EUR",
  currencyFixed: "the currency can't change once there are expenses",
} as const;

/**
 * The server-side check for every app op (the Durable Object's `canApply`): true, or a sentence for
 * whoever wrote it. The web app and the CLI run the same arithmetic before sending, so a refusal here
 * means a stale device (the expense was deleted meanwhile), a viewer, a change to someone else's entry
 * (an older build offered it, or the owner's device didn't know yet that the author came back), or a client that isn't ours.
 */
export function canApply(op: Pick<Op, "id" | "kind" | "v" | "body" | "seen">, ctx: RuleContext): true | string {
  if ((op.v ?? 1) !== OP_VERSION) return REFUSED.version;
  if (RANK[ctx.author.role] < RANK.editor) return REFUSED.viewer;
  const asker: Asker = { me: ctx.author.id, role: ctx.author.role, member: ctx.member };
  const refersTo = (type: "expense" | "payment") => {
    const id = (op.body as { id?: unknown } | null)?.id;
    const entry = typeof id === "string" ? ctx.entry(id) : undefined;
    return entry?.type === type ? entry : undefined;
  };
  switch (op.kind) {
    case "expense.add":
    case "expense.edit": {
      let id = op.id;
      if (op.kind === "expense.edit") {
        const existing = refersTo("expense");
        if (!existing) return REFUSED.noExpense;
        if (existing.removed) return REFUSED.deleted;
        if (!mayChange(existing, asker)) return REFUSED.notYours;
        // Made without having seen a newer change by someone else (offline for days, say): refused,
        // so the newer one isn't silently undone. Without `seen` (an older client) the last edit wins.
        if (op.seen !== undefined && existing.changedSeq !== undefined && existing.changedSeq > op.seen && existing.changedBy !== ctx.author.id) return REFUSED.changed;
        id = (op.body as { id: string }).id;
      }
      const expense = parseExpense(op.body, id, op.kind === "expense.edit" ? "edit" : "add");
      if (typeof expense === "string") return expense;
      if (!ctx.member(expense.payer)) return REFUSED.payer;
      if (!Object.keys(expense.owed).every((m) => ctx.member(m))) return REFUSED.among;
      return true;
    }
    case "expense.remove": {
      const removal = parseRemoval(op.body);
      if (typeof removal === "string") return removal;
      const existing = refersTo("expense");
      if (!existing) return REFUSED.noExpense;
      return mayChange(existing, asker) ? true : REFUSED.notYours;
    }
    case "payment.add": {
      const payment = parsePayment(op.body);
      if (typeof payment === "string") return payment;
      if (!ctx.member(payment.from) || !ctx.member(payment.to)) return REFUSED.between;
      return true;
    }
    case "payment.remove": {
      const removal = parseRemoval(op.body);
      if (typeof removal === "string") return removal;
      const existing = refersTo("payment");
      if (!existing) return REFUSED.noPayment;
      return mayChange(existing, asker) ? true : REFUSED.notYours;
    }
    case "avatar.set": {
      const avatar = parseAvatar(op.body);
      return typeof avatar === "string" ? avatar : true;
    }
    default:
      return REFUSED.kind;
  }
}

/**
 * A change to the group's settings (`space.info`, a kit op the server checks with this too): the
 * currency is a real code and the only field besides `x`; and it stays what it is once the group has
 * an expense or a payment, since amounts have no currency of their own. Converting isn't offered.
 */
export function canChangeSettings(body: unknown, ctx: { info: unknown; hasEntries: boolean }): true | string {
  const info = (body as { info?: unknown } | null)?.info;
  if (typeof info !== "object" || info === null || Array.isArray(info)) return "not the group's settings";
  const extra = Object.keys(info).find((k) => k !== "currency" && k !== "split" && k !== "x");
  if (extra !== undefined) return `the group's settings have no field "${extra.slice(0, 40)}"; other data goes in "x"`;
  const { currency, split, x } = info as { currency?: unknown; split?: unknown; x?: unknown };
  if (!isCurrency(currency)) return REFUSED.currency;
  const splitProblem = split === undefined ? undefined : splitSettingProblem(split);
  if (splitProblem) return splitProblem;
  const ext = parseExtension(x);
  if (typeof ext === "string") return ext;
  if (ctx.hasEntries && currency !== currencyOf(ctx.info)) return REFUSED.currencyFixed;
  return true;
}

/** What the server keeps per op so `RuleContext.entry` can answer: see `worker/index.ts`. */
export function entryChange(op: Pick<Op, "id" | "kind" | "body">): { id: string; type: "expense" | "payment"; removed: boolean; edited?: true } | undefined {
  const id = (op.body as { id?: string } | null)?.id;
  if (op.kind === "expense.add") return { id: op.id, type: "expense", removed: false };
  if (op.kind === "expense.edit" && id) return { id, type: "expense", removed: false, edited: true };
  if (op.kind === "payment.add") return { id: op.id, type: "payment", removed: false };
  if (op.kind === "expense.remove" && id) return { id, type: "expense", removed: true };
  if (op.kind === "payment.remove" && id) return { id, type: "payment", removed: true };
  return undefined;
}
