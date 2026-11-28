import { registerSW } from "virtual:pwa-register";
import { cover, reloadInto } from "./handover";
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

/** A stored setting, or nothing where storage is blocked: the app starts either way. */
function stored(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

const pwa = createStore({
  /** Running from the Home Screen rather than in a browser tab. */
  installed: standalone(),
  /** Chrome/Android offered an install prompt we can show on our own button. */
  canPrompt: false,
  hintDismissed: stored(HINT_KEY) === "1",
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
  try {
    localStorage.setItem(HINT_KEY, "1");
  } catch {
    // Storage blocked: dismissed until the page is closed.
  }
  pwa.set({ hintDismissed: true });
}

/*
 * Updates: when a downloaded version may take over is decided in src/platform/updates.ts (the rules, with their
 * tests); this is the page's side of it. The swap itself is a handover (src/platform/handover.ts): the screen
 * fades to the page colour, the new version loads under it, and comes in the way a fresh launch does.
 *
 * - Look for a new version on launch, every hour while open, and on coming back after AWAY_MS.
 * - Every tab holds a Web Lock of its own while it is *not* at a safe moment (in use, a form open, a
 *   quick switch away). A swap happens only while no other tab holds one: the new version takes over
 *   every tab at once, and must never reload one that someone is using or typing in (review 2026-11-27, 22).
 * - When the new version takes over, each tab looks again for itself. One that isn't at a safe moment
 *   after all keeps going as it is, and reloads at its next one.
 */

const CHECK_EVERY_MS = 60 * 60_000;
const TICK_MS = 5000;
/** This tab's lock, held while a reload here would be felt. Every tab has its own name; they share the prefix. */
const HOLD = "split.hold.";
const myHold = HOLD + Math.random().toString(36).slice(2);

let registration: ServiceWorkerRegistration | undefined;
/** The page this one was loaded under had a service worker: a new one taking over means a new version. */
const hadController = "serviceWorker" in navigator && navigator.serviceWorker.controller !== null;
/** Set once this page is on its way to the new version: what the reload does. */
let leaving: { arrive: boolean; fresh: boolean } | undefined;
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

/** Another tab isn't at a safe moment. Without Web Locks (Safari before 15.4) there's no telling: this tab decides alone. */
async function othersHold() {
  try {
    const { held = [] } = (await navigator.locks?.query()) ?? {};
    return held.some((lock) => lock.name?.startsWith(HOLD) && lock.name !== myHold);
  } catch {
    return false;
  }
}

/** Hand over to the new version: cover the screen, let the new version take over, reload into it. */
async function swap(moment: Moment | "asked") {
  const drawn = document.querySelector("#root .screen") !== null;
  const shown = document.visibilityState === "visible";
  // On a cold start the person is where they just opened the app; after a while away, a fresh start.
  leaving = { arrive: drawn, fresh: moment !== "cold" };
  if (drawn && shown) await cover();
  if (stale || !registration?.waiting) return reloadInto(leaving);
  void updateServiceWorker(true);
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

/** The new version controls this page now (a tab here started it, or another one did). */
function takenOver() {
  if (leaving) return reloadInto(leaving);
  if (stale) return;
  const moment = policy.moment();
  // Another tab swapped while this one was safe too (it asked): follow it, behind the same handover.
  if (moment) return void swap(moment);
  stale = true;
  pwa.set({ update: "ready" });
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

const updateServiceWorker = registerSW({
  onNeedRefresh() {
    pwa.set({ update: "ready" });
    policy.ready();
  },
  // Instead of the plugin's own plain reload.
  onNeedReload: takenOver,
  onRegisteredSW(_url, reg) {
    if (!reg) return;
    registration = reg;
    setInterval(check, CHECK_EVERY_MS);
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

/**
 * At launch, before anything is drawn: a version that was downloaded last time and is still waiting
 * takes over now, so the person only ever sees the launch screen's colour and then the new app. Waits
 * at most a moment for the answer.
 */
export async function swapAtBoot(): Promise<boolean> {
  if (!hadController) return false;
  const reg = await Promise.race([navigator.serviceWorker.getRegistration().catch(() => undefined), wait(200)]);
  const waiting = reg?.waiting;
  if (!waiting || busy()) return false;
  // Never twice in a row, should the new version not take: the app starts as it is.
  try {
    const last = Number(sessionStorage.getItem(BOOT_KEY));
    if (Date.now() - last < 60_000) return false;
    sessionStorage.setItem(BOOT_KEY, String(Date.now()));
  } catch {
    return false;
  }
  if (await Promise.race([othersHold(), wait(100).then(() => true)])) return false;
  leaving = { arrive: false, fresh: false };
  waiting.postMessage({ type: "SKIP_WAITING" });
  setTimeout(() => location.reload(), 3000);
  return true;
}
const BOOT_KEY = "split.bootSwap";
const wait = (ms: number) => new Promise<undefined>((resolve) => setTimeout(() => resolve(undefined), ms));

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
