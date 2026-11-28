import type { Expense, GroupState, Payment } from "../core/index.ts";

/** A line of the Expenses tab: an expense or a payment, with the day it's under and when it was added. */
export type Row = { date: string; at: number } & ({ expense: Expense } | { payment: Payment });

/** Expenses and payments in one list: the newest day first, and within a day the one added last first. */
export function expenseRows(state: Pick<GroupState, "expenses" | "payments">): Row[] {
  return [...state.expenses.map((expense) => ({ date: expense.date, at: expense.createdAt, expense })), ...state.payments.map((payment) => ({ date: payment.date, at: payment.createdAt, payment }))].sort(
    (a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.at - a.at),
  );
}

/** The rows under their days, in the rows' order. (One pass: a group of 3,000 entries has hundreds of days.) */
export function expenseSections(rows: readonly Row[]): { day: string; rows: Row[] }[] {
  const days = new Map<string, Row[]>();
  for (const r of rows) {
    const today = days.get(r.date);
    if (today) today.push(r);
    else days.set(r.date, [r]);
  }
  return [...days].map(([day, rows]) => ({ day, rows }));
}
