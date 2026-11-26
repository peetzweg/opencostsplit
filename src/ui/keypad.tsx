import { useIsPresent } from "motion/react";
import { useEffect, useRef } from "react";
import { BackspaceIcon } from "./icons";
import { decimalMark, t } from "../i18n";

export type Key = "0" | "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9" | "." | "back";

/** What a key does to an amount being typed ("12.5"): never more decimals than the currency has, never a second mark. */
export function press(text: string, key: Key, decimals: number): string {
  if (key === "back") return text.slice(0, -1);
  const [whole = "", fraction] = text.split(".");
  if (key === ".") return decimals === 0 || fraction !== undefined ? text : `${whole || "0"}.`;
  if (fraction !== undefined) return fraction.length >= decimals ? text : text + key;
  if (whole === "0") return key;
  return whole.length >= 7 ? text : text + key;
}

/**
 * The app's own number pad, in place of the system keyboard: always there, the same on every phone,
 * and the amount above it never jumps. A key answers the moment it's touched, not on release. A real
 * keyboard types into it as well: digits, either decimal mark, backspace, and a pasted amount
 * (`onPaste`). The key on screen gives as its key on the keyboard goes down, so it's plain where the
 * typing went.
 */
export function Keypad({ onKey, onPaste, decimals }: { onKey: (key: Key) => void; onPaste?: (text: string) => void; decimals: number }) {
  const pad = useRef<HTMLDivElement>(null);
  // A step that's on its way out of the tray is still in the page for a moment, pad and all, next to the
  // step that's arriving. Only the pad that's staying listens: a key typed in that moment goes in once.
  const present = useIsPresent();
  useEffect(() => {
    if (!present) return;
    const elsewhere = (e: Event) => e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || e.target instanceof HTMLTextAreaElement;
    const onDown = (e: KeyboardEvent) => {
      if (elsewhere(e) || e.metaKey || e.ctrlKey || e.altKey) return;
      const key = e.key === "Backspace" ? "back" : e.key === "," || e.key === "." ? "." : /^\d$/.test(e.key) ? (e.key as Key) : undefined;
      if (!key) return;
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
  }, [onKey, onPaste, present]);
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
