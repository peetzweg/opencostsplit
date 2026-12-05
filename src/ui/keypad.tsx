import { useIsPresent } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { BackspaceIcon } from "./icons";
import { decimalMark, t } from "../i18n";
import { padKey, type Key } from "./pad";
import { finePointer } from "../platform/wide";

export { padKey, press, type Key } from "./pad";

/**
 * The app's own number pad, in place of the system keyboard: always there, the same on every phone,
 * and the amount above it never jumps. A key answers the moment it's touched, not on release.
 *
 * A real keyboard types into it as well, wherever the pad is: digits, the
 * number pad's digits, either decimal mark, Backspace and Delete, and a pasted amount (`onPaste`). The
 * key on screen gives as its key on the keyboard goes down, so it's plain where the typing went. Those
 * keys are the pad's and nothing else's: Safari doesn't go back a page on Backspace.
 *
 * The keys on screen never take the focus. Clicked with a mouse, Chrome would leave it on the key, and
 * Enter or Space would then press that key a second time instead of being the tray's button. With a
 * keyboard there's no need to Tab through twelve keys: the keyboard has them all.
 *
 * With a mouse, the focus waits in a field of the pad's own that can't be seen (`.pad-field`), not on
 * the page: a browser extension that drives the page from the keyboard (Vimium and its kind) takes
 * every key typed with the focus nowhere, and the digits never reached the pad. In a text field it lets
 * them be. After a click anywhere that isn't another field, the focus goes back there. Not on a phone,
 * where a field with the focus would bring up the keyboard the pad is there to replace.
 */
export function Keypad({ onKey, onPaste, decimals, value = "" }: { onKey: (key: Key) => void; onPaste?: (text: string) => void; decimals: number; value?: string }) {
  const pad = useRef<HTMLDivElement>(null);
  // A step that's on its way out of the tray is still in the page for a moment, pad and all, next to the
  // step that's arriving. Only the pad that's staying listens: a key typed in that moment goes in once.
  const present = useIsPresent();
  const field = useRef<HTMLInputElement>(null);
  const [fine] = useState(finePointer);
  useEffect(() => {
    if (!present || !fine) return;
    const take = () => {
      const el = field.current;
      if (!el?.isConnected || el.closest("[inert], [data-leaving], [data-gone]") || typingIn(document.activeElement)) return;
      el.focus({ preventScroll: true });
    };
    // A click that moves the tray on a step leaves this pad on its way out: a moment later it mustn't take the focus back.
    const timers = new Set<ReturnType<typeof setTimeout>>();
    const later = () => {
      const timer = setTimeout(() => (timers.delete(timer), take()));
      timers.add(timer);
    };
    take();
    // A click on nothing in particular lets go of the focus as the button goes down: it's back at once.
    // A click on something that takes the focus (a button) has it back once the click has done its work.
    const onOut = (e: FocusEvent) => e.relatedTarget === null && later();
    const onUp = (e: PointerEvent) => e.pointerType !== "touch" && later();
    const el = field.current;
    el?.addEventListener("focusout", onOut);
    addEventListener("pointerup", onUp, true);
    return () => {
      el?.removeEventListener("focusout", onOut);
      removeEventListener("pointerup", onUp, true);
      timers.forEach(clearTimeout);
    };
  }, [present, fine]);
  useEffect(() => {
    if (!present) return;
    const elsewhere = (e: Event) => e.target !== field.current && typingIn(e.target);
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
  const composed = (text: string) => {
    for (const c of text.normalize("NFKC")) {
      const key = /^\d$/.test(c) ? (c as Key) : c === "." || c === "," ? "." : undefined;
      if (key && !(key === "." && decimals === 0)) onKey(key);
    }
  };
  const keys: (Key | undefined)[] = ["1", "2", "3", "4", "5", "6", "7", "8", "9", decimals > 0 ? "." : undefined, "0", "back"];
  return (
    <div className="keypad" ref={pad} data-gone={present ? undefined : ""}>
      {/* Its value is the amount as typed, so a screen reader landing in it reads what's there, not "blank". */}
      {/* With an input method on (Japanese, Chinese), a digit starts a composition and never comes as a key: what it
          comes to is typed when it's done, full-width digits as digits. */}
      {fine && <input ref={field} className="pad-field" value={value} onChange={() => {}} onCompositionEnd={(e) => composed(e.data)} inputMode="none" tabIndex={-1} aria-label={t("keypad.field")} autoComplete="off" />}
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

/** Whether this is somewhere text is typed (a field, a menu, an editable block): its keys are its own. */
const typingIn = (el: EventTarget | null) => el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement || (el instanceof HTMLElement && el.isContentEditable);
