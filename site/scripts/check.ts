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

// Not the app.
const files = readdirSync(join(DIST, "assets"));
check("no service worker, no manifest", !existsSync(join(DIST, "sw.js")) && !/rel="manifest"|serviceWorker/.test(index + files.filter((f) => f.endsWith(".js")).map((f) => readFileSync(join(DIST, "assets", f), "utf8")).join("")));
check("no React in the bundle", !files.some((f) => /react/i.test(f)) && !files.filter((f) => f.endsWith(".js")).some((f) => readFileSync(join(DIST, "assets", f), "utf8").includes("react.element")));
const weight = files.reduce((n, f) => n + statSync(join(DIST, "assets", f)).size, 0);
check("everything in assets/ under 400 KB", weight < 400 * 1024, `${(weight / 1024).toFixed(0)} KB`);
check("asset addresses are root paths, as GitHub Pages at the apex serves them", !/(src|href)="\.\.?\//.test(index + lost));

process.exit(failed ? 1 : 0);
