/**
 * Android, installed: the status bar is the colour of what's under it.
 *
 * Chrome on Android draws an installed app below its status bar and above its navigation bar, in bars of
 * their own, unless it lets the app reach the edges (viewport-fit=cover; only behind the
 * WebAppShortEdgesCutoutMode experiment so far). The status bar takes the page's theme-color meta, live;
 * the navigation bar takes the manifest's theme_color, baked in at install, so the manifest has none and
 * that bar is the system's own light or dark (manifest.config.ts). On iOS the page reaches under the
 * clock (black-translucent) and the scrim dims the strip by itself; here the bar has to be told.
 *
 * So the meta for the current scheme says, every frame something over the top edge is moving, the colour
 * that is on screen there: the page, then each layer over it (a tray's scrim, the handover's cover) at
 * its colour and its opacity as drawn this frame. The bar fades with the scrim instead of jumping when
 * the tray is asked for. Only installed, only on Android: in a tab the theme colour is the browser's own
 * toolbar, which a tray doesn't cover, and on a computer the title bar, which neither does.
 *
 * Handbook pwa/android-standalone.md. Checked by the UI suite (a tray, the handover, light and dark).
 */

import { standalone } from "./viewport";

/** What draws over the top edge of the screen, in the order it's painted. */
const LAYERS = ".tray-scrim, .handover";

type Rgba = [number, number, number, number];

const parse = (css: string): Rgba | undefined => {
  const m = css.match(/rgba?\(([^)]+)\)/);
  if (!m) return;
  const [r = 0, g = 0, b = 0, a = 1] = m[1]!.split(/[\s,/]+/).filter(Boolean).map(Number);
  return [r, g, b, a];
};
const hex = (c: Rgba) => "#" + c.slice(0, 3).map((n) => Math.round(n).toString(16).padStart(2, "0")).join("");
/** A layer's own colour: its background colour, or the colour of a flat gradient (the scrim is one, see trays.css). */
const colourOf = (style: CSSStyleDeclaration) => {
  const plain = parse(style.backgroundColor);
  return plain && plain[3] > 0 ? plain : parse(style.backgroundImage);
};

/** The colour at the top edge: `page`, with every layer over it at its opacity this frame. */
export function topColour(page: string, layers: Iterable<Element> = document.querySelectorAll(LAYERS)): string {
  const c = parse(page) ?? hexToRgba(page);
  for (const el of layers) {
    const style = getComputedStyle(el);
    const layer = colourOf(style);
    if (!layer || style.display === "none" || style.visibility === "hidden") continue;
    const a = layer[3] * Number(style.opacity);
    for (let i = 0; i < 3; i++) c[i] = c[i]! * (1 - a) + layer[i]! * a;
  }
  return hex(c);
}

function hexToRgba(h: string): Rgba {
  const n = parseInt(h.replace("#", "").padEnd(6, "0").slice(0, 6), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255, 1];
}

const android = /Android/i.test(navigator.userAgent);
const metas = [...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')].map((meta) => ({ meta, page: meta.content, query: matchMedia(meta.media || "all") }));

/** Tell the bar what's under it now; keep at it every frame while something over the top edge is moving. */
let frame = 0;
function paint() {
  frame = 0;
  const on = android && standalone;
  const layers = on ? [...document.querySelectorAll(LAYERS)] : [];
  for (const { meta, page, query } of metas) {
    const colour = on && query.matches ? topColour(page, layers) : page;
    if (meta.content !== colour) meta.content = colour;
  }
  if (layers.some((el) => el.getAnimations().some((a) => a.playState === "running"))) frame = requestAnimationFrame(paint);
}
const schedule = () => {
  if (!frame) frame = requestAnimationFrame(paint);
};

if (android && metas.length) {
  // A tray comes, starts to leave or goes (#overlays); the handover's cover is laid on (body); any fade
  // starts; the scheme changes.
  const watch = new MutationObserver(schedule);
  const overlays = document.getElementById("overlays");
  if (overlays) watch.observe(overlays, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-leaving", "data-instant"] });
  watch.observe(document.body, { childList: true });
  for (const { query } of metas) query.addEventListener("change", schedule);
  document.addEventListener("transitionstart", schedule, true);
  schedule();
}
