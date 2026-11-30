/**
 * The link preview picture (`pnpm og`): public/og.jpg, 1200 × 630, what a messenger shows under a link to
 * the app, an invite link included. The Basque cake from its 1024 px master (never made bigger than that),
 * the app's name in the display face, on the icon's own off-white. The same for every link: nothing about a
 * group is in it, or could be (index.html, "Link previews").
 *
 * Drawn by Chrome (Playwright, as the UI suite) so the type is the app's own, at 1× with the cake already at
 * its size, so nothing is resampled on the way; then a JPEG: a photo-like picture on a flat colour.
 *
 *   pnpm og
 */
import { readFileSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import sharp from "sharp";
import { APP_NAME, OG_IMAGE } from "../app.config";
import { DEFAULT_ICON } from "../icons.config";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const OG = OG_IMAGE;

/**
 * How big the cake is drawn (px of the 1200 × 630), never over the master's 1024. Its wedge ends above X's
 * 2:1 crop (15 px off the bottom) and inside the middle 630 × 630, which a square thumbnail would show. The
 * name sits beside it, in the wide picture every app here shows large (handbook pwa/link-previews.md).
 */
const ART = 640;
const ART_LEFT = 0;
const NAME_LEFT = 676;
/** Over how many px the art's right and bottom edges go over into the background. */
const FADE = 32;
const INK = "#0a0a0a";

const master = join(ROOT, "icons", `${DEFAULT_ICON}.png`);
const { width: masterSize = 0 } = await sharp(master).metadata();
if (ART > masterSize) throw new Error(`${master} is ${masterSize} px: the cake would be made bigger than it is, and soft`);

/** The art's background where it ends (its right column and bottom row): the picture's background. */
async function edgeColour() {
  const { data, info } = await sharp(master).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const w = info.width;
  const edge = Array.from({ length: w }, (_, i) => [(i * w + w - 1) * 3, ((w - 1) * w + i) * 3]).flat();
  const median = (c: number) => edge.map((o) => data[o + c]!).sort((a, b) => a - b)[edge.length >> 1]!;
  return `rgb(${median(0)} ${median(1)} ${median(2)})`;
}

/** The cake at ART px, one resample from the master, its right and bottom edges fading out. */
async function art() {
  const alpha = Buffer.alloc(ART * ART);
  const t = (d: number) => Math.min(1, (d + 0.5) / FADE);
  for (let y = 0; y < ART; y++)
    for (let x = 0; x < ART; x++) {
      const a = t(ART - 1 - x) * t(ART - 1 - y);
      alpha[y * ART + x] = Math.round(255 * a * a * (3 - 2 * a));
    }
  const png = await sharp(master).resize(ART, ART, { kernel: "lanczos3" }).removeAlpha().joinChannel(alpha, { raw: { width: ART, height: ART, channels: 1 } }).png().toBuffer();
  return `data:image/png;base64,${png.toString("base64")}`;
}

const font = readFileSync(require.resolve("@fontsource-variable/bricolage-grotesque/files/bricolage-grotesque-latin-wght-normal.woff2")).toString("base64");
const [first, ...rest] = APP_NAME.split(" ");
const html = `<!doctype html><html><head><meta charset="utf-8"><style>
@font-face { font-family: "Bricolage Grotesque"; font-weight: 200 800; src: url(data:font/woff2;base64,${font}) format("woff2-variations"); }
html, body { margin: 0; }
body { width: ${OG.width}px; height: ${OG.height}px; overflow: hidden; position: relative; background: ${await edgeColour()}; }
img { position: absolute; left: ${ART_LEFT}px; top: 0; width: ${ART}px; height: ${ART}px; }
h1 { position: absolute; left: ${NAME_LEFT}px; bottom: 60px; white-space: nowrap; margin: 0; color: ${INK};
  font: 800 132px/0.86 "Bricolage Grotesque"; letter-spacing: -0.045em; }
</style></head><body><img src="${await art()}" alt=""><h1>${[first, ...rest].join("<br>")}</h1></body></html>`;

const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  const page = await browser.newPage({ viewport: { width: OG.width, height: OG.height }, deviceScaleFactor: 1 });
  await page.setContent(html);
  await page.evaluate(() => document.fonts.ready);
  const fits = await page.evaluate(() => {
    const range = document.createRange();
    range.selectNodeContents(document.querySelector("h1")!);
    const h = range.getBoundingClientRect();
    return h.top >= 40 && h.bottom <= innerHeight - 24 && h.right <= innerWidth - 40;
  });
  if (!fits) throw new Error("The name doesn't fit beside the cake");
  const shot = await page.screenshot({ type: "png" });
  const out = join(ROOT, "public", OG.file);
  writeFileSync(out, await sharp(shot).jpeg({ quality: 88, mozjpeg: true, chromaSubsampling: "4:4:4" }).toBuffer());
  console.log(`${OG.file}: ${OG.width} × ${OG.height}, ${(statSync(out).size / 1024).toFixed(1)} KB`);
} finally {
  await browser.close();
}
