import { createStore, useStore } from "./store";

/**
 * A window wide enough for two things side by side: the list of groups, and the group. Below that the
 * app is one column, as on a phone. (Why two panes, and the rest of what a desktop gets: docs/desktop.md.)
 */
const query = matchMedia("(min-width: 900px)");
const state = createStore({ wide: query.matches });
query.addEventListener("change", () => state.set({ wide: query.matches }));

export const useWide = () => useStore(state, (s) => s.wide);
export const isWide = () => query.matches;

/** A window wide enough that a tray is a dialog near the top, not a sheet at the bottom. Nothing to drag there. */
export const isDialog = () => matchMedia("(min-width: 700px)").matches;

/** A mouse or a trackpad, and so most likely a real keyboard too. */
export const finePointer = () => matchMedia("(hover: hover) and (pointer: fine)").matches;
