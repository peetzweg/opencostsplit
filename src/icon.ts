import { DEFAULT_ICON, ICON_KEY, iconFiles, isIcon, type IconId } from "../icons.config";
import { createStore, useStore } from "./platform/store";

/**
 * Which of the four cakes this device shows: the tab, the app's own pictures of itself, and what "Add
 * to Home Screen" or an install will take. It's this device's alone, in localStorage: nothing is synced
 * and no group hears of it. index.html sets the <link>s from the same key before the page is drawn;
 * this keeps them right when it changes, in this tab and in any other one.
 */

/**
 * What's kept, or the default: nothing kept, storage that can't be read, or an icon that's gone since.
 * (Blocked site data makes even reaching for `localStorage` throw, so that's inside the `try` too.)
 */
export function stored(storage?: Pick<Storage, "getItem">): IconId {
  try {
    const id = (storage ?? globalThis.localStorage)?.getItem(ICON_KEY);
    return isIcon(id) ? id : DEFAULT_ICON;
  } catch {
    return DEFAULT_ICON;
  }
}

const state = createStore({ id: stored() });

export const icon = () => state.get().id;
export const useIcon = () => useStore(state, (s) => s.id);
/** Called when this device picks another icon. */
export const onIcon = (fn: () => void) => state.subscribe(fn);
/** The squircle-clipped picture of an icon, for inside the app. */
export const iconImage = (id: IconId) => iconFiles(id).app;
/** The full-bleed square, for something that applies its own mask (the install guide). */
export const iconSquare = (id: IconId) => iconFiles(id).touch;

/**
 * Points the page's manifest, favicon and touch icon at an icon. At start (`atStart`), a manifest the
 * head script made for "Add to Home Screen" stays: a copy of this icon's with the handoff in its
 * start_url (platform/handoff.ts), and Safari reads it only while the page loads.
 */
export function applyIcon(id: IconId, doc: Document = document, atStart = false) {
  const files = iconFiles(id);
  const set = (selector: string, href: string) => {
    const link = doc.querySelector<HTMLLinkElement>(selector);
    if (link && link.getAttribute("href") !== href) link.setAttribute("href", href);
  };
  if (!(atStart && doc.querySelector<HTMLLinkElement>('link[rel="manifest"]')?.getAttribute("href")?.startsWith("blob:"))) set('link[rel="manifest"]', files.manifest);
  set('link[rel="icon"]', files.favicon);
  set('link[rel="apple-touch-icon"]', files.touch);
}

export function setIcon(id: IconId) {
  try {
    globalThis.localStorage?.setItem(ICON_KEY, id);
  } catch {
    // Private mode with no storage: it still changes for as long as the page is open.
  }
  state.set({ id });
  if (typeof document !== "undefined") applyIcon(id);
  warm(id);
}

/**
 * The chosen icon's files are kept by the service worker the first time they're fetched (vite.config.ts,
 * runtimeCaching), not up front with the app: only the one this device shows. Ask for the ones the page
 * won't ask for itself, once it's quiet, so they're there with no network.
 */
function warm(id: IconId) {
  if (typeof document === "undefined") return;
  const files = iconFiles(id);
  for (const url of [files.app, files.touch]) void fetch(url).catch(() => {});
}

if (typeof window !== "undefined") {
  applyIcon(icon(), document, true);
  addEventListener("load", () => setTimeout(() => warm(icon()), 2000), { once: true });
  // Changed in another tab of the app.
  addEventListener("storage", (e) => {
    if (e.key !== ICON_KEY && e.key !== null) return;
    const id = stored();
    if (id === icon()) return;
    state.set({ id });
    applyIcon(id);
  });
}
