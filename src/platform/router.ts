import { useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import { inviteFromLocation, transferFromLocation } from "@peetzweg/spaces-kit/client";
import { isWide } from "./wide";
import { readLocal, writeLocal } from "./local";
import { MOVED_PATH } from "./move-link";

export type Tab = "expenses" | "balances" | "activity";

export type Route =
  | { name: "home" }
  | { name: "settings" }
  | { name: "group"; id: string; tab: Tab }
  | { name: "expense"; id: string; expenseId?: string }
  | { name: "pay"; id: string; from?: string; to?: string; amount?: number; paymentId?: string }
  | { name: "settle"; id: string; from?: string; to?: string; mine?: boolean }
  | { name: "people"; id: string }
  | { name: "join"; spaceId: string; token: string }
  | { name: "transfer"; passes: { spaceId: string; token: string }[] }
  | { name: "moved" };

/** The address as a screen. Invite and transfer links are the kit's; the rest is `/g/<group>/…`. */
export function currentRoute(): Route {
  const invite = inviteFromLocation();
  if (invite) return { name: "join", spaceId: invite.spaceId, token: invite.token };
  const passes = transferFromLocation();
  if (passes) return { name: "transfer", passes };
  // The groups arriving from the address the app moved from (platform/move.ts).
  if (location.pathname.replace(/\/+$/, "") === MOVED_PATH) return { name: "moved" };
  const [, first, id, section, sub] = location.pathname.split("/");
  if (first === "settings") return { name: "settings" };
  if (first !== "g" || !id) return { name: "home" };
  const query = new URLSearchParams(location.search);
  if (section === "add") return { name: "expense", id };
  if (section === "e" && sub) return { name: "expense", id, expenseId: sub };
  if (section === "people") return { name: "people", id };
  if (section === "pay") return { name: "pay", id, from: query.get("from") ?? undefined, to: query.get("to") ?? undefined, amount: Number(query.get("amount")) || undefined, paymentId: query.get("edit") ?? undefined };
  if (section === "settle") return { name: "settle", id, from: query.get("from") ?? undefined, to: query.get("to") ?? undefined, mine: query.has("mine") };
  return { name: "group", id, tab: section === "balances" || section === "activity" ? section : "expenses" };
}

/**
 * Which screen a route sits on. Adding an expense and recording a payment are sheets over the group,
 * and the group's tabs are one screen: moving between those isn't a page change.
 */
const pageOf = (r: Route) => (r.name === "group" || r.name === "expense" || r.name === "pay" || r.name === "settle" ? `group:${r.id}` : r.name === "people" ? `people:${r.id}` : r.name === "settings" ? "home" : r.name);

/**
 * Between the list of groups and a group, the group's name isn't drawn twice: it travels from its row
 * to the top of the group's screen, and back. One element carries the transition name at a time: the
 * row's name is given it here, the screen's title has it while `data-fly` is set (styles/transitions.css).
 */
const NAME = "group-name";
const rowName = (id: string) => document.querySelector<HTMLElement>(`[data-group="${CSS.escape(id)}"] .fly-name`);

/**
 * In a wide window the list of groups stays where it is and the group beside it changes. The list's own
 * address (and Settings, a tray over it) has no group in it, so the pane keeps showing the last one.
 */
const LAST = "split.last";
let lastGroup: string | undefined = readLocal(LAST) ?? undefined;
/** The group that was last on screen: what the pane beside the list shows when the address names none. */
export const lastShownGroup = () => lastGroup;
/** What the pane beside the list shows for a route. */
const paneOf = (r: Route) => ("id" in r ? pageOf(r) : r.name === "home" || r.name === "settings" ? `group:${lastGroup}` : r.name);
/** The tab a group was last showing: what stays behind a tray that's opened over it. */
let lastTab: { id: string; tab: Tab } | undefined;
export const tabBehind = (id: string): Tab => (lastTab?.id === id ? lastTab.tab : "expenses");
function remember(r: Route) {
  if (r.name === "group") lastTab = { id: r.id, tab: r.tab };
  if (!("id" in r) || r.id === lastGroup) return;
  lastGroup = r.id;
  // (Where storage is blocked, remembered until the page is closed.)
  writeLocal(LAST, r.id);
}

/**
 * How a group's screen arrives when it's gone to from inside the app. Never when the app opens on it
 * (a launch, a reload, a restore, a return from the background): then it's simply there.
 * - `stagger`: its parts arrive one after the other. In a wide window, the first time the group is shown
 *   since the app was opened; on a phone, every time it's entered from the list.
 * - `quick`: beside the list, a group that was already shown: a short fade, nothing more.
 */
export type Entrance = "stagger" | "quick";
let entrance: { id: string; kind: Entrance; at: number } | undefined;
/** The groups that have been on screen since the app was opened. */
const visited = new Set<string>();
export const markVisited = (id: string) => void visited.add(id);
/** For a group's screen that is being put up now: how it arrives, if a change of screen just asked for it. */
export const entranceOf = (id: string): Entrance | undefined => (entrance?.id === id && performance.now() - entrance.at < 600 ? entrance.kind : undefined);
/** Which pane a route's screen is: what the wide window keeps for a moment while the next one comes in. */
export const paneKey = (r: Route) => pageOf(r);

/** How a change of screen moves: forward, back, a plain swap, only the pane beside the list, or (same screen) not at all. */
type Motion = "push" | "pop" | "fade" | "pane" | "none";

const listeners = new Set<() => void>();
let current = currentRoute();
remember(current);
/** How many screens deep we are inside the app, so Back knows whether there's something to go back to. */
const depth = () => (history.state as { depth?: number } | null)?.depth ?? 0;
let lastDepth = depth();
let lastMotion: Motion = "none";
/** Where each screen was scrolled to when it was left, so going back lands on the same spot. */
const scrolls = new Map<string, number>();
const scroller = () => document.querySelector<HTMLElement>("#root .scroll");

/** Which change of screen is the latest, and what it has marked to travel. */
let serial = 0;
let named: HTMLElement[] = [];

const canTransition = () => "startViewTransition" in document && !matchMedia("(prefers-reduced-motion: reduce)").matches;

/** A screen that is still reading its data marks itself `data-loading`; the new page is shown once it has it (or soon anyway). */
const settled = () =>
  new Promise<void>((resolve) => {
    const started = performance.now();
    // A timer, not a frame: frames don't run while a view transition holds the old picture.
    const look = () => (!document.querySelector(".screen[data-loading]") || performance.now() - started > 160 ? resolve() : setTimeout(look, 8));
    look();
  });

function commit() {
  current = currentRoute();
  remember(current);
  lastDepth = depth();
  for (const fn of listeners) fn();
}

/** The address has changed: show its screen, moving the way `wanted` says if the screen is a different one. */
function show(previous: Route, previousPath: string, wanted: Motion) {
  const el = scroller();
  if (el) scrolls.set(previousPath, el.scrollTop);
  // Side by side, nothing slides across the window: the pane changes, with a short fade, and the list stays.
  // (Wide but not side by side yet, on the way to the first group or in through a link: a plain fade.)
  const wide = isWide();
  const paned = wide && document.querySelector(".panes") !== null;
  const motion: Motion = paned ? (paneOf(previous) === paneOf(currentRoute()) ? "none" : "pane") : pageOf(previous) === pageOf(currentRoute()) ? "none" : wide ? "fade" : wanted;
  lastMotion = motion;
  const next = currentRoute();
  const to = "id" in next && pageOf(next) === `group:${next.id}` ? next.id : undefined;
  entrance =
    to && motion === "pane"
      ? { id: to, kind: visited.has(to) ? "quick" : "stagger", at: performance.now() }
      : to && motion === "push" && pageOf(previous) === "home"
        ? { id: to, kind: "stagger", at: performance.now() }
        : undefined;
  // Beside the list the change is the pane's own (App.tsx, styles/arriving.css): the group that leaves fades while
  // the next arrives under it. Not a view transition: that one freezes the whole window for a picture of
  // it, a second one cuts the first short with a jump, and the list's highlight should slide meanwhile.
  if (motion === "none" || motion === "pane" || !canTransition()) return commit();
  const root = document.documentElement;
  // A transition that's still running is cut short by this one. Its marks come off now: left to its own
  // clean-up, which runs a moment later, they'd take this one's marks with them, and the name that should
  // travel would be drawn twice. (Seen frame by frame: back, pressed while a screen was still sliding in.)
  const mine = ++serial;
  for (const el of named) el.style.viewTransitionName = "";
  named = [];
  delete root.dataset.fly;
  root.dataset.nav = motion;
  // Into a group with its parts arriving one after the other: the transition stays until the last has
  // arrived (styles/transitions.css). Safari draws one stale frame of anything still animating at the
  // moment a view transition hands over to the page.
  if (entrance?.kind === "stagger") root.dataset.stagger = "";
  else delete root.dataset.stagger;
  // A name only travels between two screens that take turns. Side by side, the row and the title are both there.
  const group = wide ? undefined : previous.name === "home" && next.name === "group" ? next.id : previous.name === "group" && pageOf(next) === "home" ? previous.id : undefined;
  const carry = (el: HTMLElement | null) => el && ((el.style.viewTransitionName = NAME), named.push(el));
  if (group) {
    root.dataset.fly = "";
    carry(rowName(group));
  }
  const transition = document.startViewTransition(async () => {
    flushSync(commit);
    await settled();
    if (group && mine === serial) carry(rowName(group));
  });
  // (Cut short by the next one, or by the window being hidden: nothing to do about it, and nothing lost.)
  void transition.ready.catch(() => {});
  void transition.finished.catch(() => {}).finally(() => {
    if (mine !== serial) return;
    for (const el of named) el.style.viewTransitionName = "";
    named = [];
    delete root.dataset.nav;
    delete root.dataset.fly;
    delete root.dataset.stagger;
  });
}

/** For a screen that has just appeared: where it was scrolled to, if we came back to it. */
export const restoredScroll = () => (lastMotion === "pop" ? (scrolls.get(location.pathname) ?? 0) : 0);

let currentPath = location.pathname;

addEventListener("popstate", (event) => {
  const back = depth() < lastDepth;
  const previousPath = currentPath;
  currentPath = location.pathname;
  // iOS's own swipe-back already animated the page; a second animation on top would look broken.
  const done = (event as PopStateEvent & { hasUAVisualTransition?: boolean }).hasUAVisualTransition;
  show(current, previousPath, done ? "none" : back ? "pop" : "push");
  // Still a way back, as far as the scroll position goes.
  if (done && back) lastMotion = "pop";
});

/** Go to a screen. `replace` swaps the current one (tabs, and leaving a form that's done). */
export function go(to: string, { replace = false } = {}) {
  const [previous, previousPath] = [current, currentPath];
  if (replace) history.replaceState({ depth: depth() }, "", to);
  else history.pushState({ depth: depth() + 1 }, "", to);
  currentPath = location.pathname;
  show(previous, previousPath, replace ? "fade" : "push");
}

/** Back to the screen before, or to `fallback` when the app was opened right here (a link, a reload). */
export function back(fallback: string) {
  if (depth() > 0) return history.back();
  const [previous, previousPath] = [current, currentPath];
  history.replaceState({ depth: 0 }, "", fallback);
  currentPath = location.pathname;
  show(previous, previousPath, "pop");
}

export function useRoute(): Route {
  return useSyncExternalStore(
    (fn) => (listeners.add(fn), () => void listeners.delete(fn)),
    () => current,
  );
}
