// Every colour text is set in is readable on every surface it sits on, light and dark (src/styles/tokens.css):
// text of any size at least 4.5:1 (WCAG AA), the faint marks that aren't text at least 3:1 (WCAG's minimum
// for a control's parts). The UI suite reads every line on screen as well (scripts/ui-smoke.ts, `readable`).
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

const ROOT = join(import.meta.dirname, "..");
const read = (path: string) => readFileSync(join(ROOT, path), "utf8");

type RGB = [number, number, number];
type Paint = { rgb: RGB; a: number };

/** `#rrggbb`, `#rgb` or `rgba(r, g, b, a)`. */
const paint = (value: string): Paint => {
  const v = value.trim();
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(v);
  if (hex) {
    const h = hex[1]!.length === 3 ? [...hex[1]!].map((c) => c + c).join("") : hex[1]!;
    return { rgb: [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as RGB, a: 1 };
  }
  const rgba = /^rgba?\(([^)]+)\)$/.exec(v);
  assert.ok(rgba, `not a colour: ${v}`);
  const [r, g, b, a = 1] = rgba[1]!.split(",").map(Number);
  return { rgb: [r!, g!, b!], a: a! };
};
const over = (top: Paint, under: RGB): RGB => top.rgb.map((c, i) => c * top.a + under[i]! * (1 - top.a)) as RGB;
const luminance = (rgb: RGB) => {
  const [r, g, b] = rgb.map((v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
const ratio = (a: RGB, b: RGB) => {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p) as [number, number];
  return (x + 0.05) / (y + 0.05);
};

/** The custom properties of a block's own declarations (nested blocks left out). */
const props = (block: string) =>
  Object.fromEntries([...block.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1]!, m[2]!.trim()]));
const tokens = read("src/styles/tokens.css");
const light = props(/:root\s*\{([\s\S]*?)\n\}/.exec(tokens)![1]!);
const dark = { ...light, ...props(/prefers-color-scheme:\s*dark\)\s*\{\s*:root\s*\{([\s\S]*?)\n {2}\}/.exec(tokens)![1]!) };
const schemes = { light, dark };

/** Where text sits: the page, a tray, --fill on either (a row, a field, a card), --fill-2 on the page (a mouse over a button). */
const surfaces = (t: Record<string, string>): Record<string, RGB> => {
  const page = paint(t["--bg"]!).rgb;
  const tray = paint(t["--tray"]!).rgb;
  return {
    page,
    tray,
    "--fill on the page": over(paint(t["--fill"]!), page),
    "--fill in a tray": over(paint(t["--fill"]!), tray),
    "--fill-2 on the page": over(paint(t["--fill-2"]!), page),
  };
};

for (const [scheme, t] of Object.entries(schemes)) {
  test(`${scheme}: text is at least 4.5:1 on every surface, the faint marks 3:1`, () => {
    for (const [token, least] of [["--label", 7], ["--label-2", 4.5], ["--bad", 4.5], ["--owe", 4.5], ["--owed", 4.5], ["--label-3", 3]] as const) {
      for (const [where, under] of Object.entries(surfaces(t))) {
        const k = ratio(over(paint(t[token]!), under), under);
        assert.ok(k >= least, `${token} on ${where}: ${k.toFixed(2)}:1, less than ${least}:1`);
      }
    }
  });

  test(`${scheme}: a button's text on its colour, black or red, is at least 4.5:1`, () => {
    // .button.primary and .button.danger: the page's colour on --label, and on --bad.
    const text = paint(t["--bg"]!).rgb;
    for (const token of ["--label", "--bad"]) {
      const k = ratio(text, paint(t[token]!).rgb);
      assert.ok(k >= 4.5, `--bg on ${token}: ${k.toFixed(2)}:1`);
    }
  });
}

/** Every stylesheet: the app's, then the landing page's. */
const sheets = [...readdirSync(join(ROOT, "src/styles")).filter((f) => f.endsWith(".css")).map((f) => `src/styles/${f}`), "site/src/styles.css"].map(
  (file) => [file, read(file)] as const,
);

test("a button's text is the page's colour: white on red in light, black on the lighter red of dark", () => {
  const buttons = read("src/styles/buttons.css");
  assert.match(buttons, /\.button\.danger\s*\{[^}]*color:\s*var\(--bg\)/);
});

test("a mouse over the black button leaves it black (round 7 had it turn red)", () => {
  const arriving = read("src/styles/arriving.css");
  for (const m of arriving.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (m[1]!.includes(".button.primary:hover")) assert.doesNotMatch(m[2]!, /--bad/, `${m[1]!.trim()}: ${m[2]!.trim()}`);
  }
});

test("--label-3 colours marks and large figures, never small text", () => {
  // Each one is a glyph that isn't read as a word, or a figure set large (3:1 is WCAG's minimum for both).
  const allowed = new Set([
    ".row-link > .icon:last-child", // a chevron
    ".form-choice-arrow", // a chevron
    ".hint-close", // an ×
    ".day-cell:disabled", // a day that can't be chosen
    ".typed-sign", // the sign in front of an amount being typed, 64 px
    ".typed[data-empty] number-flow-react", // the 0 of an amount not typed yet, 64 px
    ".term i", // the terminal's "$"
    ".prompt", // the "$" in front of brew
  ]);
  const found: string[] = [];
  for (const [file, text] of sheets) {
    for (const m of text.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      if (!/(^|[\s;])color:\s*var\(--label-3\)/.test(m[2]!)) continue;
      for (const selector of m[1]!.split(",").map((s) => s.trim())) if (!allowed.has(selector)) found.push(`${file}: ${selector}`);
    }
  }
  assert.deepEqual(found, [], "text in --label-3 is 3:1: use --label-2");
});

test("the landing page keeps the app's colours (no second set of greys to drift)", () => {
  const site = props(read("site/src/styles.css"));
  for (const token of ["--label", "--label-2", "--label-3", "--bad", "--owe", "--owed", "--bg", "--fill", "--fill-2"]) assert.equal(site[token], undefined, `site/src/styles.css sets ${token}`);
});
