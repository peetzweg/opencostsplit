import { settle, totals, type GroupState } from "../core/index.ts";

/**
 * What the top of a group says, without the drawing: its label, the figure (an amount, or a word when
 * there's nothing to pay), and the one line under it, who the figure is settled with.
 */
export interface Hero {
  label: "hero.spent" | "hero.square" | "hero.owed" | "hero.owe" | "hero.nothing";
  /**
   * The amount the figure shows, in minor units; undefined when it's a word instead. Your own balance is
   * signed, below zero when you owe, and `signed` says to write it with its sign and in its colour; what a
   * watcher sees (the group's spending) is neither.
   */
  amount?: number;
  signed: boolean;
  /** The word, when there's no amount. */
  word?: "hero.allSettled" | "hero.youSettled";
  /** Everyone in the group is square (and there's more than one of them). */
  allSettled: boolean;
  /** Who the figure goes to or comes from: a name when it's one person, a count when it's several. */
  with?: { key: "hero.to" | "hero.from"; count: number; other: string | undefined };
}

export function heroOf({ net, me, watching, people, state }: { net: Map<string, number>; me: string | undefined; watching: boolean; people: number; state: Pick<GroupState, "expenses"> }): Hero {
  const mine = (me && net.get(me)) || 0;
  // (Settled with whom? A group of one has nobody to be square with.)
  const allSettled = people > 1 && [...net.values()].every((n) => n === 0);
  // Who the figure is settled with (the fewest payments, the same lines as under Balances).
  const mineWith = watching || !me ? [] : settle(net).filter((x) => (mine < 0 ? x.from === me : x.to === me));
  const other = mineWith[0] && (mine < 0 ? mineWith[0].to : mineWith[0].from);
  const amount = watching ? totals(state).spent : allSettled || mine === 0 ? undefined : mine;
  return {
    label: watching ? "hero.spent" : allSettled ? "hero.square" : mine > 0 ? "hero.owed" : mine < 0 ? "hero.owe" : "hero.nothing",
    amount,
    signed: !watching && amount !== undefined,
    word: amount !== undefined ? undefined : allSettled ? "hero.allSettled" : "hero.youSettled",
    allSettled,
    with: mineWith.length > 0 ? { key: mine < 0 ? "hero.to" : "hero.from", count: mineWith.length, other } : undefined,
  };
}
