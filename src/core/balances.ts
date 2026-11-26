import type { GroupState } from "./ops.ts";

/**
 * Each member's balance in minor units: above zero, the group owes them; below, they owe the group.
 * Sums to zero. Members with no expenses or payments aren't in the map.
 */
export function balances(state: Pick<GroupState, "expenses" | "payments">): Map<string, number> {
  const net = new Map<string, number>();
  const add = (id: string, amount: number) => net.set(id, (net.get(id) ?? 0) + amount);
  for (const e of state.expenses) {
    add(e.payer, e.amount);
    for (const [id, owed] of Object.entries(e.owed)) add(id, -owed);
  }
  for (const p of state.payments) {
    add(p.from, p.amount);
    add(p.to, -p.amount);
  }
  return net;
}

export interface Transfer {
  from: string;
  to: string;
  amount: number;
}

/** Above this many people with a balance, the exact search is too slow; the greedy answer is used. */
const EXACT_LIMIT = 12;

/**
 * Who pays whom to bring every balance to zero, in as few payments as possible.
 *
 * N people with a balance never need more than N − 1 payments. They need fewer exactly when they fall
 * into groups that each add up to zero on their own (Anna owes Bob 10, Carl owes Dana 5: two payments,
 * not three). So the fewest payments come from the most such groups, found by trying every subset (up
 * to 12 people; beyond that, one group). Inside a group, the largest debtor pays the largest creditor
 * until it's done. Deterministic: the same balances give the same list on every device.
 */
export function settle(net: ReadonlyMap<string, number>): Transfer[] {
  const people = [...net]
    .filter(([, amount]) => amount !== 0)
    .map(([id, amount]) => ({ id, amount }))
    .sort((a, b) => a.amount - b.amount || (a.id < b.id ? -1 : 1));
  const groups = people.length <= EXACT_LIMIT ? zeroSumGroups(people.map((p) => p.amount)).map((group) => group.map((i) => people[i]!)) : [people];
  return groups.flatMap(greedy);
}

/** Split indexes into the most groups that each sum to zero. `amounts` sum to zero overall. */
function zeroSumGroups(amounts: number[]): number[][] {
  const n = amounts.length;
  if (!n) return [];
  const full = (1 << n) - 1;
  const total = new Array<number>(full + 1).fill(0);
  // best[mask]: the most zero-sum groups that can be closed while taking the people in `mask` one by one.
  const best = new Int16Array(full + 1);
  const dropped = new Int8Array(full + 1).fill(-1);
  for (let mask = 1; mask <= full; mask++) {
    const low = 31 - Math.clz32(mask & -mask);
    total[mask] = total[mask & (mask - 1)]! + amounts[low]!;
    let top = -1;
    for (let i = 0; i < n; i++) {
      if (!(mask & (1 << i))) continue;
      const without = best[mask ^ (1 << i)]!;
      if (without > top) {
        top = without;
        dropped[mask] = i;
      }
    }
    best[mask] = top + (total[mask] === 0 ? 1 : 0);
  }
  // Walk back: each time the remaining set sums to zero, the people dropped since the last time form a group.
  const groups: number[][] = [];
  let current: number[] = [];
  for (let mask = full; mask; mask ^= 1 << dropped[mask]!) {
    if (total[mask] === 0 && current.length) {
      groups.push(current);
      current = [];
    }
    current.push(dropped[mask]!);
  }
  if (current.length) groups.push(current);
  return groups.map((g) => g.sort((a, b) => a - b)).sort((a, b) => a[0]! - b[0]!);
}

/** Within one group: the largest debtor pays the largest creditor, again and again. At most size − 1 payments. */
function greedy(group: { id: string; amount: number }[]): Transfer[] {
  const byId = (a: { id: string }, b: { id: string }) => (a.id < b.id ? -1 : 1);
  const debtors = group.filter((p) => p.amount < 0).map((p) => ({ id: p.id, amount: -p.amount }));
  const creditors = group.filter((p) => p.amount > 0).map((p) => ({ ...p }));
  const transfers: Transfer[] = [];
  for (;;) {
    debtors.sort((a, b) => b.amount - a.amount || byId(a, b));
    creditors.sort((a, b) => b.amount - a.amount || byId(a, b));
    const [d, c] = [debtors[0], creditors[0]];
    if (!d || !c || !d.amount || !c.amount) break;
    const amount = Math.min(d.amount, c.amount);
    transfers.push({ from: d.id, to: c.id, amount });
    d.amount -= amount;
    c.amount -= amount;
    if (!d.amount) debtors.shift();
    if (!c.amount) creditors.shift();
  }
  return transfers;
}

/** What the group spent in total, and per member what they paid and what their share was. */
export function totals(state: Pick<GroupState, "expenses">) {
  const paid = new Map<string, number>();
  const share = new Map<string, number>();
  let spent = 0;
  for (const e of state.expenses) {
    spent += e.amount;
    paid.set(e.payer, (paid.get(e.payer) ?? 0) + e.amount);
    for (const [id, owed] of Object.entries(e.owed)) share.set(id, (share.get(id) ?? 0) + owed);
  }
  return { spent, paid, share };
}
