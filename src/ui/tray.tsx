import { AnimatePresence, MotionConfig, motion, usePresence } from "motion/react";
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { t } from "../i18n";
import { useTier } from "../platform/tier";
import { finePointer, isDialog } from "../platform/wide";
import { BackIcon, CloseIcon } from "./icons";
import { Morph } from "./Morph";

/** Where trays come and go: each one that's taken away gets to leave first. Under "reduce motion" they fade instead of moving. */
export const Trays = ({ children }: { children?: ReactNode }) => (
  <MotionConfig reducedMotion="user">
    <AnimatePresence>{children}</AnimatePresence>
  </MotionConfig>
);

/**
 * Between steps the old one is gone before the new one is there to read: it fades, a little smaller, in
 * 100 ms; the new step grows in from just under its size once it has, while the tray's height carries on
 * to the new one (styles/trays.css, the same curve). Both at once for the same time put two layouts on
 * top of each other (owner, 2026-12-04: "changes size abruptly"). Only opacity and transform, so the
 * compositor draws it: a blur on the step held the main thread up to 170 ms a step in Chrome. The scale
 * is the full tier's only: a phone that isn't keeping up fades, and one asked for less motion cuts.
 */
const ARRIVE = { duration: 0.26, delay: 0.1, ease: [0.23, 1, 0.32, 1] } as const;
const LEAVE = { duration: 0.1, ease: [0.23, 1, 0.32, 1] } as const;
const DISMISS_DISTANCE = 120;
/** A flick this fast (px/ms) dismisses, however short the drag. Only the last stretch of it counts. */
const DISMISS_FLICK = 0.6;
const VELOCITY_WINDOW_MS = 80;

/** The last thing pressed. Safari doesn't give a button the focus when it's clicked, so "what had the focus" isn't always what opened a tray. */
let pressed: Element | null = null;
addEventListener("pointerdown", (e) => (pressed = e.target instanceof Element ? e.target.closest("button, a") : null), true);

/** How far a tray's content gives way when there isn't room for it: the steps are in styles/tight.css. */
const STEPS = 5;
/** A list in a tray never gets shorter than this: a row and most of the next. */
const MIN_LIST = 96;
/** A list that fills a tray (`tray-fill`) shows at least this much before the rest stops giving way: three rows and a half. */
const FILL_ROWS = 176;
const GLIDE = "tray-fit";
/** What changes size when it gives way, and so glides by scaling. */
const SCALES = ".figure, .entry-thing, h2";
/**
 * Where a piece is, seen from the top left of the tray's content: its box, and the point it moves and grows
 * about (`x`, `y`) with how big it is there (`size`). A picture, the figure or a title grows about its middle;
 * the words in a field about where their text starts, at the size of their letters (the field itself is the
 * width of the tray, the text centred in it or not); anything else just moves, from its top left.
 */
type Box = { left: number; top: number; width: number; height: number; x: number; y: number; size: number };
let ruler: CanvasRenderingContext2D | null | undefined;
function whereIs(m: HTMLElement, origin: DOMRect): Box {
  const r = m.getBoundingClientRect();
  const box = { left: r.left - origin.left, top: r.top - origin.top, width: r.width, height: r.height };
  if (m instanceof HTMLInputElement) {
    const style = getComputedStyle(m);
    // Mid-glide the box is drawn scaled: measure the text at the scale it's drawn at.
    const k = m.offsetWidth ? r.width / m.offsetWidth : 1;
    ruler ??= document.createElement("canvas").getContext("2d");
    if (ruler) ruler.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    const text = (ruler?.measureText(m.value || (document.activeElement === m ? "" : m.placeholder)).width ?? 0) * k;
    const start = style.textAlign === "center" ? (r.width - Math.min(text, r.width)) / 2 : parseFloat(style.paddingLeft) * k;
    return { ...box, x: box.left + start, y: box.top + r.height / 2, size: parseFloat(style.fontSize) * k };
  }
  if (m.matches(SCALES)) return { ...box, x: box.left + r.width / 2, y: box.top + r.height / 2, size: r.height };
  return { ...box, x: box.left, y: box.top, size: 0 };
}

/** What's laid out down a tray, piece by piece: the title, and each thing in the step that's showing (an entry's parts on their own). */
function moving(box: HTMLElement): HTMLElement[] {
  const body = showing(box);
  const parts = [...(body?.children ?? [])].flatMap((child) => (child.classList.contains("entry") ? [...child.children] : [child]));
  return [...box.querySelectorAll<HTMLElement>(":scope > .tray-head h2"), ...(parts as HTMLElement[])];
}

/** The step that's showing. (One that's leaving is still in the page for a moment, lifted out of the layout.) */
function showing(box: HTMLElement) {
  const bodies = [...box.querySelectorAll<HTMLElement>(":scope > .tray-body")];
  return bodies.find((b) => getComputedStyle(b).position !== "absolute") ?? bodies.at(-1);
}

let trays = 0;
function held(by: number) {
  const root = document.getElementById("root")!;
  root.inert = (trays += by) > 0;
  // What had the focus behind the tray lets go of it at once, not whenever the browser gets round to it:
  // until then, keys meant for the tray would still be going to a button nobody can reach.
  if (root.inert && document.activeElement instanceof HTMLElement && root.contains(document.activeElement)) document.activeElement.blur();
}

/**
 * A tray: a card that floats up over the screen for one thing at a time, and changes height as that
 * thing changes (`step`), so a new step is something you see happen. The round button closes the
 * first step and goes back from later ones (`onBack`). Drag it down by its top, tap outside or press
 * Escape to dismiss. Wrap whatever decides to show it in `<Trays>` so it also gets to leave.
 *
 * Coming up, going away, following the finger and changing height are all CSS (styles/trays.css): the
 * browser's compositor draws them, so they stay smooth when scripts are held to 30 frames a second.
 */
export function Tray({ title, step = "", onClose, onBack, children }: { title: string; step?: string; onClose: () => void; onBack?: () => void; children: ReactNode }) {
  const [present, remove] = usePresence();
  const tier = useTier();
  const card = useRef<HTMLElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number>();
  const drag = useRef<{ id: number; startY: number; dy: number; samples: { y: number; t: number }[] }>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // (Escape in a field has already let go of the caret, platform/keys.ts: that was this press's work.)
      if (e.key !== "Escape" || e.defaultPrevented) return;
      // Closed from the keyboard, it's simply gone: what's done by key, often and fast, isn't animated.
      if (!onBack) card.current?.parentElement?.setAttribute("data-instant", "");
      (onBack ?? onClose)();
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [onClose, onBack]);

  // The card is as tall as what's in it; when that changes, it follows. And when there's less room than
  // that (a keyboard, a small phone), what's in it gives way until it fits.
  const tierNow = useRef(tier);
  tierNow.current = tier;
  useLayoutEffect(() => {
    const el = card.current!;
    const box = inner.current!;
    const size = box.parentElement!;
    const was = new WeakMap<Element, Box>();
    let settled = "";
    let frame = 0;
    let release = 0;
    const glides: Animation[] = [];
    let wasUp = document.documentElement.classList.contains("keyboard-up");
    let downAt = -Infinity;

    /** The room the tray will have: where its limit is going, while that's still on its way (the keyboard ride, styles/trays.css). */
    const roomFor = () => {
      const riding = size.getAnimations().find((a) => (a as CSSTransition).transitionProperty === "max-height");
      const end = (riding?.effect as KeyframeEffect | null)?.getKeyframes().at(-1)?.maxHeight;
      return parseFloat(typeof end === "string" ? end : getComputedStyle(size).maxHeight) || Infinity;
    };
    const fit = () => {
      const room = roomFor();
      if (settled === `${room} ${box.offsetHeight}`) return;
      const movers = moving(box);
      // Where everything is to the eye right now: mid-glide if it's gliding, else where it was last laid out.
      const start = box.getBoundingClientRect();
      const before = movers.map((m) => {
        const gliding = m.getAnimations().filter((a) => a.id === GLIDE);
        if (!gliding.length) return was.get(m);
        const at = whereIs(m, start);
        for (const a of gliding) a.cancel();
        return at;
      });
      // The fewest steps that fit. Each is tried in the page itself, with nothing drawn in between.
      el.style.removeProperty("--tray-scroll-max");
      // A step that fills the tray (a long list to search, ui/CurrencyPicker.tsx): its list takes whatever
      // room the rest leaves, so the tray is as tall as it can be, and its height doesn't change as you type.
      // The rest gives way until the list shows a few rows (an iPhone SE in Safari has 271 px above the keyboard).
      const fill = showing(box)?.querySelector<HTMLElement>(".tray-fill");
      const fills = fill && room !== Infinity;
      if (fills) fill.style.height = "0px";
      let step = 0;
      for (; ; step++) {
        for (let i = 1; i <= STEPS; i++) el.classList.toggle(`tight-${i}`, i <= step);
        if ((fills ? room - box.offsetHeight >= FILL_ROWS : box.offsetHeight <= room) || step === STEPS) break;
      }
      if (fills) fill.style.height = `${Math.max(MIN_LIST, room - box.offsetHeight)}px`;
      // Still too tall: a list in it gets shorter and scrolls on its own, so the button under it stays in view.
      const list = showing(box)?.querySelector<HTMLElement>(".tray-scroll");
      if (list && box.offsetHeight > room) el.style.setProperty("--tray-scroll-max", `${Math.max(MIN_LIST, list.offsetHeight - (box.offsetHeight - room))}px`);
      settled = `${room} ${box.offsetHeight}`;
      // The keyboard has gone: the tray takes its new height at once, behind it, and only what's inside glides. Grown
      // from the bottom of the screen instead, it fell out of sight with the keyboard and came back up (iOS 27 simulator).
      // (Whatever fits in the moments after it, too: the pad comes back a render later than the room does.)
      const up = document.documentElement.classList.contains("keyboard-up");
      if (wasUp && !up) downAt = performance.now();
      wasUp = up;
      const dropped = !up && performance.now() - downAt < 500;
      const moves = dropped ? { duration: 270, easing: "cubic-bezier(0.25, 1, 0.5, 1)" } : timing();
      if (dropped) {
        size.style.transition = "none";
        size.style.height = `${box.offsetHeight}px`;
        void size.offsetHeight;
        requestAnimationFrame(() => requestAnimationFrame(() => size.style.removeProperty("transition")));
      }
      setHeight(box.offsetHeight);
      const origin = box.getBoundingClientRect();
      movers.forEach((m, i) => {
        const now = whereIs(m, origin);
        const from = before[i];
        was.set(m, now);
        if (!from || tierNow.current !== "full" || !now.height || !from.height) return;
        // From where it was to where it is: moved, and grown or shrunk about its own point (`whereIs`). Sideways too:
        // with the keyboard up, the expense's entry is a row.
        const scale = now.size && from.size ? from.size / now.size : 1;
        const [dx, dy] = [from.x - now.x, from.y - now.y];
        if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5 && Math.abs(scale - 1) < 0.01) return;
        // Only `transform`, so the compositor draws it: about the element's own origin, moved by however much more
        // that puts its point where it was. (Animating `transform-origin` too took it off the compositor, and
        // with the keyboard coming up the main thread is busy: it was all over before a frame of it was drawn.)
        const [ox, oy] = getComputedStyle(m).transformOrigin.split(" ").map(parseFloat) as [number, number];
        const [ax, ay] = [now.x - now.left, now.y - now.top];
        const [tx, ty] = [dx + (1 - scale) * (ax - ox), dy + (1 - scale) * (ay - oy)];
        const glide = m.animate([{ transform: `translate(${tx}px, ${ty}px) scale(${scale})` }, { transform: "none" }], { id: GLIDE, ...moves });
        glides.push(glide);
      });
      // Held at their start, and let go together on the next frame. Their clock would start with this frame,
      // and on a phone this frame is a long one (the keyboard, the screen drawn again, the measuring above):
      // the first frame seen had them most of the way there already (iOS 27 simulator, 2026-11-30).
      for (const glide of glides) glide.pause();
      cancelAnimationFrame(release);
      release = requestAnimationFrame(() => {
        for (const glide of glides.splice(0)) if (glide.playState === "paused") glide.play();
      });
    };
    // What's inside moves with the tray's own height: as long, on the same curve (the keyboard's, while it comes up).
    const timing = () => {
      const style = getComputedStyle(size);
      const at = style.transitionProperty.split(", ").indexOf("height");
      const pick = (list: string) => list.split(/,\s*(?![^()]*\))/)[Math.max(0, at)] ?? "";
      return { duration: parseFloat(pick(style.transitionDuration)) * 1000 || 270, easing: pick(style.transitionTimingFunction) || "cubic-bezier(0.25, 1, 0.5, 1)" };
    };
    // The room changes with the keyboard and the window; the page says so before the stylesheet has caught up.
    const later = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(fit);
    };

    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(box);
    addEventListener("resize", later);
    visualViewport?.addEventListener("resize", later);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      cancelAnimationFrame(release);
      removeEventListener("resize", later);
      visualViewport?.removeEventListener("resize", later);
    };
  }, []);

  // While a tray is up, the page behind is out of reach: for fingers, the keyboard and screen readers.
  useEffect(() => {
    if (!present) return;
    held(1);
    return () => held(-1);
  }, [present]);

  // Leaving: the stylesheet moves it away from wherever it is (also from under a finger); then it's taken out.
  useEffect(() => {
    if (present) return;
    const el = card.current!;
    el.style.transition = "";
    el.style.transform = "";
    const done = () => remove?.();
    if (el.parentElement?.hasAttribute("data-instant")) return done();
    const onEnd = (e: TransitionEvent) => e.target === el && done();
    el.addEventListener("transitionend", onEnd);
    const timer = setTimeout(done, 600);
    return () => {
      el.removeEventListener("transitionend", onEnd);
      clearTimeout(timer);
    };
  }, [present, remove]);

  // With a keyboard, closing a tray puts you back on what opened it.
  // (Noted as the tray is made: a moment later the page behind is out of reach, and the focus has left it.)
  const [opener] = useState(() => (document.activeElement && document.activeElement !== document.body ? document.activeElement : pressed));
  useEffect(() => {
    const layer = card.current?.parentElement;
    return () => {
      // Unless they've gone somewhere else meanwhile: the focus is nowhere, or still on something in the tray that's going.
      const at = document.activeElement;
      if (finePointer() && opener instanceof HTMLElement && opener.isConnected && (!at || at === document.body || layer?.contains(at))) opener.focus({ preventScroll: true });
    };
  }, [opener]);

  // A new step: what had the focus in the last one lets go of it. (Chrome gives a clicked button the focus;
  // the step it's in stays in the page a moment longer, on its way out, and Enter or Space would press
  // that button again instead of being the new step's.) Only from the old step: the new one may already
  // have given the focus to something of its own.
  const firstStep = useRef(true);
  useLayoutEffect(() => {
    if (firstStep.current) return void (firstStep.current = false);
    const at = document.activeElement;
    const body = at instanceof HTMLElement && card.current?.contains(at) ? at.closest<HTMLElement>(".tray-body") : null;
    if (body && body.dataset.step !== step) (at as HTMLElement).blur();
  }, [step]);

  // Not `autoFocus`: focusing something that is still below the screen would scroll the page to it.
  useEffect(() => inner.current?.querySelector<HTMLElement>("[data-autofocus]")?.focus({ preventScroll: true }), []);

  const place = (dy: number | undefined) => {
    const el = card.current!;
    el.style.transition = dy === undefined ? "" : "none";
    el.style.transform = dy === undefined ? "" : `translate3d(0, ${dy}px, 0)`;
  };
  const handle = {
    onPointerDown(e: PointerEvent<HTMLElement>) {
      // One finger moves the tray; buttons in its head are buttons.
      // (As a dialog in a wide window it isn't a sheet, and there's nothing to drag away.)
      if (drag.current || tier === "none" || isDialog() || (e.target as HTMLElement).closest("button")) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      drag.current = { id: e.pointerId, startY: e.clientY, dy: 0, samples: [{ y: e.clientY, t: e.timeStamp }] };
    },
    onPointerMove(e: PointerEvent<HTMLElement>) {
      const d = drag.current;
      if (!d || d.id !== e.pointerId) return;
      const raw = e.clientY - d.startY;
      // Upwards it follows ever more reluctantly instead of hitting a wall.
      d.dy = raw < 0 ? -3 * Math.sqrt(-raw) : raw;
      place(d.dy);
      d.samples.push({ y: e.clientY, t: e.timeStamp });
      while (d.samples.length > 2 && e.timeStamp - d.samples[0]!.t > VELOCITY_WINDOW_MS) d.samples.shift();
    },
    onPointerUp(e: PointerEvent<HTMLElement>) {
      const d = drag.current;
      if (!d || d.id !== e.pointerId) return;
      drag.current = null;
      const first = d.samples[0]!;
      const velocity = (e.clientY - first.y) / Math.max(1, e.timeStamp - first.t);
      if (d.dy > DISMISS_DISTANCE || (d.dy > 8 && velocity > DISMISS_FLICK)) return onClose();
      place(undefined);
    },
    onPointerCancel() {
      drag.current = null;
      place(undefined);
    },
  };

  const away = tier === "full" ? { opacity: 0, transform: "scale(0.96)" } : { opacity: 0, transform: "scale(1)" };
  const gone = tier === "full" ? { opacity: 0, transform: "scale(0.98)" } : { opacity: 0 };
  return createPortal(
    <div className="tray-layer" data-busy="" data-leaving={present ? undefined : ""}>
      <div className="tray-scrim" onClick={onClose} />
      <section ref={card} className="tray" role="dialog" aria-modal="true" aria-label={title}>
        <div className="tray-size" style={{ height }}>
          <div ref={inner} className="tray-inner">
            <header className="tray-head" {...handle}>
              <h2>
                <Morph text={title} />
              </h2>
              <button className="tray-icon" aria-label={onBack ? t("nav.back") : t("tray.close")} onClick={onBack ?? onClose}>
                {onBack ? <BackIcon size={18} /> : <CloseIcon size={16} />}
              </button>
            </header>
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.div key={step} data-step={step} className="tray-body" initial={away} animate={{ opacity: 1, transform: "scale(1)", transition: tier === "none" ? { duration: 0 } : ARRIVE }} exit={{ ...gone, transition: tier === "none" ? { duration: 0 } : LEAVE }}>
                {children}
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
      </section>
    </div>,
    document.getElementById("overlays")!,
  );
}
