import { useIsPresent } from "motion/react";
import { useCallback, useRef, useState } from "react";
import { uid } from "@peetzweg/spaces-kit/client";
import { currencyDigits, parseAmount, parsePayment, plainAmount, today } from "../core/index.ts";
import { back } from "../router";
import { Avatar, DateChip, Thing } from "./bits";
import { currencySign } from "./ExpenseForm";
import { dayLabel, displayName, useGroup, type Group } from "./group";
import { haptic } from "./haptics";
import { Keypad, press, type Key } from "./keypad";
import { PAYMENT_OBJECT } from "./objects";
import { launch, shake } from "./play";
import { Tray } from "./tray";
import { Money, Morph, Typed } from "./type";

/** Record that someone handed someone money, outside the app: a settle-up. Or take such a record back. A tray over the group. */
export function PayTray({ id, from, to, amount, paymentId }: { id: string; from?: string; to?: string; amount?: number; paymentId?: string }) {
  const group = useGroup(id);
  const { client, name, state, canEdit, currency } = group;
  const present = useIsPresent();
  const found = paymentId ? state.payments.find((p) => p.id === paymentId) : undefined;
  // Taken back a moment ago: the tray still shows it while it leaves.
  const kept = useRef(found);
  if (found) kept.current = found;
  const payment = found ?? (present ? undefined : kept.current);
  if (group.status === "loading") return null;

  if (paymentId) {
    const close = () => back(`/g/${id}`);
    return (
      <Tray title={payment ? "Payment" : "Gone"} onClose={close}>
        {payment ? (
          <>
            <div className="entry">
              <Thing id={PAYMENT_OBJECT} size={72} />
              <Money className="figure" minor={payment.amount} currency={currency} />
              <p className="tray-text">
                {name(payment.from)} paid {name(payment.to, { you: "you" })} · {dayLabel(payment.date)}
              </p>
            </div>
            {canEdit && (
              <button className="button danger big" onClick={() => void client.dispatch("payment.remove", { id: payment.id }).then(() => (haptic(), close()))}>
                Take it back
              </button>
            )}
          </>
        ) : (
          <p className="tray-text">Someone took this payment back.</p>
        )}
      </Tray>
    );
  }

  return <PayFlow group={group} id={id} from={from} to={to} amount={amount} />;
}

function PayFlow({ group, id, from, to, amount }: { group: Group; id: string; from?: string; to?: string; amount?: number }) {
  const { people, me, currency, client, name, member } = group;
  const home = `/g/${id}/balances`;
  const decimals = currencyDigits(currency);
  const [paymentId] = useState(uid);
  const [step, setStep] = useState<"amount" | "from" | "to">("amount");
  const [payer, setPayer] = useState(from ?? me ?? "");
  const [payee, setPayee] = useState(to ?? "");
  const [amountText, setAmountText] = useState(amount ? plainAmount(amount, currency) : "");
  const [date, setDate] = useState(today());
  const thing = useRef<HTMLDivElement>(null);
  const figure = useRef<HTMLDivElement>(null);
  const chips = useRef<HTMLDivElement>(null);
  const value = parseAmount(amountText, currency) ?? 0;
  const body = { from: payer, to: payee, amount: value, date };
  const type = useCallback((key: Key) => step === "amount" && setAmountText((text) => press(text, key, decimals)), [step, decimals]);

  async function save() {
    if (!payer || !payee || payer === payee) return shake(chips.current);
    if (!value || typeof parsePayment(body) === "string") return shake(figure.current);
    launch(paymentId, thing.current?.querySelector("img"));
    await client.dispatch("payment.add", body, { id: paymentId });
    haptic();
    back(home);
  }
  const pick = step === "from" ? setPayer : setPayee;
  return (
    <Tray title={step === "from" ? "Who paid?" : step === "to" ? "Who got it?" : "Record a payment"} step={step} onClose={() => back(home)} onBack={step === "amount" ? undefined : () => setStep("amount")}>
      {step === "amount" ? (
        <>
          <div className="entry">
            <div className="entry-thing" ref={thing}>
              <Thing id={PAYMENT_OBJECT} size={72} />
            </div>
            <div className="figure" ref={figure} data-testid="amount">
              <Typed text={amountText} sign={currencySign(currency)} caret />
            </div>
          </div>
          <div className="chips" ref={chips}>
            <button type="button" className="chip" aria-label="Who paid" onClick={() => setStep("from")}>
              {payer ? name(payer) : "Who paid?"}
            </button>
            <span className="chips-word">paid</span>
            <button type="button" className="chip" aria-label="To whom" onClick={() => setStep("to")}>
              {payee ? name(payee, { you: "you" }) : "whom?"}
            </button>
            <DateChip value={date} label={dayLabel(date)} onChange={setDate} />
          </div>
          <Keypad onKey={type} decimals={decimals} />
          <button className="button primary big" onClick={() => void save()}>
            <Morph text={value > 0 ? `Record ${group.money(value)}` : "Record payment"} />
          </button>
        </>
      ) : (
        <ul className="people tray-scroll">
          {people
            .filter((m) => m.id !== (step === "from" ? payee : payer))
            .map((m) => (
              <li key={m.id}>
                <button type="button" className="person" aria-pressed={m.id === (step === "from" ? payer : payee)} onClick={() => (pick(m.id), setStep("amount"))}>
                  <Avatar text={group.initials(m.id)} />
                  <span className="grow">
                    {displayName(m)}
                    {m.id === me ? " (you)" : ""}
                  </span>
                </button>
              </li>
            ))}
        </ul>
      )}
    </Tray>
  );
}
