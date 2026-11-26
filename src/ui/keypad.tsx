import { useEffect } from "react";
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
 * keyboard works too.
 */
export function Keypad({ onKey, decimals }: { onKey: (key: Key) => void; decimals: number }) {
  useEffect(() => {
    const onDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.metaKey || e.ctrlKey) return;
      const key = e.key === "Backspace" ? "back" : e.key === "," || e.key === "." ? "." : /^\d$/.test(e.key) ? (e.key as Key) : undefined;
      if (key) onKey(key);
    };
    addEventListener("keydown", onDown);
    return () => removeEventListener("keydown", onDown);
  }, [onKey]);
  const keys: (Key | undefined)[] = ["1", "2", "3", "4", "5", "6", "7", "8", "9", decimals > 0 ? "." : undefined, "0", "back"];
  return (
    <div className="keypad">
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
