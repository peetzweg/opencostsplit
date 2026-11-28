import { settle, totals } from "../../core/index.ts";
import { rich, t } from "../../i18n";
import { go } from "../../platform/router";
import { Avatar } from "../Avatar";
import { displayName, goneNote, type Group } from "./group";
import { ChevronIcon } from "../icons";
import { boop } from "../../platform/play";
import { balanceOf } from "../../view/balance";

export function Balances({ group, id }: { group: Group; id: string }) {
  const { people, net, money, me, name, pair, member, canEdit, state, watching } = group;
  const transfers = settle(net);
  // What a balance is made of, for whoever looks: what each paid against what their share came to.
  const { paid, share, spent } = totals(state);
  return (
    <div className="stack">
      <ul className="list balances">
        {people.map((m) => {
          const amount = net.get(m.id) ?? 0;
          return (
            <li key={m.id} className="row-static" data-member={m.name}>
              <span onPointerDown={(e) => boop(e.currentTarget, "scale(1.2) translateY(-3px)")}>
                <Avatar {...group.face(m.id)} />
              </span>
              <div className="grow">
                <div className="row-title">{m.id === me ? rich("person.youMuted", { name: displayName(m) }) : displayName(m)}</div>
                {spent > 0 && (
                  <div className="row-sub" data-testid="paid-share">
                    {t("balances.paidShare", { paid: money(paid.get(m.id) ?? 0), share: money(share.get(m.id) ?? 0) })}
                  </div>
                )}
                {goneNote(m) && <div className="row-sub">{goneNote(m)}</div>}
              </div>
              <div className="right">{amount === 0 ? <span className="muted">{t("balances.settled")}</span> : <span className="amount" data-balance={balanceOf(amount)}>{money(amount, true)}</span>}</div>
            </li>
          );
        })}
      </ul>
      {transfers.length > 0 && (
        <section>
          <h3 className="heading">{t("balances.toSettle")}</h3>
          {/* Each line is the way into settling it: a tap, and it asks "paid?". */}
          <ul className="list transfers">
            {transfers.map((x) => {
              const line = (
                <>
                  <div className="grow">
                    <div className="row-title">{t("transfer.line", { pair: pair(x.from, x.to), from: name(x.from), to: name(x.to) })}</div>
                    {goneNote(member(x.from)) && <div className="row-sub">{goneNote(member(x.from))}</div>}
                  </div>
                  <span className="amount">{money(x.amount)}</span>
                </>
              );
              return (
                <li key={`${x.from}-${x.to}`} data-from={name(x.from)} data-to={name(x.to)}>
                  {canEdit ? (
                    <button className="row-link" onClick={() => go(`/g/${id}/settle?from=${x.from}&to=${x.to}`)}>
                      {line}
                      <ChevronIcon />
                    </button>
                  ) : (
                    <div className="row-static">{line}</div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {/* Settling up lives here, under the lines it goes through: one at a time, yours first. Not there when everyone is square. */}
      {canEdit && transfers.length > 0 && (
        <button className="button settle-up" data-testid="settle-up" onClick={() => go(`/g/${id}/settle`)}>
          {t("settle.up")}
        </button>
      )}
      {canEdit && people.length > 1 && (
        <button className="text-button quiet" onClick={() => go(`/g/${id}/pay`)}>
          {t("balances.record")}
        </button>
      )}
      {/* What the group has spent, said once and quietly. (A watcher's figure at the top already is the total.) */}
      {spent > 0 && !watching && (
        <p className="footnote" data-testid="total-spent">
          {t("balances.total", { amount: money(spent) })}
        </p>
      )}
    </div>
  );
}
