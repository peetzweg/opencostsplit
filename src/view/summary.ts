import { isPresent, type Member } from "@peetzweg/spaces-kit/protocol";
import { balances, type GroupState } from "../core/index.ts";

/** What the list of groups needs to know about a group to say where you stand in it. */
export interface Summary {
  people: number;
  mine: number;
  expenses: number;
  /** Everyone is square (and there's more than one of them), as the top of the group says it (`view/hero.ts`). */
  square: boolean;
}

export function summaryOf({ members, state }: { members: readonly Member[]; state: GroupState }, me: string | undefined): Summary {
  const net = balances(state);
  const people = members.filter(isPresent).length;
  return { people, mine: (me && net.get(me)) || 0, expenses: state.expenses.length, square: people > 1 && [...net.values()].every((n) => n === 0) };
}

/**
 * A group's one line in the list: your balance alone, signed (below zero when you owe) and in its colour,
 * like the figure at the top of the group, with `key` saying it in words for a screen reader; or, with
 * nothing to pay, the same words as that figure ("All settled" when everyone is square, else "You're
 * settled"). Undefined while nothing has been read yet: the line keeps its height, empty.
 */
export function headlineOf(space: { denied?: string; viewToken?: string }, sum: Summary | undefined): { key: "home.row.signedOut" | "home.row.denied" | "home.row.unused" | "home.row.view" | "home.row.settled" | "home.row.youSettled" | "home.row.nothing" } | { key: "home.row.owed" | "home.row.owe"; amount: number } | undefined {
  if (space.denied) return { key: space.denied === "replaced" ? "home.row.signedOut" : space.denied === "unused" ? "home.row.unused" : "home.row.denied" };
  if (space.viewToken) return { key: "home.row.view" };
  if (!sum) return undefined;
  if (sum.mine === 0) return { key: !sum.expenses ? "home.row.nothing" : sum.square ? "home.row.settled" : "home.row.youSettled" };
  return { key: sum.mine > 0 ? "home.row.owed" : "home.row.owe", amount: sum.mine };
}
