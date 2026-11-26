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
 * was, and a sheet has to move up by this much to keep its button in view.
 */
function keyboard() {
  const vv = visualViewport;
  const covered = vv ? Math.max(0, innerHeight - vv.height - vv.offsetTop) : 0;
  const up = covered > 80;
  document.documentElement.style.setProperty("--keyboard", `${up ? Math.round(covered) : 0}px`);
  document.documentElement.classList.toggle("keyboard-up", up);
}
keyboard();
visualViewport?.addEventListener("resize", keyboard);
visualViewport?.addEventListener("scroll", keyboard);
