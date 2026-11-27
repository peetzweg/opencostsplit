import { createStore, useStore } from "./store";

/**
 * How much the app moves. Motion is only worth having where the phone can draw it perfectly: an
 * iPhone in Low Power Mode draws 30 frames a second, and springs, rolling digits and flights at that
 * rate look worse than no animation at all.
 *
 * - `full`: everything.
 * - `light`: the phone isn't keeping up. Short fades and the tray's slide stay (the compositor draws
 *   those); rolling digits, morphing labels, flights, squashes and boops go.
 * - `none`: the person asked for less motion.
 *
 * Safari has no battery or power-mode API, so the frame rate is measured: for a moment when the app
 * starts, and again whenever it comes back to the front, since the power mode may have changed.
 */
export type Tier = "full" | "light" | "none";

const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const tiers = createStore<{ tier: Tier; fps?: number }>({ tier: reduced.matches ? "none" : "full" });
export const useTier = () => useStore(tiers, (s) => s.tier);
export const tier = () => tiers.get().tier;

/** Clearly below a 60 Hz screen's rate. A full-rate screen measures 58 to 62 here, a throttled one about 30. */
const SLOW_BELOW = 50;
const FRAMES = 20;

function set(next: Tier, fps?: number) {
  tiers.set({ tier: next, fps });
  document.documentElement.dataset.motion = next;
  if (fps !== undefined) document.documentElement.dataset.fps = String(Math.round(fps));
}

let measuring = 0;
/**
 * Count frames for a third of a second or so, and settle on a tier. A slow reading is taken again a
 * second later before it's believed: Low Power Mode is slow every time it's asked, a page that was busy
 * for a moment (a first load over a slow network, with everything arriving at once) isn't, and one
 * unlucky reading would cost the whole visit its motion.
 */
function measure(again = false) {
  if (reduced.matches) return set("none");
  if (document.visibilityState !== "visible") return;
  const run = ++measuring;
  const times: number[] = [];
  const frame = (now: number) => {
    if (run !== measuring) return;
    times.push(now);
    if (times.length <= FRAMES) return requestAnimationFrame(frame);
    // The middle value of the gaps: one long frame while the page was busy doesn't count.
    const gaps = times.slice(1).map((t, i) => t - times[i]!).sort((a, b) => a - b);
    const fps = 1000 / gaps[Math.floor(gaps.length / 2)]!;
    if (fps < SLOW_BELOW && !again) return void setTimeout(() => run === measuring && measure(true), 1000);
    set(fps < SLOW_BELOW ? "light" : "full", fps);
  };
  requestAnimationFrame(frame);
}

set(tiers.get().tier);
// Not during the first paint, when everything is busy anyway.
setTimeout(() => measure(), 600);
document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && setTimeout(() => measure(), 400));
reduced.addEventListener("change", () => measure());
