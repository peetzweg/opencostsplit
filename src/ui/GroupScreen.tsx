import { forgetSpace } from "@peetzweg/spaces-kit/client";
import { activityFeed, effectOn, settle, totals, type Expense, type FeedEntry, type Payment } from "../core/index.ts";
import { go, type Tab } from "../router";
import { Amount, Avatar, Screen, Segments, Status, useSettled } from "./bits";
import { dayLabel, displayName, statusNote, timeAgo, useGroup, type Group } from "./group";
import { ArrowIcon, ClockIcon, PeopleIcon, PlusIcon, ReceiptIcon } from "./icons";

const TABS = [
  ["expenses", "Expenses"],
  ["balances", "Balances"],
  ["activity", "Activity"],
] as const;

export function GroupScreen({ id, tab }: { id: string; tab: Tab }) {
  const group = useGroup(id);
  const { space, status, canEdit, state } = group;
  const settled = useSettled();
  if (status === "loading") return <Screen backTo="/" loading />;
  if (!space)
    return (
      <Screen backTo="/">
        <section className="empty">
          <ReceiptIcon size={56} className="empty-icon" />
          <h2>This group isn't on this device</h2>
          <p>Open your invite link again to get it back.</p>
          <button className="button" onClick={() => go("/", { replace: true })}>
            Go to my groups
          </button>
        </section>
      </Screen>
    );

  const started = state.expenses.length + state.payments.length > 0;
  return (
    <Screen
      title={space.title || "Untitled group"}
      inline
      backTo="/"
      action={
        <button className="icon-button" aria-label="People and sharing" onClick={() => go(`/g/${id}/people`)}>
          <PeopleIcon />
        </button>
      }
      dock={
        canEdit ? (
          <button className="button primary big" onClick={() => go(`/g/${id}/add`)}>
            <PlusIcon size={20} /> Add expense
          </button>
        ) : undefined
      }
    >
      {space.denied && (
        <div className="notice">
          <p>{space.denied === "deleted" ? "This group was deleted by its owner." : "You no longer have access to this group."}</p>
          <button className="text-button" onClick={() => void forgetSpace(id).then(() => go("/", { replace: true }))}>
            Remove it from this device
          </button>
        </div>
      )}
      <Rejected group={group} />
      {started && <Hero group={group} />}
      <Status group={group} />
      {(started || tab !== "expenses") && <Segments kind="tab" value={tab} options={TABS} onChange={(t) => go(`/g/${id}${t === "expenses" ? "" : `/${t}`}`, { replace: true })} />}
      <div className="panel" key={tab} data-fade={settled}>
        {tab === "expenses" && <Expenses group={group} id={id} />}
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
        return `Adding "${b.description}" (${money(b.amount ?? 0)})`;
      case "expense.edit":
        return `Changing "${b.description}"`;
      case "expense.remove":
        return "Deleting an expense";
      case "payment.add":
        return `The payment from ${name(b.from)} to ${name(b.to)} (${money(b.amount ?? 0)})`;
      case "payment.remove":
        return "Taking back a payment";
      case "member.add":
        return `Adding ${b.name}`;
      case "member.name":
        return `Renaming to ${b.name}`;
      case "member.remove":
        return "Removing someone";
      case "space.title":
        return `Renaming the group to "${b.title}"`;
      case "space.info":
        return "Changing the currency";
      default:
        return "A change";
    }
  };
  return (
    <ul className="stack">
      {rejected.map((r) => (
        <li key={r.id} className="notice">
          <p>
            <b>{what(r)} didn't go through.</b> {r.reason.replace(/^./, (c) => c.toUpperCase())}.
          </p>
          <button className="text-button" onClick={() => void client.dismissRejected(r.id)}>
            Dismiss
          </button>
        </li>
      ))}
    </ul>
  );
}

/** The one thing the screen is for: where you stand. */
function Hero({ group }: { group: Group }) {
  const { net, me, money, state, watching } = group;
  const mine = (me && net.get(me)) || 0;
  return (
    <section className="hero">
      {(watching || mine !== 0) && <div className="hero-label">{watching ? "Spent so far" : mine > 0 ? "You're owed" : "You owe"}</div>}
      <div className="hero-figure" data-testid="my-balance" data-words={!watching && mine === 0 ? "" : undefined}>
        {watching ? money(totals(state).spent) : mine === 0 ? "All settled" : <Amount value={mine} text={money(Math.abs(mine))} />}
      </div>
    </section>
  );
}

function Expenses({ group, id }: { group: Group; id: string }) {
  const { state, me, money, name, canEdit, people } = group;
  const shared = Boolean(group.space?.shared);
  const settled = useSettled();
  type Row = { date: string; at: number } & ({ expense: Expense } | { payment: Payment });
  const rows: Row[] = [...state.expenses.map((expense) => ({ date: expense.date, at: expense.createdAt, expense })), ...state.payments.map((payment) => ({ date: payment.date, at: payment.createdAt, payment }))].sort(
    (a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.at - a.at),
  );
  if (!rows.length)
    return (
      <section className="empty">
        <ReceiptIcon size={56} className="empty-icon" />
        <h2>No expenses yet</h2>
        {people.length < 2 && canEdit ? (
          <>
            <p>Start with who's in. They can join later.</p>
            <button className="button" onClick={() => go(`/g/${id}/people`)}>
              Add people
            </button>
          </>
        ) : (
          <p>{canEdit ? "Add the first thing someone paid for." : "Nothing has been added yet."}</p>
        )}
      </section>
    );
  const days = [...new Set(rows.map((r) => r.date))];
  return (
    <div className="stack" data-settled={settled}>
      {days.map((day) => (
        <section key={day} className="day">
          <h3 className="heading">{dayLabel(day)}</h3>
          <ul className="list expenses">
            {rows
              .filter((r) => r.date === day)
              .map((r) => {
                if ("payment" in r) {
                  const p = r.payment;
                  return (
                    <li key={p.id}>
                      <button className="row-link" onClick={() => canEdit && go(`/g/${id}/pay?edit=${p.id}`)}>
                        <span className="pay-mark">
                          <ArrowIcon size={18} />
                        </span>
                        <div className="grow">
                          <div className="row-title">
                            {name(p.from)} paid {name(p.to, { you: "you" })}
                          </div>
                        </div>
                        {p.pending && shared && <Waiting />}
                        <span className="amount">{money(p.amount)}</span>
                      </button>
                    </li>
                  );
                }
                const e = r.expense;
                const effect = effectOn(e, me);
                return (
                  <li key={e.id}>
                    <button className="row-link" onClick={() => go(`/g/${id}/e/${e.id}`)}>
                      <div className="grow">
                        <div className="row-title">{e.description}</div>
                        <div className="row-sub">
                          {name(e.payer)} paid {money(e.amount)} {e.pending && shared && <Waiting />}
                        </div>
                      </div>
                      {effect !== 0 && <Amount value={effect} text={money(effect, true)} />}
                    </button>
                  </li>
                );
              })}
          </ul>
        </section>
      ))}
      {!group.watching && <p className="footnote center">{money(totals(state).spent)} spent in total</p>}
    </div>
  );
}

/** A change that hasn't reached the server yet. */
const Waiting = () => (
  <span className="waiting" role="img" aria-label="Waiting to sync">
    <ClockIcon />
  </span>
);

function Balances({ group, id }: { group: Group; id: string }) {
  const { people, net, money, me, name, member, canEdit } = group;
  const transfers = settle(net);
  return (
    <div className="stack">
      <ul className="list balances with-avatars">
        {people.map((m) => {
          const amount = net.get(m.id) ?? 0;
          return (
            <li key={m.id} className="row-static" data-member={m.name}>
              <Avatar id={m.id} name={displayName(m)} />
              <div className="grow">
                <div className="row-title">
                  {displayName(m)}
                  {m.id === me && <span className="muted"> (you)</span>}
                </div>
                {statusNote(m) && <div className="row-sub">{statusNote(m)}</div>}
              </div>
              <div className="right">{amount === 0 ? <span className="muted">settled</span> : <Amount value={amount} text={money(amount, true)} />}</div>
            </li>
          );
        })}
      </ul>
      {transfers.length > 0 && (
        <section>
          <h3 className="heading">Settle up</h3>
          <ul className="list transfers">
            {transfers.map((t) => (
              <li key={`${t.from}-${t.to}`} className="row-static">
                <div className="grow">
                  <div className="row-title">
                    {name(t.from)} {t.from === me ? "pay" : "pays"} {name(t.to, { you: "you" })}
                  </div>
                  <div className="row-sub">
                    {money(t.amount)}
                    {statusNote(member(t.from)) && ` · ${displayName(member(t.from))} ${statusNote(member(t.from))}`}
                  </div>
                </div>
                {canEdit && (
                  <button className="capsule" onClick={() => go(`/g/${id}/pay?from=${t.from}&to=${t.to}&amount=${t.amount}`)}>
                    Mark as paid
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
      {canEdit && people.length > 1 && (
        <button className="text-button" onClick={() => go(`/g/${id}/pay`)}>
          Record a payment
        </button>
      )}
    </div>
  );
}

function ActivityList({ group }: { group: Group }) {
  const { state, members, name, money, me } = group;
  const feed = activityFeed(state, members);
  if (!feed.length) return <p className="footnote center">Nothing has happened yet.</p>;
  const line = (a: FeedEntry) => {
    const by = name(a.by);
    switch (a.type) {
      case "expense.add":
        return <>{by} added <b>{a.description}</b> · {money(a.amount)}</>;
      case "expense.edit":
        return <>{by} changed <b>{a.description}</b> · {money(a.amount)}</>;
      case "expense.remove":
        return <>{by} deleted <b>{a.description}</b> · {money(a.amount)}</>;
      case "payment.add":
        return a.by === a.from || !a.by ? <>{name(a.from)} paid {name(a.to, { you: "you" })} <b>{money(a.amount)}</b></> : <>{by} recorded: {name(a.from, { you: "you" })} paid {name(a.to, { you: "you" })} <b>{money(a.amount)}</b></>;
      case "payment.remove":
        return <>{by} took back the payment of {money(a.amount)} from {name(a.from, { you: "you" })} to {name(a.to, { you: "you" })}</>;
      case "member.add":
        return <>{by} added <b>{a.name}</b></>;
      case "member.remove":
        return a.memberId === a.by ? <>{by} left the group</> : <>{by} removed {name(a.memberId, { you: "you" })}</>;
      case "member.name":
        return a.memberId === a.by ? <>{by} changed {a.by === me ? "your" : "their"} name to <b>{a.name}</b></> : <>{by} renamed someone to <b>{a.name}</b></>;
      case "group.title":
        return <>{by} renamed the group to <b>{a.title}</b></>;
      case "group.currency":
        return <>{by} set the currency to <b>{a.currency}</b></>;
      case "member.join":
        return a.founder ? <>{by} started the group</> : <>{by} joined</>;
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
