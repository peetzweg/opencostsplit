// The picture at the top of the README, light and dark: the landing page's headline, and the trip it draws
// told as a ledger (three expenses in, the two payments that settle them out). Nothing in it looks like it
// can be pressed. Drawn in headless Chrome with the app's own colours (src/styles/tokens.css), display face
// and objects, so it changes when they do.
//   pnpm readme:hero        → docs/readme/hero-light.png and hero-dark.png
import { existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { extname, join } from "node:path";
import { chromium } from "playwright-core";
import sharp from "sharp";
import { COPY } from "../site/copy/index.ts";

const ROOT = join(import.meta.dirname, "..");
const OUT = join(ROOT, "docs/readme");
const c = COPY.en;
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");

// The landing page's trip (site/copy/en.ts): who paid what, and the two payments that settle it.
const paid = c.demo.rows.map((r) => ({ object: r.object, what: r.what, by: r.sub.replace(/ €[\d.,]+$/, ""), amount: /€[\d.,]+$/.exec(r.sub)![0] }));
const pays = c.how.settle.lines;
const VARIANT: Record<string, number> = { pasta: 1, taxi: 2, wine: 1 };

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<link rel="stylesheet" href="/src/styles/tokens.css">
<style>
  @font-face {
    font-family: "Bricolage Grotesque";
    src: url("/node_modules/@fontsource-variable/bricolage-grotesque/files/bricolage-grotesque-latin-wght-normal.woff2") format("woff2");
    font-weight: 200 800;
  }
  * { box-sizing: border-box; margin: 0; }
  html, body { width: 1280px; height: 640px; overflow: hidden; }
  body {
    background: var(--bg);
    color: var(--label);
    font-family: var(--sans);
    -webkit-font-smoothing: antialiased;
    display: grid;
    grid-template-columns: 1fr 488px;
    gap: 56px;
    padding: 60px 72px;
  }
  .left { display: flex; flex-direction: column; }
  .brand { display: flex; align-items: center; gap: 12px; font: 800 22px/1 var(--display); letter-spacing: -0.02em; }
  .brand img { width: 36px; height: 36px; }
  h1 { margin-top: auto; font: 800 84px/0.94 var(--display); letter-spacing: -0.05em; white-space: nowrap; }
  h1 span { display: block; }
  .lede { margin-top: 28px; max-width: 30ch; font-size: 22px; line-height: 1.4; color: var(--label-2); }
  .ledger { align-self: center; display: grid; gap: 30px; }
  .kicker { font-size: 13px; font-weight: 700; letter-spacing: 0.12em; text-transform: uppercase; color: var(--label-2); }
  .paid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 16px; margin-top: 14px; }
  .paid img { width: 96px; height: 96px; display: block; margin-left: -6px; }
  .paid b { display: block; margin-top: 10px; font: 800 34px/1 var(--display); letter-spacing: -0.04em; font-variant-numeric: tabular-nums; }
  .paid small { display: block; margin-top: 8px; font-size: 16px; line-height: 1.35; color: var(--label-2); }
  .paid small strong { color: var(--label); font-weight: 600; }
  .rule { height: 0; border-top: 1.5px solid var(--separator); }
  .pays { display: grid; gap: 12px; margin-top: 14px; }
  .pays p { display: flex; align-items: baseline; justify-content: space-between; font: 700 28px/1.1 var(--display); letter-spacing: -0.03em; }
  .pays p b { font-weight: 800; font-variant-numeric: tabular-nums; }
</style>
</head>
<body>
  <div class="left">
    <div class="brand"><img src="/public/icons/basque/app.png" alt="">Open Cost Split</div>
    <h1>${c.hero.lines.map((l) => `<span>${esc(l)}</span>`).join("")}</h1>
    <p class="lede">${esc(c.hero.lede.split(". ")[0]!)}.</p>
  </div>
  <div class="ledger">
    <div>
      <p class="kicker">${esc(c.demo.group)} · ${esc(c.how.invite.meta.split(" · ")[0]!)}</p>
      <div class="paid">
        ${paid.map((p) => `<div><img src="/public/objects/v1/${p.object}--${VARIANT[p.object] ?? 1}.256.webp" alt=""><b>${esc(p.amount)}</b><small><strong>${esc(p.what)}</strong><br>${esc(p.by)}</small></div>`).join("")}
      </div>
    </div>
    <div class="rule"></div>
    <div>
      <p class="kicker">Settled in ${pays.length} payments</p>
      <div class="pays">${pays.map((p) => `<p><span>${esc(p.text)}</span><b>${esc(p.amount)}</b></p>`).join("")}</div>
    </div>
  </div>
</body>
</html>`;

const TYPES: Record<string, string> = { ".css": "text/css", ".png": "image/png", ".webp": "image/webp", ".woff2": "font/woff2" };
const server = createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url ?? "/", "http://x").pathname);
  if (path === "/") return void res.writeHead(200, { "content-type": "text/html" }).end(html);
  const file = join(ROOT, path);
  if (!file.startsWith(ROOT) || !existsSync(file) || statSync(file).isDirectory()) return void res.writeHead(404).end();
  res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" }).end(readFileSync(file));
});
await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;

const MAC_CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const chrome = process.env.CHROME_PATH ?? (existsSync(MAC_CHROME) ? MAC_CHROME : undefined);
const browser = await chromium.launch(chrome ? { executablePath: chrome } : { channel: "chrome" });
mkdirSync(OUT, { recursive: true });
for (const scheme of ["light", "dark"] as const) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 640 }, deviceScaleFactor: 2, colorScheme: scheme });
  await page.goto(url, { waitUntil: "networkidle" });
  await page.evaluate("document.fonts.ready");
  const png = await page.screenshot();
  const file = join(OUT, `hero-${scheme}.png`);
  await sharp(png).png({ compressionLevel: 9, effort: 10 }).toFile(file);
  console.log(`${file} (${Math.round(statSync(file).size / 1024)} KB)`);
  await page.close();
}
await browser.close();
server.close();
