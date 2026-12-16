/**
 * The link preview picture (`pnpm og`): public/og.jpg, 1200 × 630, what a messenger shows under a link to
 * the app or the landing page, an invite link included. The app's icon and name, what it does in a line, and
 * the group screen the landing page draws (site/src/page.ts, groupScreen), so someone who's never heard of it
 * sees what it is at a glance (the owner's pick, 2026-12-16). The same for every link: nothing about a group
 * is in it, or could be (index.html, "Link previews").
 *
 * It also writes docs/github-social-preview.jpg, 1280 × 640: the same picture for the repository's own link
 * previews. GitHub has no API for that one, so it's uploaded by hand: Settings → General → Social preview.
 *
 * Drawn by Chrome (Playwright, as the UI suite) so the type is the app's own. The screen is taken from the
 * landing page itself, built into a folder of its own and served as it is deployed (its dev server leaves the
 * pictures' ../public addresses as they are), so it is what the page shows today, in the page's own words
 * (site/copy/en.ts, demo). Then a JPEG: a screenshot-like picture on a flat colour.
 *
 *   pnpm og
 */
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, type Browser } from "playwright-core";
import sharp from "sharp";
import { build, preview } from "vite";
import { APP_NAME, OG_IMAGE } from "../app.config";
import { DEFAULT_ICON } from "../icons.config";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);

/** The background: the cake's own off-white (the icon's backdrop), so the icon sits on its colour. */
const PAPER = "rgb(234 235 239)";
const INK = "#0a0a0a";
const QUIET = "#55575c";
/** Its two lines. Every claim must be true of the code today (site/README.md, "Claims"). */
const HEADLINE = "Who paid, who owes whom.";
const POINTS = ["Free · No accounts · Works offline", "On an open protocol"];

const PICTURES = [
  { out: join(ROOT, "public", OG_IMAGE.file), width: OG_IMAGE.width, height: OG_IMAGE.height },
  { out: join(ROOT, "docs", "github-social-preview.jpg"), width: 1280, height: 640 },
];

/** The landing page's drawn group screen, at 2×, light, still: from a build of it. */
async function screen(browser: Browser) {
  const configFile = join(ROOT, "site", "vite.config.ts");
  const outDir = mkdtempSync(join(tmpdir(), "og-site-"));
  await build({ configFile, logLevel: "error", build: { outDir, emptyOutDir: true } });
  const server = await preview({ configFile, logLevel: "error", build: { outDir }, preview: { port: 0, strictPort: false, host: "127.0.0.1" } });
  try {
    const page = await browser.newPage({ viewport: { width: 1400, height: 1000 }, deviceScaleFactor: 2, reducedMotion: "reduce", colorScheme: "light" });
    await page.goto(server.resolvedUrls!.local[0]!, { waitUntil: "networkidle" });
    const shot = page.locator(".hero-art .screen");
    await shot.evaluate(async (el) => {
      await document.fonts.ready;
      await Promise.all([...el.querySelectorAll("img")].map((i) => i.decode().catch(() => {})));
    });
    // The rows rise in and the figure rolls to its value, even without motion briefly: let them settle.
    await page.waitForTimeout(1500);
    return `data:image/png;base64,${(await shot.screenshot({ omitBackground: true })).toString("base64")}`;
  } finally {
    await server.close();
    rmSync(outDir, { recursive: true, force: true });
  }
}

const font = readFileSync(require.resolve("@fontsource-variable/bricolage-grotesque/files/bricolage-grotesque-latin-wght-normal.woff2")).toString("base64");
const icon = `data:image/png;base64,${readFileSync(join(ROOT, "public", "icons", DEFAULT_ICON, "app.png")).toString("base64")}`;
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");

/**
 * The words on the left, the screen on the right running off the bottom. Laid out from the edges, so the 2:1
 * crop X and GitHub show keeps all of it: the icon starts 56 px down, the words end well above the bottom.
 */
const html = (shotUrl: string, width: number, height: number) => `<!doctype html><html><head><meta charset="utf-8"><style>
@font-face { font-family: "Bricolage Grotesque"; font-weight: 200 800; src: url(data:font/woff2;base64,${font}) format("woff2-variations"); }
html, body { margin: 0; }
body { width: ${width}px; height: ${height}px; overflow: hidden; position: relative; background: ${PAPER}; color: ${INK}; font-family: "Bricolage Grotesque"; }
.brand { position: absolute; left: 72px; top: 56px; display: flex; align-items: center; gap: 22px; font: 750 42px/1 "Bricolage Grotesque"; letter-spacing: -0.03em; white-space: nowrap; }
.brand img { width: 96px; height: 96px; border-radius: 22.4%; box-shadow: 0 1px 2px #0000001f, 0 6px 16px -6px #00000026; }
h1 { position: absolute; left: 72px; top: 212px; width: 580px; margin: 0; font: 800 84px/0.95 "Bricolage Grotesque"; letter-spacing: -0.045em; }
p { position: absolute; left: 74px; top: 438px; margin: 0; font: 500 28px/1.4 "Bricolage Grotesque"; color: ${QUIET}; white-space: nowrap; }
.phone { position: absolute; right: 80px; top: 56px; width: 400px; border-radius: 44px 44px 0 0; overflow: hidden; background: #fff;
  box-shadow: 0 30px 80px -20px #00000033, 0 0 0 1px #0000000d; }
.phone img { display: block; width: 100%; }
</style></head><body>
<div class="brand"><img src="${icon}" alt="">${esc(APP_NAME)}</div>
<h1>${esc(HEADLINE)}</h1>
<p>${POINTS.map(esc).join("<br>")}</p>
<div class="phone"><img src="${shotUrl}" alt=""></div>
</body></html>`;

const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  const shotUrl = await screen(browser);
  for (const { out, width, height } of PICTURES) {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
    await page.setContent(html(shotUrl, width, height));
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all([...document.images].map((i) => i.decode()));
    });
    // The words keep clear of the screen and inside the picture.
    const fits = await page.evaluate(() => {
      const phone = document.querySelector(".phone")!.getBoundingClientRect();
      return [".brand", "h1", "p"].every((s) => {
        const range = document.createRange();
        range.selectNodeContents(document.querySelector(s)!);
        const r = range.getBoundingClientRect();
        return r.right <= phone.left - 40 && r.bottom <= innerHeight - 48;
      });
    });
    if (!fits) throw new Error(`The words don't fit beside the screen at ${width} × ${height}`);
    const shot = await page.screenshot({ type: "png" });
    await page.close();
    writeFileSync(out, await sharp(shot).jpeg({ quality: 88, mozjpeg: true, chromaSubsampling: "4:4:4" }).toBuffer());
    console.log(`${out.slice(ROOT.length + 1)}: ${width} × ${height}, ${(statSync(out).size / 1024).toFixed(1)} KB`);
  }
} finally {
  await browser.close();
}
