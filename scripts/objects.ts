/**
 * Our own objects, from the finished 1024 px masters to what the app ships (`pnpm objects <masters>`):
 *
 *   pnpm --filter costsplit objects ~/.t3/scratch/2026-11-02-hey-i-have-a-question-27ab131a/notes/objects-v1
 *
 * The masters folder holds batch1/, batch2/, … with `<concept>--<variant>.png` in each (subfolders such
 * as old-clay/ are superseded and skipped). A picture in a later batch replaces the same one in an
 * earlier batch, so a redraw only has to land in the next batch, or overwrite the file.
 *
 * For each picture: WebP at 128 px (lists, the picker) and 256 px (the tray's big one, and lists on a
 * 3× screen), in public/objects/v1/. Then src/pictures/objects.art.ts is written: which variants each concept
 * has, and which concepts are still on their Fluent picture. Fluent pictures nothing uses any more are
 * removed.
 *
 * The service worker precaches the 128s and the Fluent pictures, so every expense has its picture with
 * no network; that total is printed against the budget (about 2 MB). The 256s don't fit in it as well
 * (about 1.3 MB for the first 251): each is kept the first time it's shown (vite.config.ts), and until
 * then the tray shows the 128 (ui/Thing.tsx).
 *
 * Run it again whenever more pictures arrive. Unchanged pictures are skipped (`--force` redoes all).
 */
import { existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { CONCEPTS } from "../src/pictures/objects.concepts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "public/objects/v1");
const FLUENT = join(ROOT, "public/objects");
const ART_FILE = join(ROOT, "src/pictures/objects.art.ts");
const BUDGET = 2 * 1024 * 1024;
/**
 * Sizes and their encoding. Measured on the first 251 (2026-11-27): the 128s are what every list
 * shows, so they get the better quality; the 256s are seen big, alone, and mostly on 2× and 3× screens,
 * where a little less is invisible. Alpha is kept high in both: a soft edge on black shows banding first.
 */
const SIZES = [
  { px: 128, quality: 78, alphaQuality: 80, precached: true },
  { px: 256, quality: 66, alphaQuality: 70, precached: false },
] as const;

const args = process.argv.slice(2);
const force = args.includes("--force");
const source = args.find((a) => !a.startsWith("--")) ?? process.env.OBJECTS_SRC;
if (!source || !existsSync(source)) {
  console.error("Usage: pnpm objects <folder with batch1/, batch2/, …> [--force]   (or OBJECTS_SRC=…)");
  process.exit(1);
}

const known = new Set(CONCEPTS.map(([id]) => id));
const batches = readdirSync(source)
  .filter((d) => /^batch\d+$/.test(d) && statSync(join(source, d)).isDirectory())
  .sort((a, b) => Number(a.slice(5)) - Number(b.slice(5)));

/** concept--variant → its master. Later batches win. */
const masters = new Map<string, string>();
const unknown: string[] = [];
for (const batch of batches) {
  for (const file of readdirSync(join(source, batch))) {
    const m = file.match(/^([a-z0-9-]+)--(\d+)\.png$/);
    if (!m) continue;
    if (!known.has(m[1]!)) {
      unknown.push(`${batch}/${file}`);
      continue;
    }
    masters.set(`${m[1]}--${Number(m[2])}`, join(source, batch, file));
  }
}
if (unknown.length) console.warn(`Not a concept in objects.concepts.ts, skipped: ${unknown.join(", ")}`);

mkdirSync(OUT, { recursive: true });
const wanted = new Set<string>();
let made = 0;
for (const [key, master] of [...masters].sort()) {
  for (const { px, quality, alphaQuality } of SIZES) {
    const file = `${key}.${px}.webp`;
    wanted.add(file);
    const out = join(OUT, file);
    if (!force && existsSync(out) && statSync(out).mtimeMs >= statSync(master).mtimeMs) continue;
    await sharp(master).resize(px, px, { kernel: "lanczos3", fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } }).webp({ quality, alphaQuality, effort: 6, smartSubsample: true }).toFile(out);
    made++;
  }
}
const stale = readdirSync(OUT).filter((f) => f.endsWith(".webp") && !wanted.has(f));
for (const f of stale) rmSync(join(OUT, f));

// Which variants each concept has. A concept with none keeps its Fluent picture; one with neither isn't offered yet.
const art = new Map<string, number[]>();
for (const key of masters.keys()) {
  const [concept, n] = key.split("--") as [string, string];
  (art.get(concept) ?? art.set(concept, []).get(concept)!).push(Number(n));
}
for (const list of art.values()) list.sort((a, b) => a - b);
const fluentOf = (row: (typeof CONCEPTS)[number]) => row[2] || row[1].split(" ")[0] || "";
const onFluent = CONCEPTS.filter(([id]) => !art.has(id)).filter((row) => fluentOf(row));
const nothing = CONCEPTS.filter(([id]) => !art.has(id)).filter((row) => !fluentOf(row));

// Fluent pictures still needed: those, and nothing else.
const fluentNeeded = new Set(onFluent.map(fluentOf));
const fluentGone = readdirSync(FLUENT).filter((f) => f.endsWith(".webp") && !fluentNeeded.has(f.slice(0, -5)));
for (const f of fluentGone) rmSync(join(FLUENT, f));
const fluentMissing = [...fluentNeeded].filter((id) => !existsSync(join(FLUENT, `${id}.webp`)));

const list = (ids: string[]) => ids.map((id) => `  "${id}",`).join("\n");
writeFileSync(
  ART_FILE,
  `// Written by scripts/objects.ts (\`pnpm objects <masters>\`). Don't edit by hand: run it again when more pictures arrive.

/** Our own pictures: the variants each concept has, as public/objects/v1/<concept>--<n>.<128|256>.webp. */
export const ART: Readonly<Record<string, readonly number[]>> = {
${[...art].sort(([a], [b]) => a.localeCompare(b)).map(([id, ns]) => `  "${id}": [${ns.join(", ")}],`).join("\n")}
};

/**
 * Still on Fluent: concepts with no picture of our own yet. Each shows the Fluent emoji named in
 * objects.concepts.ts (public/objects/<name>.webp) until its art lands here. ${onFluent.length} of ${CONCEPTS.length}.
 */
export const STILL_ON_FLUENT: readonly string[] = [
${list(onFluent.map(([id]) => id))}
];

/** No picture of any kind yet: not in the picker, and no word points to them until their art arrives. */
export const NO_PICTURE_YET: readonly string[] = [
${list(nothing.map(([id]) => id))}
];
`,
);

// What the service worker will precache of the objects.
const size = (dir: string, filter: (f: string) => boolean) => readdirSync(dir).filter(filter).reduce((sum, f) => sum + statSync(join(dir, f)).size, 0);
const bySize = SIZES.map(({ px, precached }) => [px, size(OUT, (f) => f.endsWith(`.${px}.webp`)), precached] as const);
const fluentBytes = size(FLUENT, (f) => f.endsWith(".webp"));
const total = bySize.reduce((sum, [, b, precached]) => sum + (precached ? b : 0), 0) + fluentBytes;
const kb = (b: number) => `${(b / 1024).toFixed(0)} KB`;
console.log(`${masters.size} pictures for ${art.size} concepts (${made} files made, ${stale.length} stale removed).`);
for (const [px, b, precached] of bySize) console.log(`  ${px} px: ${kb(b)}${precached ? ", precached" : ", kept when first shown"}`);
console.log(`  Fluent, still used by ${onFluent.length} concepts: ${fluentNeeded.size} files, ${kb(fluentBytes)}${fluentGone.length ? ` (${fluentGone.length} no longer used, removed)` : ""}`);
console.log(`  Total precached: ${kb(total)} of ${kb(BUDGET)}${total > BUDGET ? "  ⚠ over budget" : ""}`);
if (nothing.length) console.log(`  No picture yet, not offered: ${nothing.map(([id]) => id).join(", ")}`);
if (fluentMissing.length) {
  console.error(`Fluent pictures named in objects.concepts.ts but not in public/objects: ${fluentMissing.join(", ")}`);
  process.exit(1);
}
