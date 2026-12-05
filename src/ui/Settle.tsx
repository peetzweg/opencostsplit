import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { uid } from "@peetzweg/spaces-kit/client";
import { currencyDigits, parseAmount, parsePayment, plainAmount, settle, today, trim, type Transfer } from "../core/index.ts";
import { t } from "../i18n";
import { back, tabBehind } from "../platform/router";
import { tier } from "../platform/tier";
import { Avatar } from "./Avatar";
import { Thing } from "./Thing";
import { useGroup, type Group } from "./group/group";
import { haptic } from "../platform/haptics";
import { Keypad, press, type Key } from "./keypad";
import { PAYMENT_OBJECT } from "../pictures/objects";
import { boop, launch, shake } from "../platform/play";
import { Tray } from "./tray";
import { Money, Typed } from "./Money";
import { Morph } from "./Morph";

/** Which of the open payments to go through: all of them, those that are yours to pay or receive, or one. */
export type SettleScope = "all" | "mine" | Pick<Transfer, "from" | "to">;

/** What going through them came to. */
export interface SettleResult {
  /** Payments recorded, in order. */
  recorded: Transfer[];
  /** Payments answered with "not yet". */
  skipped: Transfer[];
  /** Nobody in the group owes anybody any more. */
  settled: boolean;
}

export interface SettleOptions {
  scope?: SettleScope;
  /** Show the all-settled moment as the last step when the group ends at zero. On by default. */
  celebrate?: boolean;
  /** Called once, when there's nothing left to ask (after the moment's button, if it was shown). */
  onDone: (result: SettleResult) => void;
}

const pairKey = (x: Pick<Transfer, "from" | "to">) => `${x.from}>${x.to}`;

/**
 * Settling up, one payment at a time: the fewest payments that bring everyone to zero (`settle`), each
 * asked in turn. "Paid" records it; "Not yet" leaves it open and moves on. The amount can be changed for
 * a part payment. When the last debt in the group is gone, the group's one moment.
 *
 * It's the steps of a tray, not a tray: whoever shows it supplies the tray (`SettleTray` below), or makes
 * these steps part of a longer one. (Round 8's closing of a group starts with exactly this, with
 * `scope: "all"`, and goes on from `onDone` when `result.settled`.)
 *
 *   const steps = useSettleSteps(group, { scope: "all", onDone });
 *   <Tray title={steps.title} step={steps.step} onBack={steps.onBack} onClose={…}>{steps.body}</Tray>
 */
export function useSettleSteps(group: Group, { scope = "all", celebrate = true, onDone }: SettleOptions): { title: string; step: string; onBack?: () => void; body: ReactNode; result: SettleResult } {
  const { net, me, client, currency, name, pair, people } = group;
  const decimals = currencyDigits(currency);
  const [recorded, setRecorded] = useState<Transfer[]>([]);
  const [skipped, setSkipped] = useState<Transfer[]>([]);
  // A pair that's been answered isn't asked again, whatever is left between them.
  const [answered, setAnswered] = useState<string[]>([]);
  const [editing, setEditing] = useState<string>();
  const [amountText, setAmountText] = useState("");
  const [busy, setBusy] = useState(false);
  const [told, setTold] = useState(false);
  const coin = useRef<HTMLSpanElement>(null);
  const figure = useRef<HTMLDivElement>(null);
  const [paymentId, setPaymentId] = useState(uid);

  const ready = group.status !== "loading";
  // Your own first: what you pay, then what you're paid, then what's between other people.
  const mineFirst = (x: Transfer) => (x.from === me ? 0 : x.to === me ? 1 : 2);
  const all = settle(net).sort((a, b) => mineFirst(a) - mineFirst(b));
  const open = all.filter((x) => !answered.includes(pairKey(x)) && (scope === "all" ? true : scope === "mine" ? x.from === me || x.to === me : x.from === scope.from && x.to === scope.to));
  // While one is being recorded (the coin is on its way across), it stays the one that's showing: the
  // balances have already moved on, and would have the next one up, or the tray gone, before it lands.
  const paying = useRef<Transfer>(undefined);
  const current = busy ? paying.current : open[0];
  const settled = people.length > 1 && all.length === 0;
  const result: SettleResult = { recorded, skipped, settled };
  const moment = ready && !busy && !current && settled && celebrate && recorded.length > 0;
  const total = recorded.length + skipped.length + open.length;

  // Nothing left to ask, and no moment to show: over to whoever asked.
  const finished = ready && !busy && !current && !moment;
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    if (!finished || told) return;
    setTold(true);
    done.current(result);
    // (`result` is what it is in the render that finished.)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finished, told]);

  const typed = parseAmount(amountText, currency) ?? 0;
  const amount = current ? (editing === pairKey(current) ? typed : current.amount) : 0;

  async function paid() {
    if (!current || busy) return;
    const body = { from: current.from, to: current.to, amount, date: today() };
    if (!amount || typeof parsePayment(body) === "string") return shake(figure.current);
    paying.current = current;
    const last = open.length === 1;
    const closes = last && !(celebrate && all.length === 1 && amount === current.amount);
    setBusy(true);
    haptic(); // on the tap: iOS only ticks inside the gesture, and the store write ends it
    // Stored and shown at once; sent when there's a connection, like an expense.
    await client.dispatch("payment.add", body, { id: paymentId });
    // The coin goes across, from who paid to who got it. When this was the last one, it flies on into the list.
    const el = coin.current;
    if (el && tier() === "full" && !editing) {
      const to = el.parentElement?.lastElementChild;
      const dx = to ? to.getBoundingClientRect().left - el.getBoundingClientRect().left : 0;
      await el.animate([{ transform: "none" }, { transform: `translate(${dx * 0.5}px, -18px) rotate(180deg)`, offset: 0.5 }, { transform: `translate(${dx}px, 0) rotate(360deg)` }], { duration: 420, easing: "cubic-bezier(0.32, 0.72, 0, 1)", fill: "forwards" }).finished.catch(() => {});
      boop(to, "scale(1.18)");
    }
    // (Only where the list is what's behind the tray: over the balances there's no row for it to land in,
    // and it would hang in the air. There the coin has arrived where it was going.)
    if (closes && group.space && tabBehind(group.space.id) === "expenses" && document.querySelector("#root .expenses")) launch(paymentId, el?.querySelector<HTMLElement>("img"));
    setRecorded((old) => [...old, { ...current, amount }]);
    setAnswered((old) => [...old, pairKey(current)]);
    setEditing(undefined);
    setPaymentId(uid());
    setBusy(false);
  }
  function notYet() {
    if (!current || busy) return;
    setSkipped((old) => [...old, current]);
    setAnswered((old) => [...old, pairKey(current)]);
    setEditing(undefined);
  }
  function edit() {
    if (!current) return;
    setAmountText(trim(plainAmount(current.amount, currency)));
    setEditing(pairKey(current));
  }

  const type = useCallback((key: Key) => setAmountText((text) => press(text, key, decimals)), [decimals]);
  const paste = useCallback(
    (text: string) => {
      const pasted = parseAmount(text, currency);
      if (pasted === undefined) return shake(figure.current);
      setAmountText(trim(plainAmount(pasted, currency)));
    },
    [currency],
  );
  // With a real keyboard, Enter is the tray's button.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Enter" || e.defaultPrevented || (e.target as HTMLElement | null)?.closest?.("#overlays :is(input:not(.pad-field), select, button, a)")) return;
      e.preventDefault();
      if (current) void paid();
      else if (moment) done.current(result);
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  });

  if (moment)
    return {
      title: t("hero.square"),
      step: "settled",
      result,
      body: (
        <>
          <div className="settled" data-testid="settled">
            <span className="settled-thing">
              <Thing id="beer" variant={3} size={104} />
            </span>
            <p className="settled-words">{t("hero.allSettled")}</p>
            <div className="hero-crowd" aria-hidden="true">
              {people.slice(0, 8).map((m, i) => (
                <span key={m.id} style={{ animationDelay: `${420 + i * 70}ms` }}>
                  <Avatar {...group.face(m.id)} size={36} />
                </span>
              ))}
            </div>
          </div>
          <button className="button primary big" onClick={() => !told && (setTold(true), onDone(result))}>
            {t("settle.done")}
          </button>
        </>
      ),
    };

  if (!current) return { title: t("settle.up"), step: "none", result, body: null };

  const key = pairKey(current);
  const line = t("transfer.line", { pair: pair(current.from, current.to), from: name(current.from), to: name(current.to) });
  const button = (
    <button className="button primary big" data-dim={amount > 0 ? undefined : ""} disabled={busy} onClick={() => void paid()}>
      <Morph text={t("settle.paid", { amount: group.money(amount) })} />
    </button>
  );
  if (editing === key)
    return {
      title: t("settle.howMuch"),
      step: `amount ${key}`,
      onBack: () => setEditing(undefined),
      result,
      body: (
        <>
          <div className="entry">
            <p className="settle-line">{line}</p>
            <div className="figure" ref={figure} data-testid="amount">
              <Typed text={amountText} currency={currency} caret />
            </div>
          </div>
          <Keypad onKey={type} onPaste={paste} decimals={decimals} value={amountText} />
          {button}
        </>
      ),
    };

  return {
    title: t("settle.up"),
    step: `pay ${key}`,
    result,
    body: (
      <>
        <div className="entry settle" data-from={name(current.from)} data-to={name(current.to)}>
          <div className="settle-pair">
            <Avatar {...group.face(current.from)} size={64} />
            <span className="settle-coin" ref={coin}>
              <Thing id={PAYMENT_OBJECT} variant={1} size={44} still />
            </span>
            <Avatar {...group.face(current.to)} size={64} />
          </div>
          <p className="settle-line">{line}</p>
          <div className="figure" ref={figure}>
            <button type="button" className="figure-button" aria-label={t("settle.change")} data-testid="settle-amount" data-text={group.money(current.amount)} onClick={edit}>
              <Money minor={current.amount} currency={currency} />
            </button>
          </div>
          {total > 1 && <p className="settle-count">{t("settle.count", { n: recorded.length + skipped.length + 1, total })}</p>}
        </div>
        {button}
        <button type="button" className="text-button quiet" onClick={notYet}>
          {t("settle.notYet")}
        </button>
      </>
    ),
  };
}

/** Settling up as a tray over the group: from the balances (all of it, or one line), by its own address. */
export function SettleTray({ id, from, to, mine }: { id: string; from?: string; to?: string; mine?: boolean }) {
  const group = useGroup(id);
  return <SettleSheet group={group} scope={from && to ? { from, to } : mine ? "mine" : "all"} onClose={() => back(`/g/${id}`)} />;
}

/** The same tray for whoever has the group already and wants it over their own screen (the group's settings; round 8's closing of a group). */
export function SettleSheet({ group, scope = "all", onClose }: { group: Group; scope?: SettleScope; onClose: () => void }) {
  const close = onClose;
  const steps = useSettleSteps(group, { scope, onDone: close });
  // Done, and on its way out: the tray leaves showing what it showed last.
  const kept = useRef(steps);
  if (steps.body) kept.current = steps;
  const shown = kept.current;
  if (group.status === "loading" || !shown.body) return null;
  return (
    <Tray title={shown.title} step={shown.step} onClose={close} onBack={shown.onBack}>
      {shown.body}
    </Tray>
  );
}
