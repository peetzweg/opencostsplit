import { registerSW } from "virtual:pwa-register";
import { createStore, useStore } from "./store";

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
 * Updates (the rules are otomo's, the manual check bookblitz's). Most people never really quit a Home
 * Screen app, so waiting for a fresh start isn't enough; coming back after a while counts as one too.
 * A new version is swapped in only at a moment that already feels like the app (re)opening, never
 * under your finger and never while a form is open.
 *
 * - Look for one on launch, every hour while open, and on coming back after AWAY_MS or more.
 * - Swap it in the moment the app is hidden (another tab, the Home Screen), unless a form is open; on
 *   coming back after AWAY_MS, before you've touched anything; or, if it only turns up in
 *   the first SETTLE_MS of a (re)start, as long as you still haven't. Otherwise it waits: Settings
 *   shows "Update ready", and the next fresh start has it anyway.
 */

/** Away this long (in the background, screen off), coming back is treated like opening the app. */
const AWAY_MS = 10 * 60_000;
/** How long after a (re)start a found update may still reload the app, if you haven't touched it. */
const SETTLE_MS = 15_000;
const CHECK_EVERY_MS = 60 * 60_000;

let startedAt = performance.now();
let touched = false;
let hiddenAt: number | undefined;
let registration: ServiceWorkerRegistration | undefined;
for (const type of ["pointerdown", "keydown"]) window.addEventListener(type, () => (touched = true), { capture: true });

/** A screen where a reload would throw away typing marks itself with `data-busy` (the forms, the join screen). */
const busy = () => document.querySelector("[data-busy]") !== null;
const settling = () => !touched && !busy() && performance.now() - startedAt < SETTLE_MS;

const updateServiceWorker = registerSW({
  onNeedRefresh() {
    pwa.set({ update: "ready" });
    if (settling()) void updateServiceWorker(true);
  },
  onRegisteredSW(_url, reg) {
    if (!reg) return;
    registration = reg;
    const check = () => navigator.onLine && reg.update().catch(() => {});
    setInterval(check, CHECK_EVERY_MS);
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") {
        hiddenAt = Date.now();
        // Nobody is looking: the one moment a reload can't be seen. A desktop tab can stay open for days,
        // touched every few minutes, and never get a fresh start; it would keep the old version for good.
        if (pwa.get().update === "ready" && !busy()) void updateServiceWorker(true);
        return;
      }
      if (hiddenAt === undefined || Date.now() - hiddenAt < AWAY_MS) return;
      // Back after a while: as good as a fresh start.
      startedAt = performance.now();
      touched = false;
      if (pwa.get().update === "ready" && !busy()) void updateServiceWorker(true);
      else void check();
    });
  },
});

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

/** Swap in the downloaded version now. Only ever on request, from Settings. */
export function applyUpdate() {
  if (registration?.waiting) void updateServiceWorker(true);
  else location.reload();
}
