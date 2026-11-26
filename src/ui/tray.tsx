import { AnimatePresence, motion, useDragControls, useIsPresent, useReducedMotion } from "motion/react";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { BackIcon, CloseIcon } from "./icons";
import { Morph } from "./type";

export { AnimatePresence as Trays } from "motion/react";

/** Coming up and going away: the iOS sheet spring, no bounce. */
const RISE = { type: "spring", bounce: 0, duration: 0.42 } as const;
/** Growing and shrinking between steps. (The curve and time of Emil Kowalski's take on Family's tray.) */
const RESIZE = { duration: 0.27, ease: [0.25, 1, 0.5, 1] } as const;
const SWAP = { duration: 0.2, ease: [0.25, 1, 0.5, 1] } as const;
const DISMISS_DISTANCE = 120;
const DISMISS_VELOCITY = 600;

let trays = 0;
const held = (by: number) => void (document.getElementById("root")!.inert = (trays += by) > 0);

/**
 * A tray: a card that floats up over the screen for one thing at a time, and changes height as that
 * thing changes (`step`), so a new step is something you see happen. The round button closes the
 * first step and goes back from later ones (`onBack`). Drag it down by its top, tap outside or press
 * Escape to dismiss. Wrap whatever decides to show it in `<Trays>` so it also gets to leave.
 */
export function Tray({ title, step = "", onClose, onBack, children }: { title: string; step?: string; onClose: () => void; onBack?: () => void; children: ReactNode }) {
  const present = useIsPresent();
  const reduced = useReducedMotion();
  const controls = useDragControls();
  const inner = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number>();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && (onBack ?? onClose)();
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

  // Not `autoFocus`: focusing something that is still below the screen would scroll the page to it.
  useEffect(() => inner.current?.querySelector<HTMLElement>("[data-autofocus]")?.focus({ preventScroll: true }), []);

  const hidden = reduced ? { opacity: 0 } : { y: "110%" };
  const shown = reduced ? { opacity: 1 } : { y: 0 };
  return createPortal(
    <div className="tray-layer" data-busy="" data-leaving={present ? undefined : ""}>
      <motion.div className="tray-scrim" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={RISE} onClick={onClose} />
      <motion.section
        className="tray"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        initial={hidden}
        animate={shown}
        exit={hidden}
        transition={RISE}
        drag={reduced ? false : "y"}
        dragControls={controls}
        dragListener={false}
        dragConstraints={{ top: 0, bottom: 0 }}
        dragElastic={{ top: 0.04, bottom: 1 }}
        // Let go short of dismissing, it goes back up without a wobble.
        dragTransition={{ bounceStiffness: 400, bounceDamping: 40 }}
        onDragEnd={(_, info) => {
          if (info.offset.y > DISMISS_DISTANCE || info.velocity.y > DISMISS_VELOCITY) onClose();
        }}
      >
        <motion.div className="tray-size" initial={false} animate={{ height: height ?? "auto" }} transition={reduced ? { duration: 0 } : RESIZE}>
          <div ref={inner} className="tray-inner">
            <header className="tray-head" onPointerDown={(e) => !(e.target as HTMLElement).closest("button") && controls.start(e)}>
              <h2>
                <Morph text={title} />
              </h2>
              <button className="tray-icon" aria-label={onBack ? "Back" : "Close"} onClick={onBack ?? onClose}>
                <AnimatePresence mode="popLayout" initial={false}>
                  <motion.span key={onBack ? "back" : "close"} initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.6 }} transition={SWAP}>
                    {onBack ? <BackIcon size={18} /> : <CloseIcon size={16} />}
                  </motion.span>
                </AnimatePresence>
              </button>
            </header>
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.div key={step} className="tray-body" initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.97 }} transition={SWAP}>
                {children}
              </motion.div>
            </AnimatePresence>
          </div>
        </motion.div>
      </motion.section>
    </div>,
    document.getElementById("overlays")!,
  );
}
