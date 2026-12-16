import { registerSW } from "virtual:pwa-register";
import { cover, reloadInto } from "./handover";
import { readLocal, writeLocal } from "./local";
import { createStore, useStore } from "./store";
import { createUpdatePolicy, type Moment } from "./updates";

/** The browser's install prompt (Chrome, Edge, Android); not in the DOM typings yet. */
interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

/** Where "Check for updates" stands. */
export type UpdateStatus = "idle" | "checking" | "current" | "ready" | "failed";

const standalone = () => matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

const HINT_KEY = "split.installHintDismissed";

const pwa = createStore({
  /** Running from the Home Screen rather than in a browser tab. */
  installed: standalone(),
  /** Chrome/Android offered an install prompt we can show on our own button. */
  canPrompt: false,
  hintDismissed: readLocal(HINT_KEY) === "1",
  update: "idle" as UpdateStatus,
});
export const usePwa = <S>(selector: (state: ReturnType<typeof pwa.get>) => S) => useStore(pwa, selector);

/**
 * iOS has no install prompt, only Share > Add to Home Screen. `navigator.standalone` exists only in
 * iOS Safari, which makes it a capability check rather than user-agent sniffing.
 */
// (Safari on a Mac has the property too, and "Add to Dock" in a menu instead: touch tells them apart.)
export const isIosSafari = "standalone" in navigator && navigator.maxTouchPoints > 0;

let installPrompt: InstallPromptEvent | undefined;

window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  installPrompt = event as InstallPromptEvent;
  pwa.set({ canPrompt: true });
});

window.addEventListener("appinstalled", () => {
  installPrompt = undefined;
  pwa.set({ installed: true, canPrompt: false });
});

export async function promptInstall() {
  if (!installPrompt) return;
  await installPrompt.prompt();
  const { outcome } = await installPrompt.userChoice;
  installPrompt = undefined;
  pwa.set({ canPrompt: false, installed: outcome === "accepted" });
}

export function dismissInstallHint() {
  // (Where storage is blocked, dismissed until the page is closed.)
  writeLocal(HINT_KEY, "1");
  pwa.set({ hintDismissed: true });
}

/*
 * Updates: when the open page may reload into a downloaded version is decided in src/platform/updates.ts (the
 * rules, with their tests); this is the page's side of it. The owner (2026-12-14): never interrupt someone
 * using the app, and keep it as snappy as possible. So:
 *
 * - A launch never waits for a version. A new one is looked for on launch, every hour while open, and on
 *   coming back after AWAY_MS, and downloads in the background.
 * - Once downloaded, it takes over at once (`activateEarly`), as soon as this page has every part of the
 *   app it may still need (the trays and screens loaded after the first paint, ui/later.tsx): from then on
 *   it serves every launch, so the next one simply is the new version, with nothing to swap and nothing to
 *   reload. The open page keeps running the version it started with; nothing is taken from under it.
 * - A page that stays open for a long time (the desktop tab) reloads into it at a safe moment: hidden or
 *   untouched for AWAY_MS. The reload is a handover (src/platform/handover.ts): the screen fades to the
 *   page colour, the new version loads under it, and comes in the way a fresh launch does.
 * - Every tab holds a Web Lock of its own while it is *not* at a safe moment (in use, a form open, a
 *   quick switch away), and another while it's still loading its parts. The new version takes over only
 *   while no other tab is loading, and a page reloads only while no other tab holds the first: a reload
 *   must never throw away another tab's typing (review 2026-11-27, 22).
 * - Until 2026-12-14 a version found in the first seconds after a launch, or on coming back, was swapped in
 *   there and then, and one left waiting held the next launch until it had taken over: the screen went
 *   blank just as someone reached for it.
 */

const CHECK_EVERY_MS = 60 * 60_000;
const TICK_MS = 5000;
/** This tab's lock, held while a reload here would be felt. Every tab has its own name; they share the prefix. */
const HOLD = "split.hold.";
const tabId = Math.random().toString(36).slice(2);
const myHold = HOLD + tabId;
/** This tab's lock while it's still loading parts of the app: a new version taking over then would leave it without them. */
const LOADING = "split.loading.";

let registration: ServiceWorkerRegistration | undefined;
/** Set once this page is on its way to the new version: what the reload does. */
let leaving: { arrive: boolean; fresh: boolean } | undefined;
/** This page asked the waiting version to take over, to reload into it as soon as it has. */
let asked = false;
/** The new version has taken over, but this page kept going: reload at the next safe moment. */
let stale = false;

/** A screen where a reload would throw away typing marks itself with `data-busy` (the forms, the join screen). */
const busy = () => document.querySelector("[data-busy]") !== null;

let release: (() => void) | undefined;
function hold(on: boolean) {
  const locks = navigator.locks;
  if (!locks || on === Boolean(release)) return;
  if (!on) {
    release?.();
    release = undefined;
    return;
  }
  void locks.request(myHold, () => new Promise<void>((resolve) => (release = resolve))).catch(() => {});
}

/** Another tab holds a lock of this kind. Without Web Locks (Safari before 15.4) there's no telling: this tab decides alone. */
async function othersHave(prefix: string) {
  try {
    const { held = [] } = (await navigator.locks?.query()) ?? {};
    return held.some((lock) => lock.name?.startsWith(prefix) && lock.name !== prefix + tabId);
  } catch {
    return false;
  }
}
/** Another tab isn't at a safe moment. */
const othersHold = () => othersHave(HOLD);

/** Hand over to the new version: cover the screen, let the new version take over, reload into it. */
// (Every swap is after a while away or untouched, or asked for: the new version opens as a fresh start.)
async function swap(_moment: Moment | "asked") {
  const drawn = document.querySelector("#root .screen") !== null;
  const shown = document.visibilityState === "visible";
  leaving = { arrive: drawn, fresh: true };
  if (drawn && shown) await cover();
  // Mostly the new version has taken over already (`activateEarly`): straight into it.
  if (stale || !registration?.waiting) return reloadInto(leaving);
  asked = true;
  registration.waiting.postMessage({ type: "SKIP_WAITING" });
  // The new version takes over in a moment (`takenOver`); if it never does, the old one comes back up.
  setTimeout(() => leaving && reloadInto(leaving), 4000);
}

const policy = createUpdatePolicy({
  now: () => Date.now(),
  visible: () => document.visibilityState === "visible",
  busy,
  othersHold,
  hold,
  swap: (moment) => void swap(moment),
  check: () => void check(),
});

const check = () => navigator.onLine && registration?.update().catch(() => {});

/**
 * The new version controls this page now: it took over early (this tab or another let it), or a swap
 * here asked it to. (Heard twice: the plugin's event and the page's own.)
 */
function takenOver() {
  if (asked && leaving) return reloadInto(leaving);
  if (stale || leaving) return;
  stale = true;
  pwa.set({ update: "ready" });
  // Already at a safe moment (a tab in the background for a while): reload now, unseen.
  policy.ready();
}

/**
 * The downloaded version takes over as soon as nothing needs the old one: this page has loaded every part
 * it may still ask for, and no other tab is still loading its own. Nothing reloads: the open pages carry
 * on as they are (`stale`), and every launch from now on is the new version.
 */
let complete = false;
let activating = false;
async function activateEarly() {
  const waiting = registration?.waiting;
  if (!complete || activating || !waiting) return;
  activating = true;
  try {
    if (await othersHave(LOADING)) return void setTimeout(() => void activateEarly(), 2000);
    waiting.postMessage({ type: "SKIP_WAITING" });
  } finally {
    activating = false;
  }
}

/** Called once with the loading of every part the first screen left for later (main.tsx, ui/later.tsx). */
export function loadingParts(done: Promise<unknown>) {
  const settled = done.catch(() => {});
  // Held until they're in.
  void navigator.locks?.request(LOADING + tabId, () => settled).catch(() => {});
  void settled.then(() => {
    complete = true;
    void activateEarly();
  });
}

let lastTouch = 0;
const touch = () => {
  const now = Date.now();
  if (now - lastTouch < 1000) return;
  lastTouch = now;
  policy.touch();
};
for (const type of ["pointerdown", "keydown", "wheel", "pointermove"]) window.addEventListener(type, touch, { capture: true, passive: true });
document.addEventListener("visibilitychange", () => (document.visibilityState === "hidden" ? policy.hidden() : policy.shown()));
setInterval(() => policy.tick(), TICK_MS);

registerSW({
  onNeedRefresh() {
    pwa.set({ update: "ready" });
    policy.ready();
    void activateEarly();
  },
  // Instead of the plugin's own plain reload.
  onNeedReload: takenOver,
  onRegisteredSW(_url, reg) {
    if (!reg) return;
    registration = reg;
    setInterval(check, CHECK_EVERY_MS);
    // One found on an earlier visit and still waiting.
    void activateEarly();
  },
});
// A change of controller is a new version taking over, unless the page had none before: the first visit,
// when the service worker takes the page it was installed from (`clientsClaim`). Not only when the page
// had one at load: an installed app's first page often lives for days, and its first update must still
// be followed at once (the plugin's own `onNeedReload` stays silent there; workbox calls it no update).
if ("serviceWorker" in navigator) {
  let controller = navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    const had = controller;
    controller = navigator.serviceWorker.controller;
    if (had || leaving) takenOver();
  });
}

/** Entries in a group this version can't read: look for a newer one now, once (it's swapped in at the next safe moment). */
let askedForNewer = false;
export function needNewer() {
  if (askedForNewer) return;
  askedForNewer = true;
  void checkForUpdate();
}

/** The manual way in, from Settings: look for a new version now. */
export async function checkForUpdate() {
  const reg = registration;
  if (!reg) return pwa.set({ update: "failed" });
  if (reg.waiting) return pwa.set({ update: "ready" });
  pwa.set({ update: "checking" });
  try {
    await reg.update();
    const installing = reg.installing;
    if (installing) {
      await new Promise<void>((resolve) => {
        const settle = () => installing.state !== "installing" && resolve();
        installing.addEventListener("statechange", settle);
        settle();
      });
    }
    if (installing?.state === "redundant") pwa.set({ update: "failed" });
    else pwa.set({ update: reg.waiting || installing ? "ready" : "current" });
  } catch {
    pwa.set({ update: "failed" });
  }
}

/** Swap in the downloaded version now, on request from Settings: the same handover, onto the list. */
export function applyUpdate() {
  void swap("asked");
}
