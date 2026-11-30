// The system's bars are the page's: installed, the strip under the clock and the one behind the gesture
// handle take the page's colour in light and dark, and nothing the app draws hides behind either.
// Handbook pwa/android-standalone.md and pwa/ios-standalone.md; the UI suite checks the built manifests.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { THEME } from "../app.config";
import { ICONS } from "../icons.config";
import { webManifest } from "../manifest.config";

const ROOT = join(import.meta.dirname, "..");
const read = (path: string) => readFileSync(join(ROOT, path), "utf8");
/** The declarations of the first rule with exactly this selector. */
const rule = (css: string, selector: string) => {
  const at = css.search(new RegExp(`(^|[\\n}])\\s*${selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\{`));
  assert.ok(at >= 0, `no rule for ${selector}`);
  const open = css.indexOf("{", at) + 1;
  return css.slice(open, css.indexOf("}", open));
};

test("no manifest has a theme_color: Chrome on Android paints the navigation bar with it, the same in light and dark", () => {
  for (const id of ICONS) {
    const manifest = webManifest(id) as Record<string, unknown>;
    assert.equal(manifest.theme_color, undefined, `${id}: a theme_color is the colour of the bar behind the gesture handle, in light and in dark`);
    assert.equal(manifest.background_color, THEME.light, `${id}: the launch screen is the light page`);
    assert.equal(manifest.display, "standalone", id);
  }
});

test("the page tells the browser its own colours, light and dark, before anything has loaded", () => {
  const html = read("index.html");
  assert.match(html, /<meta name="viewport" content="[^"]*viewport-fit=cover[^"]*"/, "viewport-fit=cover: where the system lets the page reach the edges, it does");
  assert.match(html, /<meta name="theme-color" media="\(prefers-color-scheme: light\)" content="%THEME_LIGHT%"/);
  assert.match(html, /<meta name="theme-color" media="\(prefers-color-scheme: dark\)" content="%THEME_DARK%"/);
  assert.match(html, /html \{ background: %THEME_LIGHT%; \}/);
  assert.match(html, /@media \(prefers-color-scheme: dark\) \{ html \{ background: %THEME_DARK%; \} \}/);
  const tokens = read("src/styles/tokens.css");
  assert.match(rule(tokens, ":root"), new RegExp(`--bg: ${THEME.light};`), "the light page is THEME.light");
  assert.match(tokens.slice(tokens.indexOf("@media (prefers-color-scheme: dark)")), new RegExp(`--bg: ${THEME.dark};`), "the dark page is THEME.dark");
});

test("what sits at the bottom keeps clear of the gesture handle: the bottom safe area is padding everywhere", () => {
  assert.match(read("src/styles/tokens.css"), /--safe-bottom: env\(safe-area-inset-bottom, 0px\);/);
  const screen = read("src/styles/screen.css");
  for (const selector of [".scroll", ".scroll[data-dock]", ".dock"]) assert.match(rule(screen, selector), /padding[^;]*var\(--safe-bottom\)/, `${selector}: its last row or button sits above the handle`);
  assert.match(rule(read("src/styles/trays.css"), ".tray-layer"), /padding[^;]*var\(--safe-bottom\)/, "a tray sits above the handle");
});
