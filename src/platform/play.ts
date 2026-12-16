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

/** "Not yet": a short shake of the head. */
export function shake(el: Element | null | undefined) {
  // It says something ("not yet"), so it stays when the phone is slow; only "reduce motion" stops it.
  if (!el || tier() === "none") return;
  el.animate([{ transform: "translateX(0)" }, { transform: "translateX(-7px)" }, { transform: "translateX(6px)" }, { transform: "translateX(-4px)" }, { transform: "translateX(0)" }], { duration: 320, easing: "cubic-bezier(0.23, 1, 0.32, 1)" });
}

/**
 * A spring as a CSS easing, Apple's way of saying it: how long it takes to look there (`visual`, seconds) and how
 * much it bounces (0 none, 1 forever). Sampled until it's within 0.2 % of rest; `duration` is that time, in ms.
 */
function spring(bounce: number, visual: number) {
  const zeta = 1 - bounce;
  const w = (2 * Math.PI) / visual;
  const wd = w * Math.sqrt(1 - zeta * zeta);
  const end = Math.log((1 + (zeta * w) / wd) / 0.002) / (zeta * w);
  const at = (t: number) => 1 - Math.exp(-zeta * w * t) * (Math.cos(wd * t) + ((zeta * w) / wd) * Math.sin(wd * t));
  const points = Array.from({ length: 49 }, (_, i) => (i === 48 ? 1 : Math.round(at((end * i) / 48) * 1e4) / 1e4));
  const linear = CSS.supports("transition-timing-function", "linear(0, 1)");
  return { easing: linear ? `linear(${points.join(", ")})` : "cubic-bezier(0.32, 0.72, 0, 1)", duration: Math.round(end * 1000) };
}

/**
 * The flight's spring: it gets there quickly and settles, the last few pixels taken softly, a hair past and
 * back (0.6 %). Nothing thrown: pressing Add has no momentum, so nothing arcs, overshoots or squashes on
 * arrival (owner, 2026-12-11: the picture "bouncing … stretched and going up again" was too cheesy).
 */
const SETTLE = spring(0.15, 0.45);

/**
 * A flight: what's on screen and will be on screen again goes there instead of being drawn twice. Saving
 * an expense, its row in the tray (the picture, the words, the amount) leaves the tray for its place in the
 * list: `launch` lifts a copy of each part out of where it is (and hides the original); the row that shows
 * the expense next calls `land`, and each part travels to its counterpart there, a moment after the one
 * before it, the copy giving way to the real thing as it arrives (the line under the title too: "You paid, for everyone"
 * becomes "You paid €12.00"). Words and amounts keep their shape on the
 * way: they're scaled as a whole, by the ratio of their type sizes, and crossfade (with a touch of blur) into
 * the row's own, so a bold 21 px title becomes the row's 17 px one, and "€12" the row's "+€8.00".
 */
type Part = "thing" | "title" | "sub" | "amount";
type Parts = Partial<Record<Part, HTMLElement | null | undefined>>;
type Lifted = { part: Part; copy: HTMLElement; from: DOMRect; size: number; source: HTMLElement };

let flying: { id: string; lifted: Lifted[]; timer: ReturnType<typeof setTimeout> } | undefined;

/** The type that makes words and amounts look as they do, copied onto a copy that's no longer inside them. */
const LOOK = ["font-family", "font-size", "font-weight", "font-style", "font-stretch", "font-variant-numeric", "font-feature-settings", "font-variation-settings", "letter-spacing", "line-height", "text-transform", "color", "white-space"];

function styled(source: Element, copy: HTMLElement) {
  const sources = [source, ...source.querySelectorAll("*")];
  const copies = [copy, ...copy.querySelectorAll<HTMLElement>("*")];
  sources.forEach((el, i) => {
    const style = getComputedStyle(el);
    for (const p of LOOK) copies[i]?.style?.setProperty(p, style.getPropertyValue(p));
  });
}

/** Words or an amount, lifted: their text, looking as it does, where it is drawn (not the box around it). */
function liftText(el: HTMLElement): { copy: HTMLElement; from: DOMRect; size: number } {
  const style = getComputedStyle(el);
  let copy: HTMLElement;
  if (el instanceof HTMLInputElement) {
    copy = document.createElement("span");
    copy.textContent = el.value;
    styled(el, copy);
  } else {
    copy = el.cloneNode(true) as HTMLElement;
    styled(el, copy);
    // Rolling digits are drawn in a shadow root, which doesn't come along: their words do (beside them, for screen readers).
    for (const flow of copy.querySelectorAll<HTMLElement>("number-flow-react, number-flow")) {
      const words = flow.previousElementSibling?.classList.contains("sr-only") ? flow.previousElementSibling.textContent : "";
      const text = document.createElement("span");
      text.style.cssText = flow.style.cssText;
      text.textContent = words;
      flow.replaceWith(text);
    }
    for (const gone of copy.querySelectorAll(".sr-only, .caret")) gone.remove();
  }
  Object.assign(copy.style, { position: "fixed", left: "0", top: "0", margin: "0", padding: "0", display: "inline-block", width: "auto", maxWidth: "none", zIndex: "60", pointerEvents: "none", whiteSpace: "pre", visibility: "hidden" });
  copy.removeAttribute("class");
  copy.removeAttribute("data-testid");
  copy.setAttribute("aria-hidden", "true");
  document.body.appendChild(copy);
  const box = el.getBoundingClientRect();
  const { width, height } = copy.getBoundingClientRect();
  // Where the text sits in its box: an input aligns it itself, and centres it in its height.
  const inset = parseFloat(style.paddingLeft) || 0;
  const room = box.width - inset - (parseFloat(style.paddingRight) || 0);
  const left = el instanceof HTMLInputElement ? box.left + inset + (style.textAlign === "center" ? (room - Math.min(width, room)) / 2 : style.textAlign === "right" || style.textAlign === "end" ? room - Math.min(width, room) : 0) : box.left;
  const top = box.top + (box.height - height) / 2;
  Object.assign(copy.style, { left: `${left}px`, top: `${top}px`, maxWidth: `${box.width}px`, overflow: "hidden", textOverflow: "ellipsis", visibility: "" });
  return { copy, from: new DOMRect(left, top, Math.min(width, box.width), height), size: parseFloat(style.fontSize) || 16 };
}

function lift(part: Part, el: HTMLElement): Lifted {
  if (part === "thing") {
    const from = el.getBoundingClientRect();
    const copy = el.cloneNode(true) as HTMLElement;
    Object.assign(copy.style, { position: "fixed", left: `${from.left}px`, top: `${from.top}px`, width: `${from.width}px`, height: `${from.height}px`, margin: "0", zIndex: "60", pointerEvents: "none" });
    document.body.appendChild(copy);
    return { part, copy, from, size: from.width, source: el };
  }
  return { part, source: el, ...liftText(el) };
}

export function launch(id: string, from: HTMLElement | Parts | null | undefined) {
  if (!from || still()) return;
  const parts: Parts = from instanceof HTMLElement ? { thing: from } : from;
  const lifted = (Object.entries(parts) as [Part, HTMLElement | null | undefined][]).flatMap(([part, el]) => (el ? [lift(part, el)] : []));
  if (!lifted.length) return;
  // (Opacity, not visibility: the picture's own load handler sets visibility, and would bring it back.)
  for (const l of lifted) l.source.style.opacity = "0";
  // Nowhere to land (the row is on another tab, or far down the list): the copies just go.
  const timer = setTimeout(() => {
    flying = undefined;
    for (const { copy } of lifted) copy.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160 }).finished.then(() => copy.remove(), () => copy.remove());
  }, 300);
  flying = { id, lifted, timer };
}

/** True while `id` is in the air, for the row that will receive it. */
export const awaited = (id: string) => flying?.id === id;

/** Where each part of a row is: its picture, the words of its title, its amount (or, without one, the line under the title). */
function targets(row: HTMLElement, withSub: boolean): Record<Part, HTMLElement | null> {
  const sub = row.querySelector<HTMLElement>(".row-sub");
  return {
    thing: row.querySelector<HTMLElement>(".row-thing img"),
    title: row.querySelector<HTMLElement>(".row-title"),
    sub,
    // A row without an amount of its own (it's nothing to you): the amount goes to the line under the title,
    // unless that line has a line of its own flying to it, and then it just goes.
    amount: row.querySelector<HTMLElement>(".amount") ?? (withSub ? null : sub),
  };
}

/** The box a text is drawn in: its words' own extent, within the element (a long title is cut off by its ellipsis). */
function textBox(el: HTMLElement) {
  const box = el.getBoundingClientRect();
  const range = document.createRange();
  range.selectNodeContents(el);
  const words = range.getBoundingClientRect();
  const left = Math.max(box.left, words.left);
  return new DOMRect(left, words.top, Math.min(words.right, box.right) - left, words.height);
}

export function land(id: string, row: HTMLElement | null | undefined) {
  if (!flying || flying.id !== id || !row) return;
  const { lifted, timer } = flying;
  clearTimeout(timer);
  flying = undefined;
  const withSub = lifted.some((l) => l.part === "sub");
  const to = targets(row, withSub);
  const { easing, duration } = SETTLE;
  // The rows under it make room, gliding down, instead of jumping (the row's own parts are measured where they'll
  // be: it grows from its top, which stays put). And what of the row doesn't fly, the line under its title, comes in
  // with the rest of it.
  const height = row.getBoundingClientRect().height;
  row.animate([{ height: "0px", overflow: "clip" }, { height: `${height}px`, overflow: "clip" }], { duration: 300, easing: "cubic-bezier(0.23, 1, 0.32, 1)" });
  const sub = row.querySelector<HTMLElement>(".row-sub");
  if (sub && sub !== to.amount && !withSub) sub.animate([{ opacity: 0 }, { opacity: 1 }], { duration: duration * 0.4, delay: duration * 0.35, easing: "ease-out", fill: "backwards" });
  lifted.forEach(({ part, copy, from, size }, i) => {
    const target = to[part];
    const end = target && (part === "thing" ? target.getBoundingClientRect() : textBox(target));
    // Off screen (the list scrolled, the row out of sight): nothing to fly to.
    if (!target || !end || end.bottom < 0 || end.top > innerHeight || !end.width) {
      copy.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160 }).finished.then(() => copy.remove(), () => copy.remove());
      return;
    }
    const text = part !== "thing";
    const scale = text ? (parseFloat(getComputedStyle(target).fontSize) || size) / size : end.width / from.width;
    // A picture by its middle; words by their start; an amount by its end, where the row has it.
    const right = part === "amount" && target.classList.contains("amount");
    const origin = !text ? "50% 50%" : right ? "100% 50%" : "0 50%";
    const dx = !text ? end.left + end.width / 2 - (from.left + from.width / 2) : right ? end.right - from.right : end.left - from.left;
    const dy = end.top + end.height / 2 - (from.top + from.height / 2);
    copy.style.transformOrigin = origin;
    // Not all at once: the picture leads, the words and the amount follow a beat apart.
    const delay = i * 35;
    target.style.opacity = "0";
    const flight = copy.animate([{ transform: "none" }, { transform: `translate(${dx}px, ${dy}px) scale(${scale})` }], { duration, delay, easing, fill: "both" });
    // The handover, in the last part of the way, where they nearly coincide: the copy fades as the row's own comes in.
    const swap = { duration: duration * 0.4, delay: delay + duration * 0.35, easing: "ease-out", fill: "both" as const };
    copy.animate(text ? [{ opacity: 1, filter: "blur(0)" }, { opacity: 0, filter: "blur(2px)" }] : [{ opacity: 1 }, { opacity: 0 }], swap);
    const arrive = target.animate(text ? [{ opacity: 0, filter: "blur(2px)" }, { opacity: 1, filter: "blur(0)" }] : [{ opacity: 0 }, { opacity: 1 }], swap);
    const done = () => {
      copy.remove();
      target.style.opacity = "";
      arrive.cancel();
    };
    Promise.allSettled([flight.finished, arrive.finished]).then(done);
  });
}
