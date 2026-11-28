import { useLayoutEffect, useRef, type CSSProperties } from "react";
import { effectOn } from "../../core/index.ts";
import { t } from "../../i18n";
import { go } from "../../platform/router";
import { useSettled } from "../Screen";
import { Thing } from "../Thing";
import { dayLabel, type Group } from "./group";
import { ClockIcon } from "../icons";
import { PAYMENT_OBJECT, type Picture } from "../../pictures/objects";
import { usePictureOf } from "../../pictures/pictures";
import { awaited, land } from "../../platform/play";
import { expenseRows, expenseSections, type Row } from "../../view/expenses";

/** How many of the list's rows arrive one by one: about what a screen shows under the figure. The rest come with the last. */
const ROW_STEPS = 6;

/** The object at the head of a row. If it's on its way here from the tray, this is where it lands. */
export function RowThing({ id, picture }: { id: string; picture: Picture }) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => land(id, ref.current?.querySelector("img")), [id]);
  return (
    <span className="row-thing" ref={ref}>
      <Thing id={picture.concept} variant={picture.variant} size={40} />
    </span>
  );
}

export function Expenses({ group, id, stepFrom }: { group: Group; id: string; stepFrom?: number }) {
  const { state, me, money, name, who, pair, canEdit, people } = group;
  const shared = Boolean(group.space?.shared);
  const settled = useSettled();
  const pictureOf = usePictureOf(state.expenses);
  const rows = expenseRows(state);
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
  const order = new Map(rows.map((r, i) => [r, i]));
  const step = (r: Row | undefined) => (stepFrom === undefined || !r ? undefined : ({ "--step": stepFrom + Math.min(order.get(r) ?? 0, ROW_STEPS - 1) } as CSSProperties));
  return (
    <div className="stack" data-settled={settled}>
      {expenseSections(rows).map(({ day, rows: today }) => (
        <section key={day} className="day">
          <h3 className="heading" style={step(today[0])}>
            {dayLabel(day)}
          </h3>
          <ul className="list expenses">
            {today.map((r) => {
                if ("payment" in r) {
                  const p = r.payment;
                  return (
                    <li key={p.id} data-landing={awaited(p.id) ? "" : undefined} style={step(r)}>
                      <button className="row-link" onClick={() => canEdit && go(`/g/${id}/pay?edit=${p.id}`)}>
                        <RowThing id={p.id} picture={{ concept: PAYMENT_OBJECT, variant: 1 }} />
                        <div className="grow">
                          <div className="row-title">{t("row.payment", { pair: pair(p.from, p.to), from: name(p.from), to: name(p.to) })}</div>
                          <div className="row-sub">
                            {t("row.settling")} {p.pending && shared && <Waiting />}
                          </div>
                        </div>
                        <span className="amount">{money(p.amount)}</span>
                      </button>
                    </li>
                  );
                }
                const e = r.expense;
                const effect = effectOn(e, me);
                return (
                  <li key={e.id} data-landing={awaited(e.id) ? "" : undefined} style={step(r)}>
                    <button className="row-link" onClick={() => go(`/g/${id}/e/${e.id}`)}>
                      <RowThing id={e.id} picture={pictureOf(e)} />
                      <div className="grow">
                        <div className="row-title">{e.description}</div>
                        <div className="row-sub">
                          {t("row.paid", { who: who(e.payer), name: name(e.payer), amount: money(e.amount) })} {e.pending && shared && <Waiting />}
                        </div>
                      </div>
                      {effect !== 0 && <span className="amount">{money(effect, true)}</span>}
                    </button>
                  </li>
                );
              })}
          </ul>
        </section>
      ))}
    </div>
  );
}

/** A change that hasn't reached the server yet. */
export const Waiting = () => (
  <span className="waiting" role="img" aria-label={t("waiting")}>
    <ClockIcon />
  </span>
);
