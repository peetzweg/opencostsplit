import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { forgetSpace } from "@peetzweg/spaces-kit/client";
import { activityFeed, effectOn, settle, totals, type Expense, type FeedEntry, type Payment } from "../core/index.ts";
import { rich, t, type MessageKey } from "../i18n";
import { isArriving } from "../handover";
import { tier } from "../tier";
import { entranceOf, go, markVisited, type Tab } from "../router";
import { Avatar } from "./Avatar";
import { Segments } from "./controls";
import { Screen, useSettled } from "./Screen";
import { Status } from "./Status";
import { Thing } from "./Thing";
import { dayLabel, displayName, goneNote, timeAgo, useGroup, type Group } from "./group";
import { ChevronIcon, ClockIcon, DrawnCheck, PeopleIcon, PlusIcon } from "./icons";
import { NewerNeeded } from "./Newer";
import { PAYMENT_OBJECT, type Picture } from "../pictures/objects";
import { usePictureOf } from "../pictures/pictures";
import { awaited, boop, land } from "./play";
import { Money } from "./Money";

const tabs = () =>
  [
    ["expenses", t("tabs.expenses")],
    ["balances", t("tabs.balances")],
    ["activity", t("tabs.activity")],
  ] as const;

/** Arriving, a group's parts come in this order: its name, the figure, the tabs, then the list from here on. */
const PANEL_STEP = 3;
/** How many of the list's rows arrive one by one: about what a screen shows under the figure. The rest come with the last. */
const ROW_STEPS = 6;

/** What the server says when it refuses a change (src/core/rules.ts), in the reader's language. Anything else is shown as it came. */
const REASONS: Record<string, MessageKey> = {
  "this expense was deleted in the meantime": "reason.deleted",
  "someone else changed this expense in the meantime": "reason.changed",
  "the currency can't change once there are expenses": "reason.currencyFixed",
  "the currency is a three-letter code, like EUR": "reason.currency",
  "there's no such expense": "reason.noExpense",
  "there's no such payment": "reason.noPayment",
  "you can look, but not change anything here": "reason.viewer",
  "unknown op version; update the app": "reason.update",
  "unknown op kind; update the app": "reason.update",
  "unknown kind of split; update the app": "reason.update",
  "whoever paid isn't in this group": "reason.notMember",
  "someone in the split isn't in this group": "reason.notMember",
  "a payment is between two people in this group": "reason.notMember",
};

export function GroupScreen({ id, tab }: { id: string; tab: Tab }) {
  const group = useGroup(id);
  const { space, status, canEdit, state } = group;
  const settled = useSettled();
  // How it arrives is settled the moment it's put up, by what brought it here (the router's `Entrance`).
  // Once it has arrived, or shows another tab, that's over: a tab opened later doesn't arrive again.
  const [arrival] = useState(() => ({ kind: entranceOf(id), tab, fresh: isArriving() }));
  const [arrived, setArrived] = useState(false);
  const loaded = status !== "loading";
  useEffect(() => markVisited(id), [id]);
  useEffect(() => {
    if (!loaded || !arrival.kind) return;
    const timer = setTimeout(() => setArrived(true), 900);
    return () => clearTimeout(timer);
  }, [loaded, arrival]);
  const enter = !arrived && arrival.tab === tab ? arrival.kind : undefined;
  if (status === "loading") return <Screen backTo="/" loading />;
  if (!space)
    return (
      <Screen backTo="/">
        <section className="empty">
          <Thing id="key" size={88} />
          <h2>{t("group.missing.title")}</h2>
          <p>{t("group.missing.text")}</p>
          <button className="button" onClick={() => go("/", { replace: true })}>
            {t("group.missing.button")}
          </button>
        </section>
      </Screen>
    );

  const started = state.expenses.length + state.payments.length > 0;
  return (
    <Screen
      title={space.title || t("group.untitled")}
      flies
      enter={enter}
      backTo="/"
      action={
        <button className="icon-button" aria-label={t("group.people")} onClick={() => go(`/g/${id}/people`)}>
          <PeopleIcon />
        </button>
      }
      dock={
        canEdit ? (
          <button className="button primary big" onClick={() => go(`/g/${id}/add`)}>
            <PlusIcon size={20} /> {t("group.add")}
          </button>
        ) : undefined
      }
    >
      {space.denied && (
        <div className="notice">
          <p>{t(space.denied === "deleted" ? "group.deleted" : space.denied === "replaced" ? "group.signedOut" : "group.noAccess")}</p>
          <button className="text-button" onClick={() => void forgetSpace(id).then(() => go("/", { replace: true }))}>
            {t("group.forget")}
          </button>
        </div>
      )}
      <Rejected group={group} />
      {started && <Hero group={group} fade={settled} />}
      <Status group={group} />
      <NewerNeeded unread={state.unread} />
      {(started || tab !== "expenses") && <Segments kind="tab" fade={settled} value={tab} options={tabs()} onChange={(t) => go(`/g/${id}${t === "expenses" ? "" : `/${t}`}`, { replace: true })} />}
      {/* The list's first rows arrive one by one, each with its own place in the line (`--step`); anything else in the panel arrives as one. */}
      <div className="panel" key={tab} data-fade={settled} data-rows={tab === "expenses" && started ? "" : undefined}>
        {tab === "expenses" && <Expenses group={group} id={id} stepFrom={enter === "stagger" || arrival.fresh ? PANEL_STEP : undefined} />}
        {tab === "balances" && <Balances group={group} id={id} />}
        {tab === "activity" && <ActivityList group={group} />}
      </div>
    </Screen>
  );
}

/** Changes the server refused: said out loud, with the reason, until dismissed. Never dropped silently. */
function Rejected({ group }: { group: Group }) {
  const { rejected, client, money, name } = group;
  if (!rejected.length) return null;
  const what = (r: (typeof rejected)[number]) => {
    const b = (r.body ?? {}) as { description?: string; amount?: number; from?: string; to?: string; name?: string; title?: string };
    switch (r.kind) {
      case "expense.add":
        return t("rejected.expense.add", { description: b.description, amount: money(b.amount ?? 0) });
      case "expense.edit":
        return t("rejected.expense.edit", { description: b.description });
      case "expense.remove":
        return t("rejected.expense.remove");
      case "payment.add":
        return t("rejected.payment.add", { from: name(b.from), to: name(b.to), amount: money(b.amount ?? 0) });
      case "payment.remove":
        return t("rejected.payment.remove");
      case "member.add":
        return t("rejected.member.add", { name: b.name });
      case "member.name":
        return t("rejected.member.name", { name: b.name });
      case "member.remove":
        return t("rejected.member.remove");
      case "space.title":
        return t("rejected.space.title", { title: b.title });
      case "space.info":
        return t("rejected.space.info");
      default:
        return t("rejected.other");
    }
  };
  const why = (reason: string) => (REASONS[reason] ? t(REASONS[reason]) : `${reason.replace(/^./, (c) => c.toUpperCase())}.`);
  return (
    <ul className="stack">
      {rejected.map((r) => (
        <li key={r.id} className="notice">
          <p>
            <b>{what(r)}</b> {why(r.reason)}
          </p>
          <button className="text-button" onClick={() => void client.dismissRejected(r.id)}>
            {t("rejected.dismiss")}
          </button>
        </li>
      ))}
    </ul>
  );
}

/**
 * The one thing the screen is for: where you stand, in the biggest type on it. A label, the figure, and
 * at most one short line: who it goes to or comes from. Nothing else: what everyone paid and the group's
 * total are under Balances. When the last debt in the group is paid while you watch, it gets its moment:
 * the figure rolls down to nothing, a check draws itself, and everyone hops. Once; after that it's just
 * "All settled".
 */
function Hero({ group, fade }: { group: Group; fade?: string }) {
  const { net, me, state, watching, currency, people } = group;
  const mine = (me && net.get(me)) || 0;
  // (Settled with whom? A group of one has nobody to be square with.)
  const allSettled = people.length > 1 && [...net.values()].every((n) => n === 0);
  const was = useRef(allSettled);
  const [moment, setMoment] = useState(false);
  useEffect(() => {
    // (Settled in the tray, the moment was the tray's: it isn't played a second time behind it.)
    if (allSettled && !was.current && !document.querySelector(".tray-layer")) setMoment(true);
    if (!allSettled) setMoment(false);
    was.current = allSettled;
  }, [allSettled]);
  // Who the figure is settled with (the fewest payments, the same lines as under Balances): a name when
  // it's one person, a count when it's several.
  const mineWith = watching || !me ? [] : settle(net).filter((x) => (mine < 0 ? x.from === me : x.to === me));
  const other = mineWith[0] && (mine < 0 ? mineWith[0].to : mineWith[0].from);
  // The figure as text. When it's an amount, how long it is: a long one is set smaller, so it always fits its line.
  const amount = watching ? totals(state).spent : allSettled || mine === 0 ? undefined : Math.abs(mine);
  const figure = amount !== undefined ? group.money(amount) : t(allSettled ? "hero.allSettled" : "hero.youSettled");
  return (
    <section className="hero" data-moment={moment ? "" : undefined} data-fade={fade}>
      <div className="hero-label">{t(watching ? "hero.spent" : allSettled ? "hero.square" : mine > 0 ? "hero.owed" : mine < 0 ? "hero.owe" : "hero.nothing")}</div>
      <div className="hero-figure" data-testid="my-balance" data-text={figure} style={amount === undefined ? undefined : ({ "--chars": figure.length } as CSSProperties)}>
        {watching ? (
          <Money minor={totals(state).spent} currency={currency} />
        ) : allSettled ? (
          <span className="hero-settled">
            {t("hero.allSettled")} <DrawnCheck size={44} />
          </span>
        ) : mine === 0 ? (
          <span className="hero-settled">{t("hero.youSettled")}</span>
        ) : (
          <Money minor={Math.abs(mine)} currency={currency} />
        )}
      </div>
      {mineWith.length > 0 && (
        <div className="hero-with" data-testid="settles-with">
          {t(mine < 0 ? "hero.to" : "hero.from", { count: mineWith.length, name: group.name(other) })}
        </div>
      )}
      {allSettled && !watching && (
        <div className="hero-crowd" aria-hidden="true">
          {people.slice(0, 8).map((m, i) => (
            <span key={m.id} style={{ animationDelay: `${500 + i * 70}ms` }}>
              <Avatar {...group.face(m.id)} size={32} />
            </span>
          ))}
        </div>
      )}
    </section>
  );
}

/** The object at the head of a row. If it's on its way here from the tray, this is where it lands. */
function RowThing({ id, picture }: { id: string; picture: Picture }) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => land(id, ref.current?.querySelector("img")), [id]);
  return (
    <span className="row-thing" ref={ref}>
      <Thing id={picture.concept} variant={picture.variant} size={40} />
    </span>
  );
}

function Expenses({ group, id, stepFrom }: { group: Group; id: string; stepFrom?: number }) {
  const { state, me, money, name, who, pair, canEdit, people } = group;
  const shared = Boolean(group.space?.shared);
  const settled = useSettled();
  const pictureOf = usePictureOf(state.expenses);
  type Row = { date: string; at: number } & ({ expense: Expense } | { payment: Payment });
  const rows: Row[] = [...state.expenses.map((expense) => ({ date: expense.date, at: expense.createdAt, expense })), ...state.payments.map((payment) => ({ date: payment.date, at: payment.createdAt, payment }))].sort(
    (a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.at - a.at),
  );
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
  const days = [...new Set(rows.map((r) => r.date))];
  // Arriving: each row's place in the line, a day's heading with its first row.
  const order = new Map(rows.map((r, i) => [r, i]));
  const step = (r: Row | undefined) => (stepFrom === undefined || !r ? undefined : ({ "--step": stepFrom + Math.min(order.get(r) ?? 0, ROW_STEPS - 1) } as CSSProperties));
  return (
    <div className="stack" data-settled={settled}>
      {days.map((day) => (
        <section key={day} className="day">
          <h3 className="heading" style={step(rows.find((r) => r.date === day))}>
            {dayLabel(day)}
          </h3>
          <ul className="list expenses">
            {rows
              .filter((r) => r.date === day)
              .map((r) => {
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
const Waiting = () => (
  <span className="waiting" role="img" aria-label={t("waiting")}>
    <ClockIcon />
  </span>
);

function Balances({ group, id }: { group: Group; id: string }) {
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
              <div className="right">{amount === 0 ? <span className="muted">{t("balances.settled")}</span> : <span className="amount">{money(amount, true)}</span>}</div>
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

function ActivityList({ group }: { group: Group }) {
  const { state, members, name, who, pair, money, me } = group;
  const feed = activityFeed(state, members);
  if (!feed.length) return <p className="footnote">{t("activity.empty")}</p>;
  // Who made the link someone came in with, when the log says.
  const link = (inviter: string | undefined) => ({ link: inviter === undefined ? "none" : who(inviter), inviter: name(inviter) });
  const line = (a: FeedEntry) => {
    const by = { who: who(a.by), by: name(a.by) };
    switch (a.type) {
      case "expense.add":
      case "expense.edit":
      case "expense.remove":
        return rich(`activity.${a.type}`, { ...by, description: a.description, amount: money(a.amount) });
      case "payment.add": {
        const paid = { pair: pair(a.from, a.to), from: name(a.from), to: name(a.to), amount: money(a.amount) };
        return a.by === a.from || !a.by ? rich("activity.payment.add", paid) : rich("activity.payment.recorded", { ...by, ...paid });
      }
      case "payment.remove":
        return rich("activity.payment.remove", { ...by, amount: money(a.amount), from: name(a.from), to: name(a.to) });
      case "member.add":
        return rich("activity.member.add", { ...by, name: a.name });
      case "member.remove":
        return a.memberId === a.by ? rich("activity.member.left", by) : rich("activity.member.removed", { ...by, whom: who(a.memberId), name: name(a.memberId) });
      case "member.name":
        return rich(a.memberId === a.by ? "activity.member.renamedSelf" : "activity.member.renamedOther", { ...by, name: a.name });
      case "group.title":
        return rich("activity.group.title", { ...by, title: a.title });
      case "group.currency":
        return rich("activity.group.currency", { ...by, currency: a.currency });
      case "member.join": {
        if (a.founder) return rich("activity.started", by);
        const key = a.was === "placeholder" ? "activity.member.ownSpot" : a.was ? "activity.member.back" : "activity.joined";
        return rich(key, { ...by, ...link(a.inviter) });
      }
      case "member.claim":
        return rich("activity.member.newDevice", { ...by, ...link(a.inviter) });
    }
  };
  return (
    <ul className="list activity">
      {feed.map((a) => (
        <li key={a.id} className="row-static">
          <div className="grow">
            <div className="activity-line">{line(a)}</div>
            <div className="row-sub">
              {timeAgo(a.at)} {a.pending && group.space?.shared && <Waiting />}
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}
