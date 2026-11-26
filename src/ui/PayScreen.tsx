import { useState } from "react";
import { parseAmount, parsePayment, plainAmount, today } from "../core/index.ts";
import { back } from "../router";
import { Field, Screen } from "./bits";
import { displayName, statusNote, useGroup, type Group } from "./group";

/** Record that someone handed someone money, outside the app: a settle-up. Or take such a record back. */
export function PayScreen({ id, from, to, amount, paymentId }: { id: string; from?: string; to?: string; amount?: number; paymentId?: string }) {
  const group = useGroup(id);
  const { money, client, name, state, canEdit } = group;
  const home = `/g/${id}/balances`;
  if (group.status === "loading") return <Screen title="" backTo={home}><p className="muted center pad">Loading…</p></Screen>;

  if (paymentId) {
    const payment = state.payments.find((p) => p.id === paymentId);
    return (
      <Screen title="Payment" backTo={`/g/${id}`}>
        {payment ? (
          <section className="empty">
            <h2>
              {name(payment.from)} paid {name(payment.to, { you: "you" })} {money(payment.amount)}
            </h2>
            <p className="muted">
              On {payment.date}, recorded by {name(payment.createdBy, { you: "you" })}.
            </p>
            {canEdit && (
              <button className="danger" onClick={() => void client.dispatch("payment.remove", { id: payment.id }).then(() => back(`/g/${id}`))}>
                Take this payment back
              </button>
            )}
          </section>
        ) : (
          <section className="empty">
            <h2>This payment is gone</h2>
          </section>
        )}
      </Screen>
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
    <Screen
      title="Record a payment"
      backTo={home}
      busy
      footer={
        <>
          {tried && problem && <p className="warn-text center">{problem}</p>}
          <button className="primary big" onClick={() => void save()}>
            Record payment
          </button>
        </>
      }
    >
      <div className="form">
        <p className="muted pad-x">For money that changed hands outside the app: cash, a bank transfer. It settles the balance between the two.</p>
        <Field label="Who paid">
          <select value={payer} onChange={(e) => setPayer(e.target.value)} name="from">
            {options}
          </select>
        </Field>
        <Field label="To whom">
          <select value={payee} onChange={(e) => setPayee(e.target.value)} name="to">
            {options}
          </select>
        </Field>
        <Field label={`Amount (${currency})`}>
          <input value={amountText} onChange={(e) => setAmountText(e.target.value)} placeholder={plainAmount(0, currency)} inputMode="decimal" autoComplete="off" name="amount" className="amount-input" />
        </Field>
        <Field label="When">
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} name="date" />
        </Field>
      </div>
    </Screen>
  );
}
