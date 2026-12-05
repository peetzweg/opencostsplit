import { useIsPresent } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { uid } from "@peetzweg/spaces-kit/client";
import { currencyDigits, mayChange, parseAmount, parsePayment, plainAmount, today } from "../core/index.ts";
import { rich, shortDay, t } from "../i18n";
import { back } from "../platform/router";
import { Avatar } from "./Avatar";
import { Thing } from "./Thing";
import { DateStep } from "./dates";
import { dayLabel, displayName, useGroup, type Group } from "./group/group";
import { haptic } from "../platform/haptics";
import { Keypad, press, type Key } from "./keypad";
import { PAYMENT_OBJECT } from "../pictures/objects";
import { shake } from "../platform/play";
import { Tray } from "./tray";
import { Money, Typed } from "./Money";
import { Morph } from "./Morph";

/** Record that someone handed someone money, outside the app: a settle-up. Or take such a record back. A tray over the group. */
export function PayTray({ id, from, to, amount, paymentId }: { id: string; from?: string; to?: string; amount?: number; paymentId?: string }) {
  const group = useGroup(id);
  const { client, name, pair, state, canEdit, currency, me } = group;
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
      <Tray title={t(payment ? "pay.title" : "expense.gone.title")} onClose={close}>
        {payment ? (
          <>
            <div className="entry">
              <Thing id={PAYMENT_OBJECT} variant={1} size={72} />
              <div className="figure">
                <Money minor={payment.amount} currency={currency} />
              </div>
              <p className="tray-text">{t("pay.detail", { pair: pair(payment.from, payment.to), from: name(payment.from), to: name(payment.to), day: dayLabel(payment.date) })}</p>
            </div>
            {/* Only whoever recorded it takes it back, or the owner once they're gone (core/rules.ts); anyone else sees who did. */}
            {payment.createdBy && payment.createdBy !== me && <p className="footnote center">{t("entry.addedBy", { name: name(payment.createdBy) })}</p>}
            {canEdit && mayChange(payment, group) && (
              <button className="button danger big" onClick={() => (haptic(), void client.dispatch("payment.remove", { id: payment.id }).then(close))}>
                {t("pay.takeBack")}
              </button>
            )}
          </>
        ) : (
          <p className="tray-text">{t("pay.goneText")}</p>
        )}
      </Tray>
    );
  }

  return <PayFlow group={group} id={id} from={from} to={to} amount={amount} />;
}

function PayFlow({ group, id, from, to, amount }: { group: Group; id: string; from?: string; to?: string; amount?: number }) {
  const { people, me, currency, client, short } = group;
  const home = `/g/${id}/balances`;
  const decimals = currencyDigits(currency);
  const [paymentId] = useState(uid);
  const [step, setStep] = useState<"amount" | "from" | "to" | "date">("amount");
  const [payer, setPayer] = useState(from ?? me ?? "");
  const [payee, setPayee] = useState(to ?? "");
  const [amountText, setAmountText] = useState(amount ? plainAmount(amount, currency) : "");
  const [date, setDate] = useState(today());
  const figure = useRef<HTMLDivElement>(null);
  const chips = useRef<HTMLDivElement>(null);
  const saving = useRef(false);
  const value = parseAmount(amountText, currency) ?? 0;
  const body = { from: payer, to: payee, amount: value, date };
  const type = useCallback((key: Key) => step === "amount" && setAmountText((text) => press(text, key, decimals)), [step, decimals]);

  async function save() {
    // A second press before the first has gone back: one save, one way back.
    if (saving.current) return;
    if (!payer || !payee || payer === payee) return shake(chips.current);
    if (!value || typeof parsePayment(body) === "string") return shake(figure.current);
    saving.current = true;
    haptic(); // on the tap: iOS only ticks inside the gesture, and the store write ends it
    try {
      await client.dispatch("payment.add", body, { id: paymentId });
    } catch (e) {
      saving.current = false;
      throw e;
    }
    back(home);
  }
  const paste = useCallback(
    (text: string) => {
      const pasted = parseAmount(text, currency);
      if (pasted === undefined) return shake(figure.current);
      if (step === "amount") setAmountText(plainAmount(pasted, currency));
    },
    [step, currency],
  );
  // With a real keyboard, Enter is the tray's button.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Enter" || e.defaultPrevented || step !== "amount" || (e.target as HTMLElement | null)?.closest?.("#overlays :is(input:not(.pad-field), select, button, a)")) return;
      e.preventDefault();
      void save();
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  });
  const pick = step === "from" ? setPayer : setPayee;
  return (
    <Tray title={t(step === "from" ? "pay.whoPaid" : step === "to" ? "pay.whoGot" : step === "date" ? "date.title" : "pay.record.title")} step={step} onClose={() => back(home)} onBack={step === "amount" ? undefined : () => setStep("amount")}>
      {step === "amount" ? (
        <>
          <div className="entry">
            <div className="entry-thing">
              <Thing id={PAYMENT_OBJECT} variant={1} size={72} />
            </div>
            <div className="figure" ref={figure} data-testid="amount">
              <Typed text={amountText} currency={currency} caret />
            </div>
          </div>
          <div className="chips chips-line" ref={chips}>
            {/* "You paid Bob", "Von dir an Bob", "De ti para Bob": the words around the two names are the language's. */}
            {rich("pay.sentence", {
              w: (chunks) => <span className="chips-word">{chunks}</span>,
              from: () => (
                <button type="button" className="chip" aria-label={t("pay.from.label")} onClick={() => setStep("from")}>
                  {!payer ? t("pay.from.empty") : payer === me ? t("pay.from.you") : <span className="chip-name">{short(payer)}</span>}
                </button>
              ),
              to: () => (
                <button type="button" className="chip" aria-label={t("pay.to.label")} onClick={() => setStep("to")}>
                  {!payee ? t("pay.to.empty") : payee === me ? t("pay.to.you") : <span className="chip-name">{short(payee)}</span>}
                </button>
              ),
            })}
            <button type="button" className="chip" aria-label={`${t("date.when")}: ${dayLabel(date)}`} onClick={() => setStep("date")}>
              {shortDay(date)}
            </button>
          </div>
          <Keypad onKey={type} onPaste={paste} decimals={decimals} value={amountText} />
          <button className="button primary big" onClick={() => void save()}>
            <Morph text={value > 0 ? t("pay.record", { amount: group.money(value) }) : t("pay.recordEmpty")} />
          </button>
        </>
      ) : step === "date" ? (
        <DateStep value={date} onPick={(day) => (setDate(day), setStep("amount"))} />
      ) : (
        <ul className="people tray-scroll">
          {people
            .filter((m) => m.id !== (step === "from" ? payee : payer))
            .map((m) => (
              <li key={m.id}>
                <button type="button" className="person" aria-pressed={m.id === (step === "from" ? payer : payee)} onClick={() => (pick(m.id), setStep("amount"))}>
                  <Avatar {...group.face(m.id)} />
                  <span className="grow">{m.id === me ? t("person.you", { name: displayName(m) }) : displayName(m)}</span>
                </button>
              </li>
            ))}
        </ul>
      )}
    </Tray>
  );
}
