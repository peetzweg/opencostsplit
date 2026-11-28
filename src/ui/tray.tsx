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
 * Between steps the old one is gone before the new one is there to read: a quick fade out, then the
 * new step settles in. Both at once for the same time put two layouts on top of each other.
 */
const ARRIVE = { duration: 0.22, delay: 0.07, ease: [0.25, 1, 0.5, 1] } as const;
const LEAVE = { duration: 0.09, ease: "linear" } as const;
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
const GLIDE = "tray-fit";
/** What changes size when it gives way, and so glides by scaling. */
const SCALES = ".figure, .entry-thing, h2";
type Box = { top: number; height: number };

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
      if (e.key !== "Escape") return;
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

    const fit = () => {
      const room = parseFloat(getComputedStyle(size).maxHeight) || Infinity;
      if (settled === `${room} ${box.offsetHeight}`) return;
      const movers = moving(box);
      // Where everything is to the eye right now: mid-glide if it's gliding, else where it was last laid out.
      const top = box.getBoundingClientRect().top;
      const before = movers.map((m) => {
        const gliding = m.getAnimations().filter((a) => a.id === GLIDE);
        if (!gliding.length) return was.get(m);
        const r = m.getBoundingClientRect();
        for (const a of gliding) a.cancel();
        return { top: r.top - top, height: r.height };
      });
      // The fewest steps that fit. Each is tried in the page itself, with nothing drawn in between.
      el.style.removeProperty("--tray-scroll-max");
      let step = 0;
      for (; ; step++) {
        for (let i = 1; i <= STEPS; i++) el.classList.toggle(`tight-${i}`, i <= step);
        if (box.offsetHeight <= room || step === STEPS) break;
      }
      // Still too tall: a list in it gets shorter and scrolls on its own, so the button under it stays in view.
      const list = showing(box)?.querySelector<HTMLElement>(".tray-scroll");
      if (list && box.offsetHeight > room) el.style.setProperty("--tray-scroll-max", `${Math.max(MIN_LIST, list.offsetHeight - (box.offsetHeight - room))}px`);
      settled = `${room} ${box.offsetHeight}`;
      setHeight(box.offsetHeight);
      const origin = box.getBoundingClientRect().top;
      movers.forEach((m, i) => {
        const r = m.getBoundingClientRect();
        const now = { top: r.top - origin, height: r.height };
        const from = before[i];
        was.set(m, now);
        if (!from || tierNow.current !== "full" || !now.height || !from.height) return;
        // A figure or a title changes size about its middle; everything else just moves.
        const scales = m.matches(SCALES);
        const scale = scales ? from.height / now.height : 1;
        const dy = scales ? from.top + from.height / 2 - (now.top + now.height / 2) : from.top - now.top;
        if (Math.abs(dy) < 0.5 && Math.abs(scale - 1) < 0.01) return;
        m.animate([{ transform: `translateY(${dy}px) scale(${scale})` }, { transform: "none" }], { id: GLIDE, duration: 270, easing: "cubic-bezier(0.25, 1, 0.5, 1)" });
      });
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

  const away = tier === "full" ? { opacity: 0, transform: "scale(0.97)" } : { opacity: 0, transform: "scale(1)" };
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
              <motion.div key={step} data-step={step} className="tray-body" initial={away} animate={{ opacity: 1, transform: "scale(1)", transition: tier === "none" ? { duration: 0 } : ARRIVE }} exit={{ opacity: 0, transition: tier === "none" ? { duration: 0 } : LEAVE }}>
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
