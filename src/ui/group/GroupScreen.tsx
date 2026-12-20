import { memo, useEffect, useState } from "react";
import { clearPushNotifications, forgetSpace } from "spaces-kit/client";
import { settle } from "../../core/index.ts";
import { t } from "../../i18n";
import { isArriving } from "../../platform/handover";
import { entranceOf, go, markVisited, type Tab } from "../../platform/router";
import { Segments } from "../controls";
import { Screen, useSettled } from "../Screen";
import { Status } from "../Status";
import { Thing } from "../Thing";
import { useGroup } from "./group";
import { PeopleIcon, PlusIcon } from "../icons";
import { NewerNeeded } from "../Newer";
import { Rejected } from "./Rejected";
import { Unused } from "./Unused";
import { Hero } from "./Hero";
import { Expenses } from "./Expenses";
import { Balances } from "./Balances";
import { ActivityList } from "./ActivityList";

const tabs = () =>
  [
    ["expenses", t("tabs.expenses")],
    ["balances", t("tabs.balances")],
    ["activity", t("tabs.activity")],
  ] as const;

/** Arriving, a group's parts come in this order: its name, the figure, the tabs, then the list from here on. */
const PANEL_STEP = 3;

/**
 * A group. Drawn again when the group changes, or the tab: not when a tray over it comes and goes (the
 * address changes, the group doesn't).
 */
export const GroupScreen = memo(function GroupScreen({ id, tab }: { id: string; tab: Tab }) {
  const group = useGroup(id);
  const { space, status, canEdit, state } = group;
  const settled = useSettled();
  // How it arrives is settled the moment it's put up, by what brought it here (the router's `Entrance`).
  // Once it has arrived, or shows another tab, that's over: a tab opened later doesn't arrive again.
  const [arrival] = useState(() => ({ kind: entranceOf(id), tab, fresh: isArriving() }));
  const [arrived, setArrived] = useState(false);
  const loaded = status !== "loading";
  useEffect(() => markVisited(id), [id]);
  // What its notifications said is on the screen now: they go, and the app badge with them. Again each time
  // the app comes back to this group from the background.
  useEffect(() => {
    const clear = () => document.visibilityState === "visible" && void clearPushNotifications(id);
    clear();
    document.addEventListener("visibilitychange", clear);
    return () => document.removeEventListener("visibilitychange", clear);
  }, [id]);
  // …and when something new arrives while it's being looked at: its notification has nothing to tell.
  const seen = state.activity.length;
  useEffect(() => {
    if (document.visibilityState === "visible") void clearPushNotifications(id);
  }, [id, seen]);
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
  // The screen's one black button is what this tab is for: adding under Expenses, settling under Balances
  // while there's something to settle, and nothing under Activity. Changing tab, one leaves and the other comes (Screen.tsx).
  const dock =
    tab === "expenses"
      ? {
          key: "add",
          button: (
            <button className="button primary big" onClick={() => go(`/g/${id}/add`)}>
              <PlusIcon size={20} /> {t("group.add")}
            </button>
          ),
        }
      : tab === "balances" && settle(group.net).length > 0
        ? {
            key: "settle",
            button: (
              <button className="button primary big" data-testid="settle-up" onClick={() => go(`/g/${id}/settle`)}>
                {t("settle.up")}
              </button>
            ),
          }
        : undefined;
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
      dockKey={dock?.key}
      dock={canEdit ? (dock?.button ?? null) : undefined}
    >
      {space.denied && (
        <div className="notice">
          <p>{t(space.denied === "unused" ? "group.unused.deleted" : space.denied === "deleted" ? "group.deleted" : space.denied === "replaced" ? "group.signedOut" : "group.noAccess")}</p>
          <button className="text-button" onClick={() => void forgetSpace(id).then(() => go("/", { replace: true }))}>
            {t("group.forget")}
          </button>
        </div>
      )}
      <Unused group={group} id={id} />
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
});
