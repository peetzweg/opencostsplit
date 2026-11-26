import { createStore, useStore } from "./store";

/** Whether the software keyboard is up, for what has to make room for it. */
const keyboardState = createStore({ up: false });
export const useKeyboardUp = () => useStore(keyboardState, (s) => s.up);

/**
 * Installed on an iPhone, the app should fill the screen edge to edge. iOS doesn't always agree: with a
 * translucent status bar the viewport (and, on some versions, the viewport units too) can come out
 * shorter than the screen, leaving an empty strip at the bottom. Installed and full screen, the
 * screen's own height is the one number that's always right, so the app takes that. (From otomo.)
 */
export const standalone = matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

function fit() {
  const root = document.documentElement;
  const portrait = matchMedia("(orientation: portrait)").matches;
  const [short, long] = [Math.min(screen.width, screen.height), Math.max(screen.width, screen.height)];
  // Only when the app has the whole screen: an iPad window in split view is narrower than the screen.
  const fullScreen = Math.abs(innerWidth - (portrait ? short : long)) <= 2;
  // With the keyboard up the visible part is shorter than the screen, and the form has to fit above it.
  const keyboard = (visualViewport?.height ?? innerHeight) < innerHeight - 80;
  if (!standalone || !fullScreen || keyboard) return root.style.removeProperty("--app-height");
  root.style.setProperty("--app-height", `${Math.max(innerHeight, portrait ? long : short)}px`);
}

document.documentElement.classList.toggle("standalone", standalone);
fit();
addEventListener("resize", fit);
visualViewport?.addEventListener("resize", fit);
screen.orientation?.addEventListener("change", fit);

/**
 * How much of the bottom of the page the keyboard covers. Where the browser resizes the page for the
 * keyboard (Android, per the viewport meta tag) that's nothing; on iOS the page stays as tall as it
 * was, and a tray has to move up by this much to keep its button in view.
 */
function keyboard() {
  const root = document.documentElement;
  const vv = visualViewport;
  const covered = vv ? Math.max(0, innerHeight - vv.height - vv.offsetTop) : 0;
  const up = Boolean(vv) && covered > 80;
  root.classList.toggle("keyboard-up", up);
  if (keyboardState.get().up !== up) keyboardState.set({ up });
  root.style.setProperty("--keyboard", `${up ? Math.round(covered) : 0}px`);
  if (!up || !vv) {
    root.style.removeProperty("--overlay-top");
    root.style.removeProperty("--overlay-height");
    return;
  }
  // What floats over the page (trays, toasts) is laid out in exactly the part that can be seen, as the
  // visual viewport reports it. Not "the page's height minus the keyboard": in Safari the page's own
  // height changes when the keyboard comes up (the toolbar folds away), and a tray placed by that sum
  // ends up with its button under the bar above the keyboard. (Seen in the iOS 26 simulator.) iOS may
  // also pan the page to bring the field into view; the top follows that.
  root.style.setProperty("--overlay-top", `${Math.round(vv.offsetTop)}px`);
  root.style.setProperty("--overlay-height", `${Math.round(vv.height)}px`);
}

keyboard();
visualViewport?.addEventListener("resize", keyboard);
visualViewport?.addEventListener("scroll", keyboard);
addEventListener("resize", keyboard);
