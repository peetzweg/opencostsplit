import { AnimatePresence, motion, usePresence } from "motion/react";
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { t } from "../i18n";
import { useTier } from "../tier";
import { finePointer, isDialog } from "../wide";
import { BackIcon, CloseIcon } from "./icons";
import { Morph } from "./type";

export { AnimatePresence as Trays } from "motion/react";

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
 * Coming up, going away, following the finger and changing height are all CSS (styles.css): the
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

  // The card is as tall as what's in it; when that changes, it follows.
  useLayoutEffect(() => {
    const el = inner.current!;
    setHeight(el.offsetHeight);
    const observer = new ResizeObserver(() => setHeight(el.offsetHeight));
    observer.observe(el);
    return () => observer.disconnect();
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
              <motion.div key={step} className="tray-body" initial={away} animate={{ opacity: 1, transform: "scale(1)", transition: tier === "none" ? { duration: 0 } : ARRIVE }} exit={{ opacity: 0, transition: tier === "none" ? { duration: 0 } : LEAVE }}>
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
