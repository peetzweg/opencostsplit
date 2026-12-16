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
check("favicon.ico is there, for whatever asks without reading the page", read("favicon.ico").length > 0);

// Link previews.
for (const tag of ["og:type", "og:site_name", "og:title", "og:description", "og:url", "og:image", "og:image:type", "og:image:width", "og:image:height", "og:image:alt"])
  check(`${tag} as <meta property="…"> in double quotes, not empty`, Boolean(meta(index, tag)));
check('twitter:card is "summary_large_image"', index.includes('<meta name="twitter:card" content="summary_large_image"'));
const image = meta(index, "og:image") ?? "";
check("og:image is an absolute https address on the site, with its hash", image.startsWith(`${SITE.url}/og.jpg?v=`), image);
check("og:url is the site", meta(index, "og:url") === `${SITE.url}/`);
check('<link rel="canonical"> is the site', index.includes(`<link rel="canonical" href="${SITE.url}/"`));
{
  // A preview says what the site is, not only its name (as on opendisplay.app): og and twitter titles are the page's.
  const title = index.match(/<title>([^<]*)<\/title>/)?.[1] ?? "";
  const named = (n: string) => index.match(new RegExp(`<meta name="${n}" content="([^"]*)"`))?.[1];
  check("og:title and twitter:title are the page's title, a pitch, not just the name", title.length > "Open Cost Split".length && meta(index, "og:title") === title && named("twitter:title") === title, title);
  check("twitter:description and twitter:image are there, the same as og's", named("twitter:description") === meta(index, "og:description") && named("twitter:image") === meta(index, "og:image"));
}
{
  // Structured data: the site's name for search (Google shows it above the result). Deliberately no
  // SoftwareApplication: Google wants ratings or reviews for it, and flags it in Search Console without them.
  const ld = [...index.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => {
    try {
      return JSON.parse(m[1]!) as Record<string, unknown>;
    } catch {
      return null;
    }
  });
  const site = ld.find((j) => j?.["@type"] === "WebSite");
  check("the JSON-LD parses: a WebSite with the site's name and address", ld.length > 0 && ld.every(Boolean) && site?.name === "Open Cost Split" && site?.url === `${SITE.url}/`, JSON.stringify(ld).slice(0, 160));
  check("no SoftwareApplication or WebApplication data (Search Console wants ratings for those)", !ld.some((j) => /Application/.test(String(j?.["@type"]))));
}
check("llms.txt says what the site is and links the app, the code and the protocol", ((t) => t.startsWith("# Open Cost Split") && [SITE.app, SITE.repo, SITE.protocol, SITE.spec].every((u) => t.includes(`(${u})`)))(read("llms.txt")));
const og = join(DIST, "og.jpg");
check("og.jpg is a JPEG under 300 KB", existsSync(og) && statSync(og).size < 300 * 1024 && readFileSync(og).subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])));
check("the preview tags are inside the first 300 KB", index.indexOf('property="og:image"') < 300 * 1024);

// First paint: set before it, so the first frame is already the right one (page.ts, FIRST_PAINT and barSync).
{
  const headHtml = index.slice(0, index.indexOf("</head>"));
  const first = headHtml.indexOf("data-settling");
  const sheet = headHtml.indexOf('<link rel="stylesheet"');
  check("the first-paint script is in the head, before the stylesheet", first > 0 && sheet > first);
  check("…it keys the arrival (only for more motion), the install guide's phone, the bar's button and the settling", ["prefers-reduced-motion: reduce", "data-ready", "data-guide", "data-cta-here", "data-settling", "data-main"].every((k) => headHtml.includes(k)));
  check("the bar follows the scroll from the first frame (a script at the end of the page)", /data-scrolled[\s\S]*data-cta-here[\s\S]*data-live[^<]*<\/script>\s*<\/body>/.test(index));
  check("the page's own script is an async module, so it never holds back DOMContentLoaded (a #link's scroll)", /<script async type="module" crossorigin src="\/assets\/main-[\w-]+\.js"><\/script>/.test(index));
  const preload = index.match(/<link rel="preload" href="(\/assets\/bricolage-grotesque-latin-wght-normal-[\w-]+\.woff2)" as="font" type="font\/woff2" crossorigin/)?.[1] ?? "";
  const css = readdirSync(join(DIST, "assets")).filter((f) => f.endsWith(".css")).map((f) => readFileSync(join(DIST, "assets", f), "utf8")).join("");
  check("the display face is preloaded, the same file the stylesheet uses (no font swap in the first frame)", preload !== "" && existsSync(join(DIST, preload)) && css.includes(preload), preload);
  check("the sections a link takes you to have a focusable heading (tabindex=-1), where the quick trip lands", ["how-title", "support-title"].every((id) => new RegExp(`id="${id}" tabindex="-1"`).test(index)));
  check("no 100vh (wrong on phones; svh or dvh instead)", !/100vh/.test(css));
  check("no tap-highlight flash", /-webkit-tap-highlight-color:\s*transparent/.test(css));
  check("the viewport reaches under the notch (viewport-fit=cover)", index.includes("viewport-fit=cover"));
}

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
const nudge = index.match(/<a class="kofi-pill support-nudge" href="([^"]*)"/);
check("the Ko-fi pill comes right after the hero and goes to #support", nudge?.[1] === "#support" && /<\/section>\s*<a class="kofi-pill support-nudge"/.test(index) && index.indexOf("support-nudge") < index.indexOf('<section class="how"'));
check("the bar has a plain Support link to #support, and no second cup (the pill carries it)", /<a class="nav-link" href="#support">/.test(bar) && !bar.includes("data-kf"));
check("the toast isn't in the page's HTML (main.ts makes it from the pill)", !index.includes("support-toast"));
check('the bar keeps its "Open the app"', bar.includes(`class="button small" href="${SITE.app}"`));

// The CLI: the owner's tap, and what to type after.
check("the install line is the owner's tap", SITE.cli.install === "brew install peetzweg/tap/opencostsplit");
const lines = [...index.matchAll(/class="brew-line">(.*?)<\/span>/g)].map((m) => m[1]!.replace(/<wbr>/g, ""));
const copies = [...index.matchAll(/data-copy="([^"]*)"/g)].map((m) => m[1]);
check("both install lines (install section and the CLI tile) and their copy buttons say it", lines.length === 2 && copies.length === 2 && [...lines, ...copies].every((l) => l === SITE.cli.install), lines.join(", "));
check("no install line without the tap", !/brew install opencostsplit/.test(index));
check(`each is followed by "then ${SITE.cli.alias} (or ${SITE.cli.command})"`, (index.match(new RegExp(`<p class="then">[^<]*<code>${SITE.cli.alias}</code>[^<]*<code>${SITE.cli.command}</code>`, "g")) ?? []).length === 2);

// Ko-fi's own marks, inline (src/kofi/marks.ts): the cup in the pill, the wordmark in the Support button, nowhere else.
{
  const svgs = [...index.matchAll(/<svg[^>]*>[\s\S]*?<\/svg>/g)].map((m) => m[0]).filter((svg) => svg.includes("data-kf"));
  const cups = svgs.filter((svg) => svg.includes('viewBox="0 0 241 194"'));
  const words = svgs.filter((svg) => svg.includes('viewBox="0 0 738 202"'));
  const pill = index.match(/<a class="kofi-pill support-nudge"[\s\S]*?<\/a>/)?.[0] ?? "";
  const button = index.match(/<a class="button support-button"[\s\S]*?<\/a>/)?.[0] ?? "";
  check("Ko-fi's cup is in the pill, its wordmark in the Support button, and nowhere else", cups.length === 1 && words.length === 1 && pill.includes('viewBox="0 0 241 194"') && button.includes('viewBox="0 0 738 202"'), `${cups.length} cups, ${words.length} wordmarks`);
  check("no Ko-fi image files left (the marks are drawn inline, there in the first frame)", !/<img[^>]*kofi/.test(index));
  const fills = new Set(svgs.flatMap((svg) => [...svg.matchAll(/fill="([^"]*)"/g)].map((m) => m[1]!.toLowerCase())));
  check("only Ko-fi's own colours in its marks (#202020, white, #ff5a16)", [...fills].every((f) => ["#202020", "#fff", "#ffffff", "#ff5a16"].includes(f)), [...fills].join(" "));
  check("no ids in the marks, so each can appear more than once", svgs.every((svg) => !/ id="/.test(svg)));
  check('the cup is decoration beside its words; the wordmark is named "Ko-fi", so the button reads "Support on Ko-fi"', cups.every((svg) => svg.includes('aria-hidden="true"')) && words.every((svg) => svg.includes('role="img" aria-label="Ko-fi"')) && /<span>Support on<\/span><svg/.test(button));
  check("no Ko-fi wordmark above the Support section's heading", !/<section class="support"[^>]*>[\s\S]*?738 202[\s\S]*?<h2/.test(index.replace(button, "")));
}

// Not the app.
const files = readdirSync(join(DIST, "assets"));
check("no service worker, no manifest", !existsSync(join(DIST, "sw.js")) && !/rel="manifest"|serviceWorker/.test(index + files.filter((f) => f.endsWith(".js")).map((f) => readFileSync(join(DIST, "assets", f), "utf8")).join("")));
check("no React in the bundle", !files.some((f) => /react/i.test(f)) && !files.filter((f) => f.endsWith(".js")).some((f) => readFileSync(join(DIST, "assets", f), "utf8").includes("react.element")));
const weight = files.reduce((n, f) => n + statSync(join(DIST, "assets", f)).size, 0);
check("everything in assets/ under 400 KB", weight < 400 * 1024, `${(weight / 1024).toFixed(0)} KB`);
check("asset addresses are root paths, as GitHub Pages at the apex serves them", !/(src|href)="\.\.?\//.test(index + lost));

process.exit(failed ? 1 : 0);
