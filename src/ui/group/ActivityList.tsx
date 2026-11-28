import { activityFeed, type FeedEntry } from "../../core/index.ts";
import { rich, t } from "../../i18n";
import { timeAgo, type Group } from "./group";
import { Waiting } from "./Expenses";

export function ActivityList({ group }: { group: Group }) {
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
