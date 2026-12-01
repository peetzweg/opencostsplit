import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useSpaces } from "@peetzweg/spaces-kit/react";
import { useLocale } from "../i18n";
import { lastShownGroup, paneKey, tabBehind, useRoute, type Route } from "../platform/router";
import { useWide } from "../platform/wide";
import { GroupScreen } from "./group/GroupScreen";
import { Home } from "./Home";
import { Arrive, Join } from "./Join";
import { Later, later } from "./later";
import { Screen } from "./Screen";
import { Tray, Trays } from "./trays";
import { closeWelcome, Moved, MovedTray, MoveTray, moveTitle, welcome, WelcomeTray, welcomeTitle } from "./Move";
import { moving, onOldOrigin } from "../platform/move";
import { useStore } from "../platform/store";
import { Toaster } from "./toast";

// After the first paint (ui/later.tsx): what isn't on the first screen.
const ExpenseTray = later(() => import("./ExpenseTray").then((m) => m.ExpenseTray));
const PayTray = later(() => import("./PayTray").then((m) => m.PayTray));
const SettleTray = later(() => import("./Settle").then((m) => m.SettleTray));
const PeopleScreen = later(() => import("./people/PeopleScreen").then((m) => m.PeopleScreen));

/** One screen at a time, picked by the address. */
function Page({ route }: { route: Route }) {
  switch (route.name) {
    case "join":
      return <Join key={route.token} spaceId={route.spaceId} token={route.token} />;
    case "transfer":
      return <Arrive passes={route.passes} />;
    case "moved":
      return <Moved />;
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
      // (Still on its way: the screen waits, as one reading its data does, and the change of screen waits for it.)
      return (
        <Later key={route.id} fallback={<Screen backTo={`/g/${route.id}`} loading />}>
          <PeopleScreen id={route.id} />
        </Later>
      );
    default:
      return <Home settings={route.name === "settings"} />;
  }
}

/**
 * The pane beside the list. When it changes to another group, the one that was there stays for a moment,
 * fading, over the one that arrives (styles/arriving.css, `.pane-slot`): no hard cut. Only ever one on its way
 * out: clicked through in a hurry, the one before last is simply dropped, so nothing queues up and two
 * groups are never left standing on top of each other. It's the real screen that fades, not a picture
 * of it, and it can't be reached while it goes (`inert`).
 */
function Pane({ slot, children }: { slot: string; children: ReactNode }) {
  type Slot = { slot: string; children: ReactNode };
  const [state, setState] = useState<{ slot: string; leaving?: Slot }>({ slot });
  // What was on screen as of the last render: what leaves when the slot changes.
  const last = useRef<Slot>({ slot, children });
  if (state.slot !== slot) setState({ slot, leaving: last.current.slot === slot ? undefined : last.current });
  useLayoutEffect(() => {
    last.current = { slot, children };
  });
  const leaving = state.leaving?.slot === slot ? undefined : state.leaving;
  useEffect(() => {
    if (!leaving) return;
    // A little longer than its fade (110 ms). A timer, not the transition's end: that never comes in a hidden window.
    const timer = setTimeout(() => setState((s) => (s.leaving === leaving ? { slot: s.slot } : s)), 150);
    return () => clearTimeout(timer);
  }, [leaving]);
  return (
    <div className="pane-main">
      {/* In this order, so the one that's already there is never moved in the page (that would put its scroll back to the top). */}
      <div className="pane-slot" key={slot}>
        {children}
      </div>
      {leaving && (
        <div className="pane-slot" key={leaving.slot} data-leaving="" inert aria-hidden="true">
          {leaving.children}
        </div>
      )}
    </div>
  );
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
  const paned = wide && route.name !== "join" && route.name !== "transfer" && route.name !== "moved" && Boolean(spaces?.length);
  // The app moved to its own domain: on the old one, the move (or where it went); on the new one, after a move from a Home Screen, how to add it again.
  const move = useStore(moving, (s) => s);
  const welcoming = useStore(welcome, (s) => s.open) && route.name !== "moved";
  // The list's own address names no group: the pane keeps the one that was there, or shows the first.
  const shown = "id" in route ? route.id : (spaces?.find((s) => s.id === lastShownGroup()) ?? spaces?.[0])?.id;
  return (
    <>
      {paned ? (
        <div className="panes">
          <aside className="pane-list">
            <Home settings={route.name === "settings"} current={shown} />
          </aside>
          <Pane slot={"id" in route ? paneKey(route) : `group:${shown}`}>{"id" in route ? <Page route={route} /> : shown ? <GroupScreen key={shown} id={shown} tab="expenses" /> : null}</Pane>
        </div>
      ) : (
        <Page route={route} />
      )}
      <Trays>
        {route.name === "expense" && (
          <Later key={key}>
            <ExpenseTray id={route.id} expenseId={route.expenseId} />
          </Later>
        )}
        {route.name === "settle" && (
          <Later key={key}>
            <SettleTray id={route.id} from={route.from} to={route.to} mine={route.mine} />
          </Later>
        )}
        {route.name === "pay" && (
          <Later key={key}>
            <PayTray id={route.id} from={route.from} to={route.to} amount={route.amount} paymentId={route.paymentId} />
          </Later>
        )}
        {onOldOrigin && move.offer && (
          <Tray key="move" title={moveTitle()} onClose={() => moving.set({ offer: false })}>
            {move.moved ? <MovedTray /> : <MoveTray onClose={() => moving.set({ offer: false })} />}
          </Tray>
        )}
        {welcoming && (
          <Tray key="welcome" title={welcomeTitle()} onClose={closeWelcome}>
            <WelcomeTray />
          </Tray>
        )}
      </Trays>
      <Toaster />
    </>
  );
}
