import { useSyncExternalStore } from "react";
import { inviteFromLocation, transferFromLocation } from "@peetzweg/spaces-kit/client";

export type Tab = "expenses" | "balances" | "activity";

export type Route =
  | { name: "home" }
  | { name: "settings" }
  | { name: "group"; id: string; tab: Tab }
  | { name: "expense"; id: string; expenseId?: string }
  | { name: "pay"; id: string; from?: string; to?: string; amount?: number; paymentId?: string }
  | { name: "people"; id: string }
  | { name: "join"; spaceId: string; token: string }
  | { name: "transfer"; passes: { spaceId: string; token: string }[] };

/** The address as a screen. Invite and transfer links are the kit's; the rest is `/g/<group>/…`. */
export function currentRoute(): Route {
  const invite = inviteFromLocation();
  if (invite) return { name: "join", spaceId: invite.spaceId, token: invite.token };
  const passes = transferFromLocation();
  if (passes) return { name: "transfer", passes };
  const [, first, id, section, sub] = location.pathname.split("/");
  if (first === "settings") return { name: "settings" };
  if (first !== "g" || !id) return { name: "home" };
  const query = new URLSearchParams(location.search);
  if (section === "add") return { name: "expense", id };
  if (section === "e" && sub) return { name: "expense", id, expenseId: sub };
  if (section === "people") return { name: "people", id };
  if (section === "pay") return { name: "pay", id, from: query.get("from") ?? undefined, to: query.get("to") ?? undefined, amount: Number(query.get("amount")) || undefined, paymentId: query.get("edit") ?? undefined };
  return { name: "group", id, tab: section === "balances" || section === "activity" ? section : "expenses" };
}

const listeners = new Set<() => void>();
let snapshot = location.href;
function changed() {
  snapshot = location.href;
  for (const fn of listeners) fn();
}
addEventListener("popstate", changed);

/** How many screens deep we are inside the app, so Back knows whether there's something to go back to. */
const depth = () => (history.state as { depth?: number } | null)?.depth ?? 0;

/** Go to a screen. `replace` swaps the current one (tabs, and leaving a form that's done). */
export function go(to: string, { replace = false } = {}) {
  if (replace) history.replaceState({ depth: depth() }, "", to);
  else history.pushState({ depth: depth() + 1 }, "", to);
  changed();
}

/** Back to the screen before, or to `fallback` when the app was opened right here (a link, a reload). */
export function back(fallback: string) {
  if (depth() > 0) history.back();
  else go(fallback, { replace: true });
}

export function useRoute(): Route {
  useSyncExternalStore(
    (fn) => (listeners.add(fn), () => void listeners.delete(fn)),
    () => snapshot,
  );
  return currentRoute();
}
