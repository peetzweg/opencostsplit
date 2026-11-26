import { useRoute } from "../router";
import { ExpenseScreen } from "./ExpenseForm";
import { GroupScreen } from "./GroupScreen";
import { Home } from "./Home";
import { Arrive, Join } from "./Join";
import { PayScreen } from "./PayScreen";
import { PeopleScreen } from "./People";
import { Settings } from "./Settings";

/** One screen at a time, picked by the address. */
export function App() {
  const route = useRoute();
  switch (route.name) {
    case "join":
      return <Join key={route.token} spaceId={route.spaceId} token={route.token} />;
    case "transfer":
      return <Arrive passes={route.passes} />;
    case "settings":
      return <Settings />;
    case "group":
      return <GroupScreen key={route.id} id={route.id} tab={route.tab} />;
    case "expense":
      return <ExpenseScreen key={route.id} id={route.id} expenseId={route.expenseId} />;
    case "pay":
      return <PayScreen key={route.id} id={route.id} from={route.from} to={route.to} amount={route.amount} paymentId={route.paymentId} />;
    case "people":
      return <PeopleScreen key={route.id} id={route.id} />;
    default:
      return <Home />;
  }
}
