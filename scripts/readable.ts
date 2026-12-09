// Every line of text on screen, read against what's behind it: at least 4.5:1, or 3:1 when large (WCAG AA,
// what Lighthouse checks). Used by the UI suite (scripts/ui-smoke.ts) and the landing page's
// (site/scripts/check-browser.ts). The colours themselves are held to it in scripts/contrast.test.ts.
//
// What's behind a line is the page's colour with every background between it and the line laid over it, so
// a row on --fill in a tray is read as such; a picture or a gradient behind a line isn't judged. A line
// faded by its own opacity, or an ancestor's, is read faded (once it's done moving). Not read, as in WCAG: a control that's
// disabled, what's inert behind a tray, and a lone glyph that isn't a word or a figure (a "$", a "·"); in the
// app, what's covered or off screen either.
import type { Page } from "playwright-core";

// A string, not a function: the page is evaluated as written (tsx would wrap a function in a helper the page
// doesn't have).
const SCAN = (skip: string, onScreen: boolean) => `(() => {
  const skip = ${JSON.stringify(skip)};
  const onScreen = ${onScreen};
  const parse = (c) => {
    const m = c.match(/rgba?\\(([^)]+)\\)/);
    if (!m) return null;
    const [r, g, b, a = "1"] = m[1].split(/[,\\s/]+/).filter(Boolean);
    return [Number(r), Number(g), Number(b), Number(a)];
  };
  const over = (top, bottom) => [0, 1, 2].map((i) => top[i] * top[3] + bottom[i] * (1 - top[3])).concat(1);
  const lum = ([r, g, b]) => {
    const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  const ratio = (a, b) => {
    const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
    return (x + 0.05) / (y + 0.05);
  };
  const backdrop = (chain) => {
    let bg = parse(getComputedStyle(document.documentElement).backgroundColor) || [255, 255, 255, 1];
    if (bg[3] < 1) bg = over(bg, [255, 255, 255, 1]);
    for (const e of chain) {
      const s = getComputedStyle(e);
      if (s.backgroundImage !== "none") return null;
      const c = parse(s.backgroundColor);
      if (c && c[3] > 0) bg = over(c, bg);
    }
    return bg;
  };
  // What's on its way in or out is read once it's there.
  const moving = document.getAnimations().filter((a) => a.playState === "running" && a.effect && a.effect.target).map((a) => a.effect.target);
  const out = [];
  for (const el of document.querySelectorAll("body *")) {
    if (skip && el.closest(skip)) continue;
    if (el.closest("svg, [hidden], [inert], :disabled, [aria-disabled='true']")) continue;
    const text = [...el.childNodes].filter((n) => n.nodeType === 3 && n.textContent.trim()).map((n) => n.textContent.trim()).join(" ");
    if (!/[\\p{L}\\p{N}]/u.test(text)) continue;
    const s = getComputedStyle(el);
    if (s.visibility !== "visible") continue;
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) continue;
    if (onScreen) {
      if (r.bottom <= 0 || r.right <= 0 || r.top >= innerHeight || r.left >= innerWidth) continue;
      const x = Math.min(Math.max(r.left + r.width / 2, 0), innerWidth - 1);
      const y = Math.min(Math.max(r.top + r.height / 2, 0), innerHeight - 1);
      const top = document.elementFromPoint(x, y);
      if (top && top !== el && !el.contains(top) && !top.contains(el)) continue;
    }
    const chain = [];
    let faded = 1;
    for (let e = el; e; e = e.parentElement) {
      chain.unshift(e);
      faded *= Number(getComputedStyle(e).opacity);
    }
    if (faded < 0.05 || moving.some((t) => t.contains(el))) continue;
    const fg = parse(s.color);
    const bg = backdrop(chain);
    if (!fg || !bg) continue;
    fg[3] *= faded;
    const size = parseFloat(s.fontSize);
    const large = size >= 24 || (size >= 18.66 && Number(s.fontWeight) >= 700);
    const k = ratio(over(fg, bg), bg);
    if (k < (large ? 3 : 4.5)) {
      const name = el.tagName.toLowerCase() + (typeof el.className === "string" && el.className ? "." + el.className.split(" ")[0] : "");
      out.push(name + ' "' + text.slice(0, 28) + '" ' + k.toFixed(2) + ":1");
    }
  }
  return [...new Set(out)];
})()`;

type Options = {
  /** Elements not to read (a selector). */
  skip?: string;
  /** Only what's on screen and not covered (a screen of the app), or the whole page (the landing page). */
  onScreen?: boolean;
};

/** The lines too faint to read, in the colour scheme the page is in now. */
export const unreadable = (page: Page, { skip = "", onScreen = true }: Options = {}): Promise<string[]> => page.evaluate(SCAN(skip, onScreen));

/**
 * The lines too faint to read in light and in dark: the page is switched to each, with transitions held
 * still so a colour is read where it lands, and left in the scheme it was in.
 */
export async function unreadableInBoth(page: Page, options: Options = {}): Promise<{ light: string[]; dark: string[] }> {
  const wasDark = await page.evaluate("matchMedia('(prefers-color-scheme: dark)').matches");
  await page.evaluate(`(() => {
    const still = document.createElement("style");
    still.id = "__readable-still";
    still.textContent = "*, *::before, *::after { transition: none !important; }";
    document.head.append(still);
  })()`);
  const seen = { light: [] as string[], dark: [] as string[] };
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    seen[scheme] = await unreadable(page, options);
  }
  await page.emulateMedia({ colorScheme: wasDark ? "dark" : "light" });
  await page.evaluate(`document.getElementById("__readable-still")?.remove()`);
  return seen;
}
