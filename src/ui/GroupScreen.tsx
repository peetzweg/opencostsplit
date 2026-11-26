import { forgetSpace } from "@peetzweg/spaces-kit/client";
import { activityFeed, effectOn, settle, totals, type Expense, type FeedEntry, type Payment } from "../core/index.ts";
import { go, type Tab } from "../router";
import { Amount, Avatar, ClockIcon, PeopleIcon, PlusIcon, Screen, StatusChip } from "./bits";
import { dayLabel, displayName, statusNote, timeAgo, useGroup, type Group } from "./group";

export function GroupScreen({ id, tab }: { id: string; tab: Tab }) {
  const group = useGroup(id);
  const { space, status, canEdit } = group;
  if (status === "loading") return <Screen title="" backTo="/"><p className="muted center pad">Loading…</p></Screen>;
  if (!space)
    return (
      <Screen title="Not here" backTo="/">
        <section className="empty">
          <h2>This group isn't on this device</h2>
          <p className="muted">Groups live on the device they were made or joined on. Open your invite link again, or use "Use on another device" on the phone that has it.</p>
          <button className="secondary" onClick={() => go("/", { replace: true })}>
            Go to my groups
          </button>
        </section>
      </Screen>
    );

  const present = group.people.length;
  return (
    <Screen
      title={space.title || "Untitled group"}
      subtitle={<StatusChip group={group} />}
      backTo="/"
      action={
        <button className="round with-count" aria-label="People and sharing" onClick={() => go(`/g/${id}/people`)}>
          <PeopleIcon />
          <span>{present}</span>
        </button>
      }
      footer={
        canEdit ? (
          <button className="primary big" onClick={() => go(`/g/${id}/add`)}>
            <PlusIcon /> Add expense
          </button>
        ) : undefined
      }
    >
      {space.denied && (
        <p className="banner bad">
          {space.denied === "deleted" ? "This group was deleted by its owner." : "You no longer have access to this group."} What's below is this device's copy.{" "}
          <button className="link" onClick={() => void forgetSpace(id).then(() => go("/", { replace: true }))}>
            Remove it from this device
          </button>
        </p>
      )}
      <Rejected group={group} />
      <Summary group={group} />
      <nav className="tabs" role="tablist">
        {(["expenses", "balances", "activity"] as const).map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? "tab on" : "tab"} onClick={() => go(`/g/${id}${t === "expenses" ? "" : `/${t}`}`, { replace: true })}>
            {t === "expenses" ? "Expenses" : t === "balances" ? "Balances" : "Activity"}
          </button>
        ))}
      </nav>
      {tab === "expenses" && <Expenses group={group} id={id} />}
      {tab === "balances" && <Balances group={group} id={id} />}
      {tab === "activity" && <ActivityList group={group} />}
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
    <ul className="rejected">
      {rejected.map((r) => (
        <li key={r.id} className="banner bad">
          <div>
            <b>{what(r)} didn't go through.</b> {r.reason.replace(/^./, (c) => c.toUpperCase())}.
          </div>
          <button className="link" onClick={() => void client.dismissRejected(r.id)}>
            Dismiss
          </button>
        </li>
      ))}
    </ul>
  );
}

function Summary({ group }: { group: Group }) {
  const { net, me, money, state, watching } = group;
  const mine = (me && net.get(me)) || 0;
  const { spent } = totals(state);
  return (
    <section className="summary">
      {!watching && (
        <div>
          <div className="muted small">{mine > 0 ? "You're owed" : mine < 0 ? "You owe" : "You're"}</div>
          <div className="summary-big" data-testid="my-balance">
            {mine === 0 ? "settled up" : <Amount value={mine} text={money(Math.abs(mine))} />}
          </div>
        </div>
      )}
      <div className={watching ? "" : "right"}>
        <div className="muted small">Group spent</div>
        <div className="summary-big" data-testid="spent">
          {money(spent)}
        </div>
      </div>
    </section>
  );
}

function Expenses({ group, id }: { group: Group; id: string }) {
  const { state, me, money, name, canEdit, people } = group;
  const shared = Boolean(group.space?.shared);
  type Row = { date: string; at: number } & ({ expense: Expense } | { payment: Payment });
  const rows: Row[] = [...state.expenses.map((expense) => ({ date: expense.date, at: expense.createdAt, expense })), ...state.payments.map((payment) => ({ date: payment.date, at: payment.createdAt, payment }))].sort(
    (a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.at - a.at),
  );
  if (!rows.length)
    return (
      <section className="empty">
        <h2>No expenses yet</h2>
        {people.length < 2 && canEdit ? (
          <>
            <p className="muted">Start with who's in: invite them with a link, or just add their names and invite them later.</p>
            <button className="secondary" onClick={() => go(`/g/${id}/people`)}>
              Add people
            </button>
          </>
        ) : (
          <p className="muted">{canEdit ? "Add the first thing someone paid for." : "Nothing has been added yet."}</p>
        )}
      </section>
    );
  const days = [...new Set(rows.map((r) => r.date))];
  return (
    <>
      {days.map((day) => (
        <section key={day}>
          <h3 className="day">{dayLabel(day)}</h3>
          <ul className="list expenses">
            {rows
              .filter((r) => r.date === day)
              .map((r) => {
                if ("payment" in r) {
                  const p = r.payment;
                  return (
                    <li key={p.id}>
                      <button className="row-link" onClick={() => canEdit && go(`/g/${id}/pay?edit=${p.id}`)}>
                        <span className="pay-mark">→</span>
                        <div className="grow">
                          <div className="row-title">
                            {name(p.from)} paid {name(p.to, { you: "you" })}
                          </div>
                          <div className="muted small">Payment {p.pending && shared && <Waiting />}</div>
                        </div>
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
                        <div className="muted small">
                          {name(e.payer)} paid {money(e.amount)} {e.pending && shared && <Waiting />}
                        </div>
                      </div>
                      <div className="right">
                        {effect === 0 ? (
                          <span className="muted small">{me && (e.payer === me || me in e.owed) ? "your own" : "not involved"}</span>
                        ) : (
                          <>
                            <div className="muted small">{effect > 0 ? "you lent" : "you owe"}</div>
                            <Amount value={effect} text={money(Math.abs(effect))} />
                          </>
                        )}
                      </div>
                    </button>
                  </li>
                );
              })}
          </ul>
        </section>
      ))}
    </>
  );
}

const Waiting = () => (
  <span className="waiting" title="Waiting to sync">
    <ClockIcon /> waiting to sync
  </span>
);

function Balances({ group, id }: { group: Group; id: string }) {
  const { people, net, money, me, name, member, canEdit } = group;
  const transfers = settle(net);
  return (
    <>
      <ul className="list balances">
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
                {statusNote(m) && <div className="muted small">{statusNote(m)}</div>}
              </div>
              <div className="right">
                {amount === 0 ? (
                  <span className="muted small">settled up</span>
                ) : (
                  <>
                    <div className="muted small">{amount > 0 ? "gets back" : "owes"}</div>
                    <Amount value={amount} text={money(Math.abs(amount))} />
                  </>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      <h3 className="day">Settle up</h3>
      {transfers.length === 0 ? (
        <p className="muted pad-x">Everyone is settled up. Nothing to pay.</p>
      ) : (
        <>
          <p className="muted small pad-x">
            The fewest payments that bring everyone to zero: {transfers.length} {transfers.length === 1 ? "payment" : "payments"}.
          </p>
          <ul className="list transfers">
            {transfers.map((t) => (
              <li key={`${t.from}-${t.to}`} className="row-static">
                <div className="grow">
                  <div className="row-title">
                    {name(t.from)} {t.from === me ? "pay" : "pays"} {name(t.to, { you: "you" })}
                  </div>
                  <div className="amount">{money(t.amount)}</div>
                  {statusNote(member(t.from)) && <div className="muted small">{displayName(member(t.from))}: {statusNote(member(t.from))}</div>}
                </div>
                {canEdit && (
                  <button className="secondary small-button" onClick={() => go(`/g/${id}/pay?from=${t.from}&to=${t.to}&amount=${t.amount}`)}>
                    Mark as paid
                  </button>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
      {canEdit && people.length > 1 && (
        <p className="center">
          <button className="link" onClick={() => go(`/g/${id}/pay`)}>
            Record another payment
          </button>
        </p>
      )}
    </>
  );
}

function ActivityList({ group }: { group: Group }) {
  const { state, members, name, money, me } = group;
  const feed = activityFeed(state, members);
  if (!feed.length) return <p className="muted pad-x">Nothing has happened yet.</p>;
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
            <div>{line(a)}</div>
            <div className="muted small">
              {timeAgo(a.at)} {a.pending && group.space?.shared && <Waiting />}
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}
