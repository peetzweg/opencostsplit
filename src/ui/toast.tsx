import { createPortal } from "react-dom";
import { createStore, useStore } from "../platform/store";

const toasts = createStore<{ text?: string; id: number; leaving: boolean }>({ id: 0, leaving: false });
let timer: ReturnType<typeof setTimeout> | undefined;

/** A short word at the top of the screen that something worked (or didn't). A new one replaces the old. */
export function toast(text: string, ms = 1800) {
  clearTimeout(timer);
  toasts.set({ text, id: toasts.get().id + 1, leaving: false });
  timer = setTimeout(() => {
    toasts.set({ leaving: true });
    timer = setTimeout(() => toasts.set({ text: undefined, leaving: false }), 220);
  }, ms);
}

export function Toaster() {
  const text = useStore(toasts, (s) => s.text);
  const leaving = useStore(toasts, (s) => s.leaving);
  if (!text) return null;
  return createPortal(
    <div className="toast" role="status" data-leaving={leaving || undefined}>
      {text}
    </div>,
    document.getElementById("overlays")!,
  );
}
