import { tier } from "./tier";

/**
 * Small, short movements that give the app its character. They are springs on what's already there,
 * tied to something the person just did. All of them are Web Animations on `transform` and `opacity`,
 * so the compositor draws them; and they only run where the phone can draw everything (src/platform/tier.ts).
 */
const still = () => tier() !== "full";

/**
 * Josh Comeau's "boop" spring (tension 300, friction 10) as a CSS easing: fast out, past the mark, and
 * back. Safari 17.2 and later; before that the fallback curve overshoots once.
 */
const SPRING = CSS.supports("transition-timing-function", "linear(0, 1)")
  ? "linear(0, 0.07, 0.25, 0.495, 0.758, 1.001, 1.195, 1.323, 1.382, 1.378, 1.324, 1.238, 1.136, 1.037, 0.953, 0.892, 0.858, 0.85, 0.863, 0.893, 0.93, 0.97, 1.005, 1.033, 1.051, 1.058, 1.056, 1.047, 1.033, 1.018, 1.003, 0.991, 0.983, 0.978, 0.978, 0.98, 0.985, 0.99, 0.996, 1.002, 1)"
  : "cubic-bezier(0.34, 1.56, 0.64, 1)";

/** A boop: the element jumps to `to` and springs back to rest. */
export function boop(el: Element | null | undefined, to = "scale(1.12) rotate(-5deg)") {
  if (!el || still()) return;
  el.animate([{ transform: to }, { transform: "none" }], { duration: 600, easing: SPRING });
}

/** Landing: squashed flat for a moment, then back to its shape. */
export const squash = (el: Element | null | undefined) => boop(el, "scale(1.16, 0.8) translateY(9%)");

/** "Not yet": a short shake of the head. */
export function shake(el: Element | null | undefined) {
  // It says something ("not yet"), so it stays when the phone is slow; only "reduce motion" stops it.
  if (!el || tier() === "none") return;
  el.animate([{ transform: "translateX(0)" }, { transform: "translateX(-7px)" }, { transform: "translateX(6px)" }, { transform: "translateX(-4px)" }, { transform: "translateX(0)" }], { duration: 320, easing: "cubic-bezier(0.23, 1, 0.32, 1)" });
}

/**
 * A flight: something that is on screen and will be on screen again travels there instead of being
 * drawn twice. `launch` lifts a copy of the element out of where it is (and hides the original);
 * whatever shows it next calls `land` with the place it now belongs, and the copy flies there, lands
 * with a squash, and hands over.
 */
let flying: { id: string; copy: HTMLElement; from: DOMRect; timer: ReturnType<typeof setTimeout> } | undefined;

export function launch(id: string, el: HTMLElement | null | undefined) {
  if (!el || still()) return;
  const from = el.getBoundingClientRect();
  const copy = el.cloneNode(true) as HTMLElement;
  Object.assign(copy.style, { position: "fixed", left: `${from.left}px`, top: `${from.top}px`, width: `${from.width}px`, height: `${from.height}px`, margin: "0", zIndex: "60", pointerEvents: "none", transformOrigin: "0 0" });
  document.body.appendChild(copy);
  // (Opacity, not visibility: the picture's own load handler sets visibility, and would bring it back.)
  el.style.opacity = "0";
  // Nowhere to land (the row is on another tab, or far down the list): the copy just goes.
  const timer = setTimeout(() => {
    flying = undefined;
    copy.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160 }).finished.then(() => copy.remove(), () => copy.remove());
  }, 300);
  flying = { id, copy, from, timer };
}

/** True while `id` is in the air, for the row that will receive it. */
export const awaited = (id: string) => flying?.id === id;

export function land(id: string, target: HTMLElement | null | undefined) {
  if (!flying || flying.id !== id || !target) return;
  const { copy, from, timer } = flying;
  clearTimeout(timer);
  flying = undefined;
  const to = target.getBoundingClientRect();
  const [dx, dy, scale] = [to.left - from.left, to.top - from.top, to.width / from.width];
  target.style.opacity = "0";
  const flight = copy.animate(
    [
      { transform: "translate(0, 0) scale(1)", offset: 0 },
      // A small lift on the way: things thrown go up before they come down.
      { transform: `translate(${dx * 0.45}px, ${dy * 0.45 - 20}px) scale(${1 + (scale - 1) * 0.4})`, offset: 0.45 },
      { transform: `translate(${dx}px, ${dy}px) scale(${scale})`, offset: 1 },
    ],
    { duration: 520, easing: "cubic-bezier(0.32, 0.72, 0, 1)", fill: "forwards" },
  );
  const done = () => {
    copy.remove();
    target.style.opacity = "";
    squash(target);
  };
  flight.finished.then(done, done);
}
