import { memo, useLayoutEffect, useMemo, useRef, type CSSProperties } from "react";
import { effectOn } from "../../core/index.ts";
import { t, useLocale } from "../../i18n";
import { go } from "../../platform/router";
import { useSettled } from "../Screen";
import { Thing } from "../Thing";
import { dayLabel, type Group } from "./group";
import { ClockIcon } from "../icons";
import { PAYMENT_OBJECT } from "../../pictures/objects";
import { usePictureOf } from "../../pictures/pictures";
import { awaited, land } from "../../platform/play";
import { expenseRows, expenseSections, type Row } from "../../view/expenses";
import { useWindow } from "../windowed";

/** How many of the list's rows arrive one by one: about what a screen shows under the figure. The rest come with the last. */
const ROW_STEPS = 6;

/** The object at the head of a row. */
export function RowThing({ concept, variant }: { concept: string; variant?: number }) {
  return (
    <span className="row-thing">
      <Thing id={concept} variant={variant} size={40} />
    </span>
  );
}

export function Expenses({ group, id, stepFrom }: { group: Group; id: string; stepFrom?: number }) {
  const { state, me, money, name, who, pair, canEdit, people } = group;
  const shared = Boolean(group.space?.shared);
  const settled = useSettled();
  // (Rows say "Settling" and "Not sent yet" themselves, in the language of the moment.)
  const locale = useLocale();
  const pictureOf = usePictureOf(state.expenses);
  // Worked out once per change of the entries, not on every render (a status change, a tray opening).
  const rows = useMemo(() => expenseRows(state), [state.expenses, state.payments]);
  const sections = useMemo(() => expenseSections(rows), [rows]);
  const order = useMemo(() => new Map(rows.map((r, i) => [r, i])), [rows]);
  // The list as the window sees it: each day's heading, then its rows.
  const items = useMemo(() => sections.flatMap(({ day, rows: today }) => [{ key: `day:${day}`, head: true }, ...today.map((r) => ({ key: keyOf(r) }))]), [sections]);
  const { ref, start, end, isNew } = useWindow<HTMLDivElement>(items, { name: "expenses", locale });
  // Arriving, the rows in the first window come in one by one; rows that come into it later were simply there.
  const arriving = useRef<Set<string> | undefined>(undefined);
  arriving.current ??= new Set(items.slice(start, end).map((it) => it.key));
  if (!rows.length)
    return (
      <section className="empty">
        <Thing id="receipt" size={88} />
        <h2>{t("empty.title")}</h2>
        {people.length < 2 && canEdit ? (
          <>
            <p>{t("empty.people")}</p>
            <button className="button" onClick={() => go(`/g/${id}/people`)}>
              {t("empty.addPeople")}
            </button>
          </>
        ) : (
          <p>{t(canEdit ? "empty.first" : "empty.nobody")}</p>
        )}
      </section>
    );
  // Arriving: each row's place in the line, a day's heading with its first row.
  const step = (r: Row | undefined) => (stepFrom === undefined || !r || !arriving.current!.has(keyOf(r)) ? undefined : stepFrom + Math.min(order.get(r) ?? 0, ROW_STEPS - 1));
  // Only what's in the window: each day that has something in it, with its heading if that's in it too.
  let at = 0;
  const shown = sections.flatMap(({ day, rows: today }) => {
    const head = at;
    at += today.length + 1;
    if (at <= start || head >= end) return [];
    return [{ day, today, head: head >= start, from: Math.max(0, start - head - 1), to: Math.min(today.length, end - head - 1) }];
  });
  return (
    <div className="stack" data-settled={settled} ref={ref}>
      {shown.map(({ day, today, head, from, to }) => (
        <section key={day} className="day">
          {head && (
            <h3 className="heading" data-w={`day:${day}`} data-new={isNew(`day:${day}`) ? "" : undefined} data-arrive={step(today[0]) === undefined ? undefined : ""} style={stepStyle(step(today[0]))}>
              {dayLabel(day)}
            </h3>
          )}
          <ul className="list expenses">
            {today.slice(from, to).map((r, k) => {
              const place = { of: today.length, at: from + k + 1, fresh: isNew(keyOf(r)) };
              if ("payment" in r) {
                const p = r.payment;
                const title = t("row.payment", { pair: pair(p.from, p.to), from: name(p.from), to: name(p.to) });
                return <PaymentRow key={p.id} group={id} id={p.id} title={title} waiting={p.pending && shared} amount={money(p.amount)} landing={awaited(p.id)} step={step(r)} locale={locale} {...place} />;
              }
              const e = r.expense;
              const effect = effectOn(e, me);
              const { concept, variant } = pictureOf(e);
              const sub = t("row.paid", { who: who(e.payer), name: name(e.payer), amount: money(e.amount) });
              return <ExpenseRow key={e.id} group={id} id={e.id} concept={concept} variant={variant} title={e.description} sub={sub} waiting={e.pending && shared} amount={effect !== 0 ? money(effect, true) : undefined} landing={awaited(e.id)} step={step(r)} locale={locale} {...place} />;
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}

const keyOf = (r: Row) => ("payment" in r ? r.payment.id : r.expense.id);

const stepStyle = (step: number | undefined) => (step === undefined ? undefined : ({ "--step": step } as CSSProperties));

/**
 * A row is given only what it shows, as plain values, so it's drawn again only when that changes: not
 * when the group's status changes, a tray opens over it, or another row is added. (`locale`: its own
 * words, "Settling" and "Not sent yet", are in the language of the moment.)
 */
type RowProps = { group: string; id: string; title: string; waiting: boolean; landing: boolean; step?: number; locale: string; of: number; at: number; fresh: boolean };

/** What every row's item carries: its key for the window, whether it's new (it rises into place), its place among the day's rows (only some are in the page), and its step when arriving. */
/** A row that's on its way here from the tray (its picture, words and amount in the air) is where they land. */
function useLanding(id: string) {
  const ref = useRef<HTMLLIElement>(null);
  useLayoutEffect(() => land(id, ref.current), [id]);
  return ref;
}

const rowAttributes = ({ id, landing, step, of, at, fresh }: RowProps) => ({ "data-w": id, "data-new": fresh ? "" : undefined, "data-landing": landing ? "" : undefined, "data-arrive": step === undefined ? undefined : "", "aria-setsize": of, "aria-posinset": at, style: stepStyle(step) });

const ExpenseRow = memo(function ExpenseRow(props: RowProps & { concept: string; variant: number; sub: string; amount?: string }) {
  const { group, id, concept, variant, title, sub, waiting, amount } = props;
  const ref = useLanding(id);
  return (
    <li ref={ref} {...rowAttributes(props)}>
      <button className="row-link" onClick={() => go(`/g/${group}/e/${id}`)}>
        <RowThing concept={concept} variant={variant} />
        <div className="grow">
          <div className="row-title">{title}</div>
          <div className="row-sub">
            {sub} {waiting && <Waiting />}
          </div>
        </div>
        {amount !== undefined && <span className="amount">{amount}</span>}
      </button>
    </li>
  );
});

const PaymentRow = memo(function PaymentRow(props: RowProps & { amount: string }) {
  const { group, id, title, waiting, amount } = props;
  const ref = useLanding(id);
  return (
    <li ref={ref} {...rowAttributes(props)}>
      <button className="row-link" onClick={() => go(`/g/${group}/pay?edit=${id}`)}>
        <RowThing concept={PAYMENT_OBJECT} variant={1} />
        <div className="grow">
          <div className="row-title">{title}</div>
          <div className="row-sub">
            {t("row.settling")} {waiting && <Waiting />}
          </div>
        </div>
        <span className="amount">{amount}</span>
      </button>
    </li>
  );
});

/** A change that hasn't reached the server yet. */
export const Waiting = () => (
  <span className="waiting" role="img" aria-label={t("waiting")}>
    <ClockIcon />
  </span>
);
