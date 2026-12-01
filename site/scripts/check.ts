/**
 * Checks the built landing page (`pnpm site:build && pnpm site:check`): what GitHub Pages needs, link previews
 * that WhatsApp, iMessage, Slack and the rest read, the analytics tag where it belongs and nowhere a secret
 * could be, and nothing of the app's bundle. Exits 1 on the first run with a failure; prints every check.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { SITE } from "../site.config.ts";

const DIST = join(dirname(fileURLToPath(import.meta.url)), "..", "dist");
let failed = 0;
const check = (what: string, ok: boolean, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${what}${detail ? ` (${detail})` : ""}`);
  if (!ok) failed++;
};
const read = (file: string) => (existsSync(join(DIST, file)) ? readFileSync(join(DIST, file), "utf8") : "");
const meta = (html: string, property: string) => html.match(new RegExp(`<meta property="${property}" content="([^"]*)"`))?.[1];

const index = read("index.html");
const lost = read("404.html");
check("dist/index.html and dist/404.html are there", index.length > 0 && lost.length > 0);
check("CNAME names the apex domain", read("CNAME").trim() === new URL(SITE.url).host);
check("robots.txt is there", read("robots.txt").includes("User-agent"));

// Link previews.
for (const tag of ["og:type", "og:site_name", "og:title", "og:description", "og:url", "og:image", "og:image:type", "og:image:width", "og:image:height", "og:image:alt"])
  check(`${tag} as <meta property="…"> in double quotes, not empty`, Boolean(meta(index, tag)));
check('twitter:card is "summary_large_image"', index.includes('<meta name="twitter:card" content="summary_large_image"'));
const image = meta(index, "og:image") ?? "";
check("og:image is an absolute https address on the site, with its hash", image.startsWith(`${SITE.url}/og.jpg?v=`), image);
check("og:url is the site", meta(index, "og:url") === `${SITE.url}/`);
check('<link rel="canonical"> is the site', index.includes(`<link rel="canonical" href="${SITE.url}/"`));
const og = join(DIST, "og.jpg");
check("og.jpg is a JPEG under 300 KB", existsSync(og) && statSync(og).size < 300 * 1024 && readFileSync(og).subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])));
check("the preview tags are inside the first 300 KB", index.indexOf('property="og:image"') < 300 * 1024);

// Analytics: the owner's tag, exactly, on the page; on the 404 only after it's clear the address carries no secret.
check("index.html has the analytics tag exactly as given", index.includes(SITE.analytics));
check("404.html doesn't have the tag in its HTML", !lost.includes(SITE.analytics));
{
  // The first script on the page, right after the charset, and one whole element (no "</script>" inside it).
  const first = lost.match(/<head>\s*<meta charset="UTF-8" \/>\s*<script>([\s\S]*?)<\/script>/)?.[1] ?? "";
  check("404.html forwards /join/ and /transfer to the app before anything else", first.includes("join") && first.includes("transfer") && first.includes(SITE.app) && first.includes("location"));
  check("…and adds the analytics tag itself only after that", first.includes("analytics.466920160.xyz") && first.indexOf("analytics") > first.indexOf("replace"));
}

// Links.
check("every “Open the app” goes to the app's own address", !/costsplit\.phil-czek\.workers\.dev/.test(index + lost) && index.includes(`href="${SITE.app}"`));
check("the Ko-fi link is a plain link, with no Ko-fi script", index.includes(`href="${SITE.kofi}"`) && !/ko-fi\.com\/[^"]*\.js|storage\.ko-fi\.com/.test(index));
const scripts = [...index.matchAll(/<script[^>]*src="([^"]+)"/g)].map((m) => m[1]!);
check("no third-party script but the analytics", scripts.every((src) => src.startsWith("/assets/") || src === "https://analytics.466920160.xyz/js/script.js"), scripts.join(", "));
const anchors = [...index.matchAll(/href="#([^"]+)"/g)].map((m) => m[1]!);
check("every #link has its target", anchors.every((id) => index.includes(`id="${id}"`)), anchors.join(", "));
check("no address carries a secret after a #", ![...index.matchAll(/href="(https?:[^"]*#[^"]*)"/g)].length);

// The page's order (owner, 2026-12-01): the hero, how it works, the Home Screen, the idea, then the rest.
const ORDER = ["hero", "how", "install", "idea", "open", "plain", "support", "end"];
const order = [...index.matchAll(/<section class="([\w-]+)"/g)].map((m) => m[1]!);
check("the sections are in the owner's order", order.join(" ") === ORDER.join(" "), order.join(" → "));

// Support: a slim link right after the hero, and one in the bar, always; both go to the section.
const bar = index.match(/<header class="bar">([\s\S]*?)<\/header>/)?.[1] ?? "";
const nudge = index.match(/<a class="support-nudge" href="([^"]*)"/);
check("the nudge comes right after the hero and goes to #support", nudge?.[1] === "#support" && /<\/section>\s*<a class="support-nudge"/.test(index) && index.indexOf("support-nudge") < index.indexOf('<section class="how"'));
check("the bar has a Support link to #support, with a label for when it's the cup alone", /<a class="nav-support" href="#support" aria-label="[^"]+"/.test(bar));
check('the bar keeps its "Open the app"', bar.includes(`class="button small" href="${SITE.app}"`));

// The CLI: the owner's tap, and what to type after.
check("the install line is the owner's tap", SITE.cli.install === "brew install peetzweg/tap/opencostsplit");
const lines = [...index.matchAll(/class="brew-line">(.*?)<\/span>/g)].map((m) => m[1]!.replace(/<wbr>/g, ""));
const copies = [...index.matchAll(/data-copy="([^"]*)"/g)].map((m) => m[1]);
check("both install lines (install section and the CLI tile) and their copy buttons say it", lines.length === 2 && copies.length === 2 && [...lines, ...copies].every((l) => l === SITE.cli.install), lines.join(", "));
check("no install line without the tap", !/brew install opencostsplit/.test(index));
check(`each is followed by "then ${SITE.cli.alias} (or ${SITE.cli.command})"`, (index.match(new RegExp(`<p class="then">[^<]*<code>${SITE.cli.alias}</code>[^<]*<code>${SITE.cli.command}</code>`, "g")) ?? []).length === 2);

// Ko-fi's own marks: served from the build, with a width and height (nothing shifts), sharp at 2x, unaltered.
/** A PNG's or WebP's size in pixels, from its header. */
function size(file: Buffer): [number, number] | undefined {
  if (file.subarray(1, 4).toString() === "PNG") return [file.readUInt32BE(16), file.readUInt32BE(20)];
  if (file.subarray(0, 4).toString() !== "RIFF" || file.subarray(8, 12).toString() !== "WEBP") return;
  const kind = file.subarray(12, 16).toString();
  if (kind === "VP8L") {
    const b = file.readUInt32LE(21);
    return [(b & 0x3fff) + 1, ((b >> 14) & 0x3fff) + 1];
  }
  if (kind === "VP8X") return [file.readUIntLE(24, 3) + 1, file.readUIntLE(27, 3) + 1];
  if (kind === "VP8 ") return [file.readUInt16LE(26) & 0x3fff, file.readUInt16LE(28) & 0x3fff];
}
const BRAND = join(dirname(fileURLToPath(import.meta.url)), "..", "brand");
const kofi = [...index.matchAll(/<img src="(\/assets\/kofi-[^"]+)"([^>]*)>/g)].map((m) => ({
  src: m[1]!,
  width: Number(m[2]!.match(/ width="(\d+)"/)?.[1]),
  height: Number(m[2]!.match(/ height="(\d+)"/)?.[1]),
}));
check("the Ko-fi cup is in the bar, the nudge and the button; the wordmark in the support section", kofi.filter((k) => k.src.includes("kofi-mark")).length === 3 && kofi.filter((k) => k.src.includes("kofi-logo")).length === 1, kofi.map((k) => k.src).join(", "));
for (const k of kofi) {
  const file = existsSync(join(DIST, k.src)) ? readFileSync(join(DIST, k.src)) : Buffer.alloc(0);
  const [w, h] = size(file) ?? [0, 0];
  const original = readFileSync(join(BRAND, k.src.includes("kofi-mark") ? "kofi-mark.webp" : "kofi-logo.png"));
  check(`${k.src} is served, ${k.width}×${k.height}, sharp at 2x (${w}×${h}), unaltered, at its own proportions`, file.length > 0 && file.equals(original) && k.width > 0 && k.height > 0 && w >= 2 * k.width && h >= 2 * k.height && Math.abs(k.width / k.height - w / h) < 0.03);
}

// Not the app.
const files = readdirSync(join(DIST, "assets"));
check("no service worker, no manifest", !existsSync(join(DIST, "sw.js")) && !/rel="manifest"|serviceWorker/.test(index + files.filter((f) => f.endsWith(".js")).map((f) => readFileSync(join(DIST, "assets", f), "utf8")).join("")));
check("no React in the bundle", !files.some((f) => /react/i.test(f)) && !files.filter((f) => f.endsWith(".js")).some((f) => readFileSync(join(DIST, "assets", f), "utf8").includes("react.element")));
const weight = files.reduce((n, f) => n + statSync(join(DIST, "assets", f)).size, 0);
check("everything in assets/ under 400 KB", weight < 400 * 1024, `${(weight / 1024).toFixed(0)} KB`);
check("asset addresses are root paths, as GitHub Pages at the apex serves them", !/(src|href)="\.\.?\//.test(index + lost));

process.exit(failed ? 1 : 0);
