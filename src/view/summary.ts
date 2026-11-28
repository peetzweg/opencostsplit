import { isPresent, type Member } from "@peetzweg/spaces-kit/protocol";
import { balances, type GroupState } from "../core/index.ts";

/** What the list of groups needs to know about a group to say where you stand in it. */
export interface Summary {
  people: number;
  mine: number;
  expenses: number;
}

export function summaryOf({ members, state }: { members: readonly Member[]; state: GroupState }, me: string | undefined): Summary {
  return { people: members.filter(isPresent).length, mine: (me && balances(state).get(me)) || 0, expenses: state.expenses.length };
}

/**
 * A group's one line in the list: a message, with the amount for the ones that have one. The amount is
 * your balance, signed (below zero when you owe), written with its sign and in its colour like the figure
 * at the top of the group. Undefined while nothing has been read yet: the line keeps its height, empty.
 */
export function headlineOf(space: { denied?: string; viewToken?: string }, sum: Summary | undefined): { key: "home.row.signedOut" | "home.row.denied" | "home.row.view" | "home.row.settled" | "home.row.nothing" } | { key: "home.row.owed" | "home.row.owe"; amount: number } | undefined {
  if (space.denied) return { key: space.denied === "replaced" ? "home.row.signedOut" : "home.row.denied" };
  if (space.viewToken) return { key: "home.row.view" };
  if (!sum) return undefined;
  if (sum.mine === 0) return { key: sum.expenses ? "home.row.settled" : "home.row.nothing" };
  return { key: sum.mine > 0 ? "home.row.owed" : "home.row.owe", amount: sum.mine };
}
