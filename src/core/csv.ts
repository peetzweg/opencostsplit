import type { Member } from "@peetzweg/spaces-kit/protocol";
import { balances } from "./balances.ts";
import { plainAmount } from "./money.ts";
import type { GroupState } from "./ops.ts";

const cell = (value: string | number) => {
  // A leading =, +, - or @ would run as a formula in a spreadsheet. A plain negative number is fine.
  const text = typeof value === "string" && /^[=+\-@\t\r]/.test(value) && !/^-\d+(\.\d+)?$/.test(value) ? `'${value}` : String(value);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

/**
 * The group as a CSV file: one row per expense and payment with what each person owes, then the
 * balances. Amounts are plain decimals ("12.50"), so a spreadsheet reads them as numbers.
 */
export function toCsv(state: GroupState, members: readonly Member[], currency: string): string {
  const net = balances(state);
  const involved = new Set<string>(net.keys());
  for (const e of state.expenses) for (const id of Object.keys(e.owed)) involved.add(id);
  const people = [...members.filter((m) => involved.has(m.id)), ...[...involved].filter((id) => !members.some((m) => m.id === id)).map((id) => ({ id, name: "Someone" }))];
  const name = (id: string) => people.find((m) => m.id === id)?.name ?? "Someone";
  const money = (minor: number) => plainAmount(minor, currency);
  const rows: (string | number)[][] = [["Date", "Type", "Description", "Paid by", "Amount", "Currency", ...people.map((m) => m.name)]];
  const dated = [
    ...state.expenses.map((e) => ({ date: e.date, at: e.createdAt, row: [e.date, "Expense", e.description, name(e.payer), money(e.amount), currency, ...people.map((m) => (m.id in e.owed ? money(e.owed[m.id]!) : ""))] })),
    ...state.payments.map((p) => ({ date: p.date, at: p.createdAt, row: [p.date, "Payment", `${name(p.from)} paid ${name(p.to)}`, name(p.from), money(p.amount), currency, ...people.map((m) => (m.id === p.to ? money(p.amount) : ""))] })),
  ].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.at - b.at));
  rows.push(...dated.map((d) => d.row));
  rows.push(["", "Balance", "above zero: is owed; below: owes", "", "", currency, ...people.map((m) => money(net.get(m.id) ?? 0))]);
  return rows.map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
}
