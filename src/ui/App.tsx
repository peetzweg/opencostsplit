import { MotionConfig } from "motion/react";
import { useRef } from "react";
import { useSpaces } from "@peetzweg/spaces-kit/react";
import { useLocale } from "../i18n";
import { lastShownGroup, tabBehind, useRoute, type Route } from "../router";
import { useWide } from "../wide";
import { ExpenseTray } from "./ExpenseForm";
import { GroupScreen } from "./GroupScreen";
import { Home } from "./Home";
import { Arrive, Join } from "./Join";
import { PayTray } from "./PayScreen";
import { PeopleScreen } from "./People";
import { SettleTray } from "./Settle";
import { Trays } from "./tray";
import { Toaster } from "./toast";

/** One screen at a time, picked by the address. */
function Page({ route }: { route: Route }) {
  switch (route.name) {
    case "join":
      return <Join key={route.token} spaceId={route.spaceId} token={route.token} />;
    case "transfer":
      return <Arrive passes={route.passes} />;
    // Adding an expense and recording a payment are trays over the group they belong to; settings, a tray over the list.
    case "group":
      return <GroupScreen key={route.id} id={route.id} tab={route.tab} />;
    case "expense":
      return <GroupScreen key={route.id} id={route.id} tab="expenses" />;
    // (Behind the tray, the group stays on the tab it was on.)
    case "pay":
    case "settle":
      return <GroupScreen key={route.id} id={route.id} tab={route.name === "pay" && route.paymentId ? "expenses" : tabBehind(route.id)} />;
    case "people":
      return <PeopleScreen key={route.id} id={route.id} />;
    default:
      return <Home settings={route.name === "settings"} />;
  }
}

export function App() {
  const route = useRoute();
  // Everything below says what it says in the language and formats of the moment.
  useLocale();
  // Each opening of a sheet is a new one: reopened while the last is still sliding away, it starts empty.
  const opening = useRef({ route, count: 0 });
  if (opening.current.route !== route) opening.current = { route, count: opening.current.count + 1 };
  const key = `${route.name}-${opening.current.count}`;
  // A wide window has room for two things: the list of groups stays on the left, and the group it leads
  // to is beside it. With no group yet, or on the way in through a link, there's one thing to show.
  const wide = useWide();
  const { spaces } = useSpaces();
  const paned = wide && route.name !== "join" && route.name !== "transfer" && Boolean(spaces?.length);
  // The list's own address names no group: the pane keeps the one that was there, or shows the first.
  const shown = "id" in route ? route.id : (spaces?.find((s) => s.id === lastShownGroup()) ?? spaces?.[0])?.id;
  return (
    // Under "reduce motion" things fade instead of moving.
    <MotionConfig reducedMotion="user">
      {paned ? (
        <div className="panes">
          <aside className="pane-list">
            <Home settings={route.name === "settings"} current={shown} />
          </aside>
          <div className="pane-main">{"id" in route ? <Page route={route} /> : shown ? <GroupScreen key={shown} id={shown} tab="expenses" /> : null}</div>
        </div>
      ) : (
        <Page route={route} />
      )}
      <Trays>
        {route.name === "expense" && <ExpenseTray key={key} id={route.id} expenseId={route.expenseId} />}
        {route.name === "settle" && <SettleTray key={key} id={route.id} from={route.from} to={route.to} mine={route.mine} />}
        {route.name === "pay" && <PayTray key={key} id={route.id} from={route.from} to={route.to} amount={route.amount} paymentId={route.paymentId} />}
      </Trays>
      <Toaster />
    </MotionConfig>
  );
}
