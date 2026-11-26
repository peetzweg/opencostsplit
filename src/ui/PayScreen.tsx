import { useIsPresent } from "motion/react";
import { useRef, useState } from "react";
import { parseAmount, parsePayment, plainAmount, today } from "../core/index.ts";
import { back } from "../router";
import { FormRow } from "./bits";
import { AmountField } from "./ExpenseForm";
import { dayLabel, displayName, statusNote, useGroup, type Group } from "./group";
import { haptic } from "./haptics";
import { Sheet } from "./sheet";

/** Record that someone handed someone money, outside the app: a settle-up. Or take such a record back. A sheet over the group. */
export function PaySheet({ id, from, to, amount, paymentId }: { id: string; from?: string; to?: string; amount?: number; paymentId?: string }) {
  const group = useGroup(id);
  const { money, client, name, state, canEdit } = group;
  const present = useIsPresent();
  const found = paymentId ? state.payments.find((p) => p.id === paymentId) : undefined;
  // Taken back a moment ago: the sheet still shows it while it slides away.
  const kept = useRef(found);
  if (found) kept.current = found;
  const payment = found ?? (present ? undefined : kept.current);
  if (group.status === "loading") return null;

  if (paymentId) {
    const close = () => back(`/g/${id}`);
    return (
      <Sheet title="Payment" onClose={close}>
        {payment ? (
          <div className="stack">
            <p className="sheet-figure">{money(payment.amount)}</p>
            <p className="sheet-text center">
              {name(payment.from)} paid {name(payment.to, { you: "you" })} · {dayLabel(payment.date)}
            </p>
            {canEdit && (
              <button className="button danger" onClick={() => void client.dispatch("payment.remove", { id: payment.id }).then(close)}>
                Take this payment back
              </button>
            )}
          </div>
        ) : (
          <p className="sheet-text center">This payment is gone.</p>
        )}
      </Sheet>
    );
  }

  return <PayForm group={group} id={id} from={from} to={to} amount={amount} />;
}

function PayForm({ group, id, from, to, amount }: { group: Group; id: string; from?: string; to?: string; amount?: number }) {
  const { people, me, currency, client } = group;
  const home = `/g/${id}/balances`;
  const [payer, setPayer] = useState(from ?? me ?? "");
  const [payee, setPayee] = useState(to ?? "");
  const [amountText, setAmountText] = useState(amount ? plainAmount(amount, currency) : "");
  const [date, setDate] = useState(today());
  const [tried, setTried] = useState(false);
  const value = parseAmount(amountText, currency);
  const body = { from: payer, to: payee, amount: value ?? 0, date };
  const check = parsePayment(body);
  const problem = !payer || !payee ? "Pick who paid whom." : payer === payee ? "Pick two different people." : !value ? "Enter the amount." : typeof check === "string" ? check : undefined;

  async function save() {
    setTried(true);
    if (problem) return;
    await client.dispatch("payment.add", body);
    haptic();
    back(home);
  }
  const options = (
    <>
      <option value="" disabled>
        Pick…
      </option>
      {people.map((m) => (
        <option key={m.id} value={m.id}>
          {displayName(m)}
          {m.id === me ? " (you)" : ""}
          {statusNote(m) ? ` · ${statusNote(m)}` : ""}
        </option>
      ))}
    </>
  );
  return (
    <Sheet
      title="Record a payment"
      onClose={() => back(home)}
      footer={
        <>
          {tried && problem && <p className="error-text center">{problem}</p>}
          <button className="button primary big" onClick={() => void save()}>
            Record payment
          </button>
        </>
      }
    >
      <div className="stack">
        <AmountField value={amountText} onChange={setAmountText} currency={currency} autoFocus={!amount} />
        <ul className="list">
          <FormRow label="From">
            <select value={payer} onChange={(e) => setPayer(e.target.value)} name="from" aria-label="Who paid">
              {options}
            </select>
          </FormRow>
          <FormRow label="To">
            <select value={payee} onChange={(e) => setPayee(e.target.value)} name="to" aria-label="To whom">
              {options}
            </select>
          </FormRow>
          <FormRow label="When">
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} name="date" />
          </FormRow>
        </ul>
        <p className="footnote center">For money that changed hands outside the app.</p>
      </div>
    </Sheet>
  );
}
