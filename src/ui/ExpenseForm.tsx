import { useIsPresent } from "motion/react";
import { useMemo, useRef, useState } from "react";
import { uid } from "@peetzweg/spaces-kit/client";
import { isPresent } from "@peetzweg/spaces-kit/protocol";
import { currencyDigits, draftExpense, isDate, parseAmount, plainAmount, sum, today, type Expense, type ExpenseDraft } from "../core/index.ts";
import { back } from "../router";
import { FormRow, Segments } from "./bits";
import { displayName, statusNote, useGroup, type Group } from "./group";
import { haptic } from "./haptics";
import { MinusIcon, PlusIcon } from "./icons";
import { Sheet } from "./sheet";

type Mode = "equal" | "exact" | "shares";
const MODES = [
  ["equal", "Equally"],
  ["exact", "Amounts"],
  ["shares", "Shares"],
] as const;

/** The currency's sign, to stand in front of the amount being typed. */
export const currencySign = (currency: string) => {
  try {
    return new Intl.NumberFormat(undefined, { style: "currency", currency, currencyDisplay: "narrowSymbol" }).formatToParts(0).find((p) => p.type === "currency")?.value ?? currency;
  } catch {
    return currency;
  }
};

/** The big number at the top of a form. It grows with what's typed, so the currency sign stays next to it. */
export function AmountField({ value, onChange, currency, autoFocus }: { value: string; onChange: (text: string) => void; currency: string; autoFocus?: boolean }) {
  const placeholder = plainAmount(0, currency);
  return (
    <label className="amount-field">
      <span className="amount-sign">{currencySign(currency)}</span>
      <span className="amount-box">
        <span aria-hidden="true">{value || placeholder}</span>
        <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} inputMode={currencyDigits(currency) > 0 ? "decimal" : "numeric"} autoComplete="off" name="amount" aria-label={`Amount (${currency})`} data-autofocus={autoFocus ? "" : undefined} enterKeyHint="next" />
      </span>
    </label>
  );
}

/** Adding an expense, or looking at one: a sheet over the group. */
export function ExpenseSheet({ id, expenseId }: { id: string; expenseId?: string }) {
  const group = useGroup(id);
  const present = useIsPresent();
  const found = expenseId ? group.state.expenses.find((e) => e.id === expenseId) : undefined;
  // Deleted a moment ago: the sheet still shows it while it slides away.
  const kept = useRef(found);
  if (found) kept.current = found;
  const existing = found ?? (present ? undefined : kept.current);
  const close = () => back(`/g/${id}`);
  if (group.status === "loading") return null;
  if (!group.space || (expenseId && !existing))
    return (
      <Sheet title="Expense" onClose={close}>
        <p className="sheet-text center">This expense is gone. Someone deleted it.</p>
      </Sheet>
    );
  return <ExpenseForm group={group} id={id} existing={existing} />;
}

function ExpenseForm({ group, id, existing }: { group: Group; id: string; existing?: Expense }) {
  const { members, me, currency, money, canEdit, client } = group;
  const home = `/g/${id}`;
  // The expense's id decides who gets a leftover cent, so a new one has its id before it's saved.
  const [expenseId] = useState(() => existing?.id ?? uid());
  const candidates = useMemo(() => members.filter((m) => isPresent(m) || (existing && (m.id in existing.owed || m.id === existing.payer))), [members, existing]);

  const [description, setDescription] = useState(existing?.description ?? "");
  const [amountText, setAmountText] = useState(existing ? plainAmount(existing.amount, currency) : "");
  const [payer, setPayer] = useState(existing?.payer ?? me ?? candidates[0]?.id ?? "");
  const [date, setDate] = useState(existing?.date ?? today());
  const [mode, setMode] = useState<Mode>(existing?.split.mode ?? "equal");
  // New people who join while the form is open are in an equal split unless unticked: track who's out, not who's in.
  const [excluded, setExcluded] = useState<Set<string>>(() => new Set(existing ? candidates.filter((m) => !(m.id in existing.owed)).map((m) => m.id) : []));
  const [exact, setExact] = useState<Record<string, string>>(() => (existing?.split.mode === "exact" ? Object.fromEntries(Object.entries(existing.owed).map(([k, v]) => [k, plainAmount(v, currency)])) : {}));
  const [weights, setWeights] = useState<Record<string, number>>(() => (existing?.split.mode === "shares" ? { ...existing.split.weights } : {}));
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [tried, setTried] = useState(false);

  const amount = parseAmount(amountText, currency);
  const weightOf = (memberId: string) => weights[memberId] ?? (existing?.split.mode === "shares" ? 0 : 1);
  const exactAmounts = Object.fromEntries(candidates.map((m) => [m.id, parseAmount(exact[m.id] ?? "", currency) ?? 0]));
  const split: ExpenseDraft["split"] =
    mode === "equal"
      ? { mode, among: candidates.filter((m) => !excluded.has(m.id)).map((m) => m.id) }
      : mode === "exact"
        ? { mode, amounts: exactAmounts }
        : { mode, weights: Object.fromEntries(candidates.map((m) => [m.id, weightOf(m.id)])) };
  const body = amount === undefined ? "enter an amount" : draftExpense({ description, amount, payer, date, split }, expenseId);
  const owed = typeof body === "string" ? undefined : body.owed;
  const assigned = sum(Object.values(exactAmounts));
  const left = (amount ?? 0) - assigned;
  const problem = !description.trim() ? "Say what it was for." : amount === undefined || amount <= 0 ? "Enter the amount." : !payer ? "Pick who paid." : !isDate(date) ? "Pick the day." : typeof body === "string" ? body.replace(/^./, (c) => c.toUpperCase()) + "." : undefined;

  function switchMode(next: Mode) {
    // Going to exact amounts starts from what the current split works out to, so it's a small edit from there.
    if (next === "exact" && owed && !Object.values(exact).some(Boolean)) setExact(Object.fromEntries(Object.entries(owed).map(([k, v]) => [k, plainAmount(v, currency)])));
    if (next === "shares" && !Object.keys(weights).length) setWeights(Object.fromEntries(candidates.map((m) => [m.id, mode === "equal" && excluded.has(m.id) ? 0 : 1])));
    setMode(next);
  }

  async function save() {
    setTried(true);
    if (problem || typeof body === "string") return;
    // Stored and shown at once; sent when there's a connection.
    if (existing) await client.dispatch("expense.edit", { id: existing.id, ...body });
    else await client.dispatch("expense.add", body, { id: expenseId });
    // The sheet leaving and the row arriving say it worked; no announcement on top.
    haptic();
    back(home);
  }

  async function remove() {
    if (!existing) return;
    await client.dispatch("expense.remove", { id: existing.id });
    back(home);
  }

  const label = (m: (typeof candidates)[number]) => `${displayName(m)}${m.id === me ? " (you)" : ""}${statusNote(m) ? ` · ${statusNote(m)}` : ""}`;
  /** In the list of who shares it: just the name. */
  const short = (m: (typeof candidates)[number]) => `${displayName(m)}${m.id === me ? " (you)" : ""}`;
  const step = 10 ** -currencyDigits(currency);

  return (
    <Sheet
      tall
      title={existing ? (canEdit ? "Edit expense" : "Expense") : "New expense"}
      onClose={() => back(home)}
      footer={
        canEdit ? (
          <>
            {tried && problem && <p className="error-text center">{problem}</p>}
            <button className="button primary big" onClick={() => void save()}>
              {existing ? "Save changes" : "Add expense"}
            </button>
          </>
        ) : undefined
      }
    >
      <fieldset className="stack" disabled={!canEdit}>
        <AmountField value={amountText} onChange={setAmountText} currency={currency} autoFocus={!existing} />
        <ul className="list">
          <li>
            <input className="row-input" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What for?" aria-label="What for?" maxLength={140} enterKeyHint="done" name="description" />
          </li>
          <FormRow label="Paid by">
            <select value={payer} onChange={(e) => setPayer(e.target.value)} name="payer">
              {candidates.map((m) => (
                <option key={m.id} value={m.id}>
                  {label(m)}
                </option>
              ))}
            </select>
          </FormRow>
          <FormRow label="When">
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} name="date" />
          </FormRow>
        </ul>

        <section>
          <h3 className="heading">
            Split
            {mode === "equal" && candidates.length > 2 && (
              <button type="button" className="heading-action" onClick={() => setExcluded(excluded.size ? new Set() : new Set(candidates.map((m) => m.id)))}>
                {excluded.size ? "Everyone" : "No one"}
              </button>
            )}
          </h3>
          <div className="stack tight">
            <Segments kind="radio" label="How to split" value={mode} options={MODES} onChange={switchMode} />
            <ul className="list split" data-mode={mode}>
              {candidates.map((m) => {
                const share = owed?.[m.id];
                return (
                  <li key={m.id} className="row-static" data-member={m.name}>
                    {mode === "equal" && (
                      <label className="check grow">
                        <input type="checkbox" checked={!excluded.has(m.id)} onChange={(e) => setExcluded((old) => (e.target.checked ? new Set([...old].filter((x) => x !== m.id)) : new Set([...old, m.id])))} />
                        <span>{short(m)}</span>
                      </label>
                    )}
                    {mode !== "equal" && <span className="grow">{short(m)}</span>}
                    {mode === "exact" && <input className="mini" value={exact[m.id] ?? ""} onChange={(e) => setExact({ ...exact, [m.id]: e.target.value })} placeholder={plainAmount(0, currency)} inputMode={step < 1 ? "decimal" : "numeric"} aria-label={`Amount for ${displayName(m)}`} />}
                    {mode === "shares" && (
                      <span className="stepper">
                        <button type="button" aria-label={`Fewer shares for ${displayName(m)}`} disabled={weightOf(m.id) <= 0} onClick={() => setWeights({ ...weights, [m.id]: Math.max(0, weightOf(m.id) - 1) })}>
                          <MinusIcon size={18} />
                        </button>
                        <output aria-label={`Shares for ${displayName(m)}`}>{weightOf(m.id)}</output>
                        <button type="button" aria-label={`More shares for ${displayName(m)}`} onClick={() => setWeights({ ...weights, [m.id]: Math.min(99, weightOf(m.id) + 1) })}>
                          <PlusIcon size={18} />
                        </button>
                      </span>
                    )}
                    {mode !== "exact" && <span className="share">{share !== undefined ? money(share) : "–"}</span>}
                  </li>
                );
              })}
            </ul>
            {mode === "exact" && amount !== undefined && left !== 0 && (
              <p className="footnote error-text" data-testid="left">
                {left > 0 ? `${money(left)} left to assign.` : `${money(-left)} more than the total.`}
              </p>
            )}
          </div>
        </section>
      </fieldset>

      {existing && canEdit && (
        <div className="sheet-end">
          {confirmDelete ? (
            <div className="row">
              <button className="button danger grow" onClick={() => void remove()}>
                Yes, delete it
              </button>
              <button className="button grow" onClick={() => setConfirmDelete(false)}>
                Keep it
              </button>
            </div>
          ) : (
            <button className="text-button danger" onClick={() => setConfirmDelete(true)}>
              Delete expense
            </button>
          )}
        </div>
      )}
      {existing && (
        <p className="footnote center">
          Added by {group.name(existing.createdBy, { you: "you" })} on {new Date(existing.createdAt).toLocaleDateString()}
          {existing.editedAt ? `, changed by ${group.name(existing.editedBy, { you: "you" })} on ${new Date(existing.editedAt).toLocaleDateString()}` : ""}
        </p>
      )}
    </Sheet>
  );
}
