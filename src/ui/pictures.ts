import { useMemo, useSyncExternalStore } from "react";
import { pictureOf, type Learned } from "./objects";
import { createTaught, groupPicks, indexedDbBackend, rulesFromLink, type Backend, type Rule } from "./taught";

/** Nowhere to keep them (a test, a browser without IndexedDB): until the page is closed. */
const memory = (): Backend => {
  let kept: Awaited<ReturnType<Backend["read"]>>;
  return { read: async () => kept, write: async (s) => void (kept = s) };
};

/** This device's taught pictures, read once at start. */
export const taught = createTaught(typeof indexedDB === "undefined" ? memory() : indexedDbBackend());

export const useTaught = () => useSyncExternalStore(taught.subscribe, taught.get);

/** The pictures of a group's expenses: your rules, then the group's own picks, then the tables. */
export function useLearned(expenses: Parameters<typeof groupPicks>[0]): Learned {
  const saved = useTaught();
  const group = useMemo(() => groupPicks(expenses), [expenses]);
  return useMemo(() => ({ taught: taught.conceptFor, group }), [saved, group]);
}

export const usePictureOf = (expenses: Parameters<typeof groupPicks>[0]) => {
  const learned = useLearned(expenses);
  return (expense: Parameters<typeof pictureOf>[0]) => pictureOf(expense, learned);
};

/**
 * The rules a transfer link brought along (`rulesToLink`), read before the page's address is tidied
 * away. They're added when the groups are: on this device, by the person who made the link.
 */
const arriving: Rule[] = typeof location !== "undefined" && location.pathname.startsWith("/transfer") ? rulesFromLink(location.hash) : [];
export const acceptArrivingRules = () => arriving.length && taught.add(arriving.splice(0));
