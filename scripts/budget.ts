// After a build: what a first visit loads before the first paint, and what the service worker keeps for
// offline, against the budgets. Fails if either is over. CI runs it after every build.
//   pnpm exec vite build && pnpm budget            DIST=… for another build
// The budgets (review 2026-11-28, "Against an iPhone SE budget"): the script before first paint is the
// review's 170 KB, now that the trays, People, Settings and the install guide come after it (stage 4).
// The precache holds everything the app shows, offline included, every picture at list size in all its
// variants: the owner chose a bigger budget over keeping fewer (2026-11-28), with room for the pictures
// still to come and their redraws.
import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { brotliCompressSync, gzipSync } from "node:zlib";

const SCRIPT_BUDGET_KB = 170;
const PRECACHE_BUDGET_KIB = 3000;

const dist = process.env.DIST ?? join(import.meta.dirname, "../dist/client");
if (!existsSync(join(dist, "index.html"))) {
  console.error(`No build at ${dist}. Run pnpm exec vite build first.`);
  process.exit(1);
}
const html = readFileSync(join(dist, "index.html"), "utf8");
const attr = (tag: string, name: string) => tag.match(new RegExp(`${name}="([^"]+)"`))?.[1];
// What the page asks for itself: the entry script and what it preloads, and the stylesheet. Not what it
// asks for at low priority (the trays, vite.config.ts): fetched beside the app, run after the first paint.
const preloads = [...html.matchAll(/<script\b[^>]*\bsrc="[^"]+"[^>]*>|<link\b[^>]*rel="modulepreload"[^>]*>/g)].map((m) => m[0]);
const scripts = preloads.filter((tag) => !/fetchpriority="low"/.test(tag)).map((tag) => attr(tag, "src") ?? attr(tag, "href")!);
const later = preloads.filter((tag) => /fetchpriority="low"/.test(tag)).map((tag) => attr(tag, "href")!);
const styles = [...html.matchAll(/<link\b[^>]*rel="stylesheet"[^>]*>/g)].map((m) => attr(m[0], "href")!);
// Fonts are fetched once a glyph on the screen needs them (each face is split by unicode-range).
const fonts = styles.flatMap((href) => [...readFileSync(join(dist, href), "utf8").matchAll(/url\((\/assets\/[^)]+\.woff2)\)/g)].map((m) => m[1]!));

const kb = (n: number) => n / 1000;
const sizes = (file: string) => {
  const raw = readFileSync(join(dist, file));
  const text = /\.(js|css|html)$/.test(file);
  return { raw: raw.length, gzip: text ? gzipSync(raw).length : raw.length, brotli: text ? brotliCompressSync(raw).length : raw.length };
};
const rows = [...scripts.map((f) => ["script", f] as const), ...styles.map((f) => ["css", f] as const), ...[...new Set(fonts)].map((f) => ["font", f] as const)].map(([kind, file]) => ({ kind, file, ...sizes(file) }));

// The precache: every entry in the service worker's manifest.
const sw = readFileSync(join(dist, "sw.js"), "utf8");
// (Its manifest is JSON in the built worker: `"url":"…"`.)
const entries = [...sw.matchAll(/"?url"?:"([^"]+)"/g)].map((m) => m[1]!);
const precache = entries.reduce((sum, url) => sum + statSync(join(dist, url)).size, 0);

const pad = (s: string | number, n: number) => String(s).padStart(n);
console.log(`${"".padEnd(8)}${"file".padEnd(64)}${pad("KB", 9)}${pad("gzip", 9)}${pad("brotli", 9)}`);
for (const r of rows) console.log(`${r.kind.padEnd(8)}${r.file.padEnd(64)}${pad(kb(r.raw).toFixed(1), 9)}${pad(kb(r.gzip).toFixed(1), 9)}${pad(kb(r.brotli).toFixed(1), 9)}`);
const script = rows.filter((r) => r.kind === "script").reduce((sum, r) => sum + r.brotli, 0);
const first = rows.reduce((sum, r) => sum + r.brotli, 0);
const fontBytes = rows.filter((r) => r.kind === "font").reduce((sum, r) => sum + r.brotli, 0);
console.log(`\nfirst visit, before the first paint: script and CSS ${kb(first - fontBytes).toFixed(1)} KB with brotli, of which script ${kb(script).toFixed(1)} KB; fonts as needed, up to ${kb(fontBytes).toFixed(1)} KB`);
const laterBytes = later.reduce((sum, f) => sum + sizes(f).brotli, 0);
console.log(`fetched at low priority beside it, run after the first paint (the trays): ${kb(laterBytes).toFixed(1)} KB with brotli, ${later.length} files`);
console.log(`precache: ${entries.length} entries, ${(precache / 1024).toFixed(0)} KiB\n`);

let over = 0;
const budget = (name: string, value: number, limit: number, unit: string) => {
  const ok = value <= limit;
  if (!ok) over++;
  console.log(`${ok ? "✅" : "❌"} ${name}: ${value.toFixed(1)} of ${limit} ${unit}`);
};
budget("script before the first paint, brotli", kb(script), SCRIPT_BUDGET_KB, "KB");
budget("precache", precache / 1024, PRECACHE_BUDGET_KIB, "KiB");
process.exit(over ? 1 : 0);
