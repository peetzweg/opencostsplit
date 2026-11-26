import { useMemo, useState } from "react";
import { uid } from "@peetzweg/spaces-kit/client";
import { isPresent } from "@peetzweg/spaces-kit/protocol";
import { currencyDigits, draftExpense, isDate, parseAmount, plainAmount, sum, today, type Expense, type ExpenseDraft } from "../core/index.ts";
import { back } from "../router";
import { Field, Screen } from "./bits";
import { displayName, statusNote, useGroup, type Group } from "./group";

type Mode = "equal" | "exact" | "shares";

export function ExpenseScreen({ id, expenseId }: { id: string; expenseId?: string }) {
  const group = useGroup(id);
  const home = `/g/${id}`;
  if (group.status === "loading") return <Screen title="" backTo={home}><p className="muted center pad">Loading…</p></Screen>;
  const existing = expenseId ? group.state.expenses.find((e) => e.id === expenseId) : undefined;
  if (!group.space || (expenseId && !existing))
    return (
      <Screen title="Expense" backTo={home}>
        <section className="empty">
          <h2>This expense is gone</h2>
          <p className="muted">Someone deleted it, or it was never on this device.</p>
        </section>
      </Screen>
    );
  return <ExpenseForm key={expenseId ?? "new"} group={group} id={id} existing={existing} />;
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
    back(home);
  }

  async function remove() {
    if (!existing) return;
    await client.dispatch("expense.remove", { id: existing.id });
    back(home);
  }

  const label = (m: (typeof candidates)[number]) => `${displayName(m)}${m.id === me ? " (you)" : ""}${statusNote(m) ? ` · ${statusNote(m)}` : ""}`;
  const step = 10 ** -currencyDigits(currency);

  return (
    <Screen
      title={existing ? (canEdit ? "Edit expense" : "Expense") : "Add expense"}
      backTo={home}
      busy
      footer={
        canEdit ? (
          <>
            {tried && problem && <p className="warn-text center">{problem}</p>}
            <button className="primary big" onClick={() => void save()}>
              {existing ? "Save changes" : "Add expense"}
            </button>
          </>
        ) : undefined
      }
    >
      <fieldset className="form" disabled={!canEdit}>
        <Field label="What for?">
          <input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Dinner, tickets, groceries…" maxLength={140} autoFocus={!existing} enterKeyHint="next" name="description" />
        </Field>
        <Field label={`Amount (${currency})`}>
          <input value={amountText} onChange={(e) => setAmountText(e.target.value)} placeholder={plainAmount(0, currency)} inputMode={step < 1 ? "decimal" : "numeric"} autoComplete="off" name="amount" className="amount-input" />
        </Field>
        <div className="row">
          <Field label="Paid by">
            <select value={payer} onChange={(e) => setPayer(e.target.value)} name="payer">
              {candidates.map((m) => (
                <option key={m.id} value={m.id}>
                  {label(m)}
                </option>
              ))}
            </select>
          </Field>
          <Field label="When">
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} name="date" />
          </Field>
        </div>

        <div className="field">
          <span className="field-label">Split</span>
          <div className="segments" role="radiogroup" aria-label="How to split">
            {(["equal", "exact", "shares"] as const).map((m) => (
              <button type="button" key={m} role="radio" aria-checked={mode === m} className={mode === m ? "segment on" : "segment"} onClick={() => switchMode(m)}>
                {m === "equal" ? "Equally" : m === "exact" ? "Amounts" : "Shares"}
              </button>
            ))}
          </div>
        </div>

        <ul className="list split" data-mode={mode}>
          {candidates.map((m) => {
            const share = owed?.[m.id];
            return (
              <li key={m.id} className="row-static" data-member={m.name}>
                {mode === "equal" && (
                  <label className="check grow">
                    <input type="checkbox" checked={!excluded.has(m.id)} onChange={(e) => setExcluded((old) => (e.target.checked ? new Set([...old].filter((x) => x !== m.id)) : new Set([...old, m.id])))} />
                    <span>{label(m)}</span>
                  </label>
                )}
                {mode !== "equal" && <span className="grow">{label(m)}</span>}
                {mode === "exact" && <input className="mini" value={exact[m.id] ?? ""} onChange={(e) => setExact({ ...exact, [m.id]: e.target.value })} placeholder={plainAmount(0, currency)} inputMode={step < 1 ? "decimal" : "numeric"} aria-label={`Amount for ${displayName(m)}`} />}
                {mode === "shares" && (
                  <span className="stepper">
                    <button type="button" aria-label={`Fewer shares for ${displayName(m)}`} disabled={weightOf(m.id) <= 0} onClick={() => setWeights({ ...weights, [m.id]: Math.max(0, weightOf(m.id) - 1) })}>
                      −
                    </button>
                    <output aria-label={`Shares for ${displayName(m)}`}>{weightOf(m.id)}</output>
                    <button type="button" aria-label={`More shares for ${displayName(m)}`} onClick={() => setWeights({ ...weights, [m.id]: Math.min(99, weightOf(m.id) + 1) })}>
                      +
                    </button>
                  </span>
                )}
                {mode !== "exact" && <span className="share muted">{share !== undefined ? money(share) : "–"}</span>}
              </li>
            );
          })}
        </ul>
        {mode === "exact" && amount !== undefined && (
          <p className={left === 0 ? "muted small pad-x" : "warn-text small pad-x"} data-testid="left">
            {left === 0 ? "Adds up to the total." : left > 0 ? `${money(left)} left to assign.` : `${money(-left)} more than the total.`}
          </p>
        )}
        {mode === "equal" && candidates.length > 2 && (
          <p className="pad-x">
            <button type="button" className="link" onClick={() => setExcluded(excluded.size ? new Set() : new Set(candidates.map((m) => m.id)))}>
              {excluded.size ? "Select everyone" : "Select no one"}
            </button>
          </p>
        )}
      </fieldset>

      {existing && (
        <p className="muted small pad-x">
          Added by {group.name(existing.createdBy, { you: "you" })} on {new Date(existing.createdAt).toLocaleDateString()}
          {existing.editedAt ? `, changed by ${group.name(existing.editedBy, { you: "you" })} on ${new Date(existing.editedAt).toLocaleDateString()}` : ""}.
        </p>
      )}
      {existing && canEdit && (
        <p className="center">
          {confirmDelete ? (
            <>
              <button className="danger" onClick={() => void remove()}>
                Yes, delete it
              </button>{" "}
              <button className="link" onClick={() => setConfirmDelete(false)}>
                Keep it
              </button>
            </>
          ) : (
            <button className="link danger-text" onClick={() => setConfirmDelete(true)}>
              Delete expense
            </button>
          )}
        </p>
      )}
    </Screen>
  );
}
