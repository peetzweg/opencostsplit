import "./handover.css";
import { tier, type Tier } from "./tier";
import { freshPath } from "./updates";

/**
 * Handing over to a new version without a visible jump (the owner, 2026-11-28: "full white or black
 * depending on the theme and then gracefully animating in the app again anew, like if it was started
 * completely from scratch again").
 *
 * - `cover()`: the screen fades to the plain page colour, the launch screen's, quickly.
 * - `reloadInto()`: the page reloads under it, on the same group but as a fresh start.
 * - `arrive()`, in the new page before its first render: the app comes in the way a fresh launch does,
 *   with the first-visit stagger (name, figure, tabs, first rows); a quick fade in the light tier, a
 *   plain fade under reduced motion. A page reloaded while hidden waits until it's shown.
 *
 * The colour is never in doubt: index.html sets the page's background before anything is drawn, the
 * cover is the same `--bg`, and so is the reloaded page until the app is in.
 */

const KEY = "split.arrive";
const COVER_MS: Record<Tier, number> = { full: 200, light: 120, none: 200 };

let covering: Promise<void> | undefined;

/** Fade the screen to the page colour. Resolves once it's covered (at once if nobody can see the page). */
export function cover(): Promise<void> {
  if (covering) return covering;
  const el = document.createElement("div");
  el.className = "handover";
  el.setAttribute("aria-hidden", "true");
  const ms = COVER_MS[tier()];
  el.style.setProperty("--handover-ms", `${ms}ms`);
  document.body.appendChild(el);
  // Start from transparent: read the style once so the change below is a transition, not a jump.
  void el.offsetWidth;
  el.dataset.on = "";
  // A timer, not `transitionend`: that never comes in a hidden window.
  covering = new Promise((resolve) => setTimeout(resolve, document.visibilityState === "visible" ? ms + 30 : 0));
  return covering;
}

/**
 * Reload into the new version. `arrive`: the new page comes in like a fresh launch (it was on screen,
 * or will be when shown again). `fresh`: open on the same group's first tab rather than where it was.
 */
let reloading = false;
export function reloadInto({ arrive, fresh }: { arrive: boolean; fresh: boolean }) {
  // (The new version's taking over can be heard twice: the plugin's event and the page's own.)
  if (reloading) return;
  reloading = true;
  try {
    if (arrive) sessionStorage.setItem(KEY, tier());
  } catch {
    // Storage blocked: the new version simply appears.
  }
  if (fresh) history.replaceState({ depth: 0 }, "", freshPath(location));
  location.reload();
}

let arriving: Tier | undefined;
/** The page is coming in after a handover (for a screen deciding, as it mounts, whether its rows take part). */
export const isArriving = () => arriving === "full";

/** In the new page, before the first render: come in like a fresh launch, if a handover brought us here. */
export function arrive() {
  let kind: string | null = null;
  try {
    kind = sessionStorage.getItem(KEY);
    sessionStorage.removeItem(KEY);
  } catch {
    return;
  }
  if (kind !== "full" && kind !== "light" && kind !== "none") return;
  arriving = matchMedia("(prefers-reduced-motion: reduce)").matches ? "none" : kind;
  const root = document.documentElement;
  const start = () => {
    delete root.dataset.arriveWait;
    root.dataset.arrive = arriving;
    whenIn(() => {
      delete root.dataset.arrive;
      arriving = undefined;
    });
  };
  if (document.visibilityState === "visible") return start();
  // Reloaded in the background: nothing is shown, and nothing moves, until someone looks.
  root.dataset.arriveWait = "";
  const shown = () => {
    if (document.visibilityState !== "visible") return;
    document.removeEventListener("visibilitychange", shown);
    start();
  };
  document.addEventListener("visibilitychange", shown);
}

/** Once the screens have their data and their parts have arrived (the stagger's last part ends ~0.6 s in). */
function whenIn(done: () => void) {
  const started = performance.now();
  const look = () => {
    const ready = document.querySelector("#root .screen") && !document.querySelector("#root .screen[data-loading]");
    if (ready || performance.now() - started > 3000) setTimeout(done, 900);
    else setTimeout(look, 50);
  };
  look();
}
