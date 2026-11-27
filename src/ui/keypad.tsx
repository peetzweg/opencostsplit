import { useIsPresent } from "motion/react";
import { useEffect, useRef } from "react";
import { BackspaceIcon } from "./icons";
import { decimalMark, t } from "../i18n";
import { padKey, type Key } from "./pad";

export { padKey, press, type Key } from "./pad";

/**
 * The app's own number pad, in place of the system keyboard: always there, the same on every phone,
 * and the amount above it never jumps. A key answers the moment it's touched, not on release.
 *
 * A real keyboard types into it as well, wherever the pad is (handbook pwa/keyboard.md): digits, the
 * number pad's digits, either decimal mark, Backspace and Delete, and a pasted amount (`onPaste`). The
 * key on screen gives as its key on the keyboard goes down, so it's plain where the typing went. Those
 * keys are the pad's and nothing else's: Safari doesn't go back a page on Backspace.
 *
 * The keys on screen never take the focus. Clicked with a mouse, Chrome would leave it on the key, and
 * Enter or Space would then press that key a second time instead of being the tray's button. With a
 * keyboard there's no need to Tab through twelve keys: the keyboard has them all.
 */
export function Keypad({ onKey, onPaste, decimals }: { onKey: (key: Key) => void; onPaste?: (text: string) => void; decimals: number }) {
  const pad = useRef<HTMLDivElement>(null);
  // A step that's on its way out of the tray is still in the page for a moment, pad and all, next to the
  // step that's arriving. Only the pad that's staying listens: a key typed in that moment goes in once.
  const present = useIsPresent();
  useEffect(() => {
    if (!present) return;
    const elsewhere = (e: Event) => e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || e.target instanceof HTMLTextAreaElement || (e.target instanceof HTMLElement && e.target.isContentEditable);
    const onDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || elsewhere(e) || e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return;
      const key = padKey(e);
      if (!key || (key === "." && decimals === 0)) return;
      e.preventDefault();
      onKey(key);
      const button = pad.current?.querySelector<HTMLElement>(`[data-key="${key}"]`);
      if (!button) return;
      button.dataset.pressed = "";
      setTimeout(() => delete button.dataset.pressed, 110);
    };
    const onPasted = (e: ClipboardEvent) => {
      const text = e.clipboardData?.getData("text");
      if (elsewhere(e) || !text || !onPaste) return;
      e.preventDefault();
      onPaste(text);
    };
    addEventListener("keydown", onDown);
    addEventListener("paste", onPasted);
    return () => {
      removeEventListener("keydown", onDown);
      removeEventListener("paste", onPasted);
    };
  }, [onKey, onPaste, present, decimals]);
  const keys: (Key | undefined)[] = ["1", "2", "3", "4", "5", "6", "7", "8", "9", decimals > 0 ? "." : undefined, "0", "back"];
  return (
    <div className="keypad" ref={pad} data-gone={present ? undefined : ""}>
      {keys.map((key, i) =>
        key ? (
          <button
            type="button"
            key={key}
            className="key"
            data-key={key}
            // Out of the Tab order, and a click doesn't give it the focus (see above). A screen reader still presses it.
            tabIndex={-1}
            onMouseDown={(e) => e.preventDefault()}
            aria-label={key === "back" ? t("keypad.backspace") : key === "." ? t("keypad.decimal") : undefined}
            // Touch and mouse: on the way down. (A click with no pointer behind it is a screen reader or a keyboard.)
            onPointerDown={() => onKey(key)}
            onClick={(e) => e.detail === 0 && onKey(key)}
          >
            {key === "back" ? <BackspaceIcon /> : key === "." ? decimalMark() : key}
          </button>
        ) : (
          <span key={i} />
        ),
      )}
    </div>
  );
}
