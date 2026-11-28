import { useMemo, useSyncExternalStore } from "react";
import { pictureOf, type Learned, type Picture } from "./objects";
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

/**
 * `pictureOf` for a group's expenses, each worked out once: the matcher costs about 27 µs an expense,
 * and a list of thousands asks again on every render. Asked afresh when anything it learns from changes.
 */
export const usePictureOf = (expenses: Parameters<typeof groupPicks>[0]) => {
  const learned = useLearned(expenses);
  return useMemo(() => {
    const known = new WeakMap<object, Picture>();
    return (expense: Parameters<typeof pictureOf>[0]) => {
      let picture = known.get(expense);
      if (!picture) known.set(expense, (picture = pictureOf(expense, learned)));
      return picture;
    };
  }, [learned]);
};

/**
 * The rules a transfer link brought along (`rulesToLink`), read before the page's address is tidied
 * away. They're added when the groups are: on this device, by the person who made the link.
 */
const arriving: Rule[] = typeof location !== "undefined" && location.pathname.startsWith("/transfer") ? rulesFromLink(location.hash) : [];
export const acceptArrivingRules = () => arriving.length && taught.add(arriving.splice(0));
