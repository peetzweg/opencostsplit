import { createStore, useStore } from "./store";

/** Whether the software keyboard is up, for what has to make room for it. */
const keyboardState = createStore({ up: false });
export const useKeyboardUp = () => useStore(keyboardState, (s) => s.up);

export const standalone = matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

const root = document.documentElement;
const vv = window.visualViewport;

/** The inset at the top that the app has to keep clear of itself: only there when the page reaches under the status bar. */
const inset = document.createElement("div");
inset.style.cssText = "position:fixed;top:0;left:0;width:0;height:env(safe-area-inset-top,0px);visibility:hidden;pointer-events:none";
root.appendChild(inset);

/**
 * Installed on an iPhone, the app fills the screen edge to edge (the status bar is translucent, see
 * index.html). iOS doesn't always agree: the viewport (and, on some versions, the viewport units too)
 * can come out shorter than the screen, leaving an empty strip at the bottom. Installed and edge to
 * edge, the screen's own height is the one number that's always right, so the app takes that.
 *
 * Only then. Where iOS keeps the status bar to itself and starts the page below it (the "default" bar
 * style: a copy installed before round 6 may keep it, and older systems have it, see index.html), the
 * page is shorter than the screen by that bar, and the screen's height would put the bottom of the app,
 * with its button, off the screen. There the page's own height is the right one.
 */
function fit() {
  const portrait = matchMedia("(orientation: portrait)").matches;
  const [short, long] = [Math.min(screen.width, screen.height), Math.max(screen.width, screen.height)];
  const whole = portrait ? long : short;
  // Only when the app has the whole screen: an iPad window in split view is narrower than the screen.
  const fullWidth = Math.abs(innerWidth - (portrait ? short : long)) <= 2;
  // Under the status bar (there's an inset to keep clear of), or simply as tall as the screen.
  const edgeToEdge = inset.offsetHeight > 0 || innerHeight >= whole - 2;
  // With the keyboard up iOS reports a shorter page. The app behind the tray keeps the height it had.
  if (keyboardState.get().up) return;
  if (!standalone || !fullWidth || !edgeToEdge) return root.style.removeProperty("--app-height");
  root.style.setProperty("--app-height", `${Math.max(innerHeight, whole)}px`);
}

const typing = () => {
  const el = document.activeElement;
  // (Not the number pad's own field, where the focus waits with a mouse: it brings up no keyboard. ui/keypad.tsx.)
  return el instanceof HTMLElement && (el.isContentEditable || el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && el.inputMode !== "none" && !["date", "checkbox", "radio", "button", "submit", "range", "file", "color"].includes(el.type)));
};

/** The visible height with no keyboard, and the width it was measured at (a turned phone starts over). */
let clear = vv?.height ?? innerHeight;
let width = innerWidth;

/**
 * Is the keyboard up, and where is the part of the page that can still be seen?
 *
 * The keyboard is up when a field has the caret and the visible area is clearly shorter than it was
 * without one. Not "the page's height minus the visible height": installed, iOS shrinks the page's own
 * height as well and scrolls it, and that sum comes to nothing with the keyboard plainly there.
 * (Seen in the iOS 26 simulator: 689 - 471 - 185.) Once up, it's up until the visible area is back.
 */
function keyboard() {
  if (!vv) return;
  const was = keyboardState.get().up;
  const focused = typing();
  if (innerWidth !== width) [width, clear] = [innerWidth, vv.height];
  else if (!focused && !was) clear = vv.height;
  else clear = Math.max(clear, vv.height);
  const up = navigator.maxTouchPoints > 0 && vv.height < clear - 80 && (focused || was);
  root.classList.toggle("keyboard-up", up);
  if (up) {
    // What floats over the page (trays, toasts) is laid out in exactly the part that can be seen, as the
    // visual viewport reports it: above the keyboard, the bar over it, and Safari's own. iOS may also
    // pan the page to bring the field into view; the top follows that.
    root.style.setProperty("--overlay-top", `${Math.round(vv.offsetTop)}px`);
    root.style.setProperty("--overlay-height", `${Math.round(vv.height)}px`);
  } else {
    root.style.removeProperty("--overlay-top");
    root.style.removeProperty("--overlay-height");
  }
  if (was !== up) keyboardState.set({ up });
  fit();
}

root.classList.toggle("standalone", standalone);
keyboard();
fit();
addEventListener("resize", keyboard);
vv?.addEventListener("resize", keyboard);
vv?.addEventListener("scroll", keyboard);
screen.orientation?.addEventListener("change", keyboard);
addEventListener("focusin", keyboard);
// The field let go: the keyboard is on its way down, and the visible area says so in a moment. If it
// never does (it has been known to come back a few points short), the keyboard is taken to be gone.
let gone: ReturnType<typeof setTimeout> | undefined;
addEventListener("focusout", () => {
  clearTimeout(gone);
  gone = setTimeout(() => {
    if (typing() || !vv) return;
    clear = vv.height;
    keyboard();
  }, 1000);
});
