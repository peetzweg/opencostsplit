import { memo, useMemo } from "react";
import { activityFeed, type FeedEntry } from "../../core/index.ts";
import { list, rich, t, useLocale } from "../../i18n";
import { timeAgo, type Group } from "./group";
import { Waiting } from "./Expenses";
import { useWindow } from "../windowed";

export function ActivityList({ group }: { group: Group }) {
  const { state, members, me, currency } = group;
  const locale = useLocale();
  const feed = useMemo(() => activityFeed(state, members), [state.activity, members]);
  // How a line names people and amounts: the same until the people, you, the currency or the language change.
  // (The group's own helpers are made afresh with every change to the group, a status change included.)
  const say = useMemo(() => ({ name: group.name, who: group.who, pair: group.pair, money: group.money }), [members, me, currency, locale]);
  // Only the lines on screen, and about a screen above and below, are in the page (ui/windowed.ts).
  const items = useMemo(() => feed.map((a) => ({ key: a.id })), [feed]);
  const { ref, start, end } = useWindow<HTMLUListElement>(items, { name: "activity", locale });
  if (!feed.length) return <p className="footnote">{t("activity.empty")}</p>;
  const shared = Boolean(group.space?.shared);
  // "5 minutes ago" is worked out when the list is drawn, as it always was; a row is drawn again for it at most once a minute.
  const minute = Math.floor(Date.now() / 60_000);
  return (
    <ul className="list activity" ref={ref}>
      {feed.slice(start, end).map((a, k) => (
        <ActivityRow key={a.id} entry={a} say={say} shared={shared} minute={minute} at={start + k + 1} of={feed.length} />
      ))}
    </ul>
  );
}

type Say = Pick<Group, "name" | "who" | "pair" | "money">;

/** One line of the activity list, drawn again only when it, the way names are said, or the minute change. */
const ActivityRow = memo(function ActivityRow({ entry: a, say, shared, at, of }: { entry: FeedEntry; say: Say; shared: boolean; minute: number; at: number; of: number }) {
  return (
    <li className="row-static" data-w={a.id} aria-posinset={at} aria-setsize={of}>
      <div className="grow">
        <div className="activity-line">{line(a, say)}</div>
        <div className="row-sub">
          {timeAgo(a.at)} {a.pending && shared && <Waiting />}
        </div>
      </div>
    </li>
  );
});

/** What happened, as one sentence about the people in it. */
function line(a: FeedEntry, { name, who, pair, money }: Say) {
  // Who made the link someone came in with, when the log says.
  const link = (inviter: string | undefined) => ({ link: inviter === undefined ? "none" : who(inviter), inviter: name(inviter) });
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
    case "group.split":
      return rich("activity.group.split", { ...by, n: a.out.length, names: list(a.out.map(name)) });
    case "member.join": {
      if (a.founder) return rich("activity.started", by);
      const key = a.was === "placeholder" ? "activity.member.ownSpot" : a.was ? "activity.member.back" : "activity.joined";
      return rich(key, { ...by, ...link(a.inviter) });
    }
    case "member.claim":
      return rich("activity.member.newDevice", { ...by, ...link(a.inviter) });
  }
}
