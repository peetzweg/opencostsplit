import { motion, useDragControls, useIsPresent, useReducedMotion } from "motion/react";
import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { CloseIcon } from "./icons";

export { AnimatePresence as Sheets } from "motion/react";

/** The iOS sheet: no bounce, settles in under half a second, and picks up the finger's speed on release. (Values from bookblitz.) */
const SHEET_SPRING = { type: "spring", bounce: 0, duration: 0.45 } as const;
const DISMISS_DISTANCE = 140;
const DISMISS_VELOCITY = 600;

/** How many full-height sheets are up: the page behind steps back while there's one. */
let tallSheets = 0;
const pushBack = (by: number) => document.documentElement.classList.toggle("pushed-back", (tallSheets += by) > 0);

/**
 * A panel that slides up over the screen. Drag it down by its top, tap outside, or press Escape to
 * close it. Wrap whatever decides to show it in `<Sheets>` so it also gets to slide away.
 * `tall` is for a whole task (a form): nearly the full screen, with the page behind pushed back.
 */
export function Sheet({ title, onClose, children, footer, tall = false }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; tall?: boolean }) {
  const present = useIsPresent();
  const reduced = useReducedMotion();
  const controls = useDragControls();
  const ref = useRef<HTMLElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [onClose]);

  // The page comes forward again as the sheet starts to leave, not once it has gone.
  useEffect(() => {
    if (!tall || !present) return;
    pushBack(1);
    return () => void pushBack(-1);
  }, [tall, present]);

  // Not `autoFocus`: focusing something that is still below the screen would scroll the page to it.
  useEffect(() => ref.current?.querySelector<HTMLElement>("[data-autofocus]")?.focus({ preventScroll: true }), []);

  const hidden = reduced ? { opacity: 0 } : { y: "100%" };
  const shown = reduced ? { opacity: 1 } : { y: 0 };
  return createPortal(
    <div className="sheet-layer" data-busy="" data-leaving={present ? undefined : ""}>
      <motion.div className="sheet-scrim" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={SHEET_SPRING} onClick={onClose} />
      <motion.section
        ref={ref}
        className={tall ? "sheet tall" : "sheet"}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        initial={hidden}
        animate={shown}
        exit={hidden}
        transition={SHEET_SPRING}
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
        <header className="sheet-head" onPointerDown={(e) => !(e.target as HTMLElement).closest("button") && controls.start(e)}>
          <div className="grabber" />
          <h2>{title}</h2>
          <button className="sheet-close" aria-label="Close" onClick={onClose}>
            <CloseIcon size={16} />
          </button>
        </header>
        <div className="sheet-body">{children}</div>
        {footer && <footer className="sheet-foot">{footer}</footer>}
      </motion.section>
    </div>,
    document.getElementById("overlays")!,
  );
}
