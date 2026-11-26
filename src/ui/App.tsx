import { MotionConfig } from "motion/react";
import { useRef } from "react";
import { useLocale } from "../i18n";
import { useRoute, type Route } from "../router";
import { ExpenseTray } from "./ExpenseForm";
import { GroupScreen } from "./GroupScreen";
import { Home } from "./Home";
import { Arrive, Join } from "./Join";
import { PayTray } from "./PayScreen";
import { PeopleScreen } from "./People";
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
    case "pay":
      return <GroupScreen key={route.id} id={route.id} tab={route.paymentId ? "expenses" : "balances"} />;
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
  return (
    // Under "reduce motion" things fade instead of moving.
    <MotionConfig reducedMotion="user">
      <Page route={route} />
      <Trays>
        {route.name === "expense" && <ExpenseTray key={key} id={route.id} expenseId={route.expenseId} />}
        {route.name === "pay" && <PayTray key={key} id={route.id} from={route.from} to={route.to} amount={route.amount} paymentId={route.paymentId} />}
      </Trays>
      <Toaster />
    </MotionConfig>
  );
}
