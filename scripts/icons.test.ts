// The icons and the link preview picture as committed (made by `pnpm icons` and `pnpm og`): the mistakes
// that once shipped fail here, in CI, before anyone sees them on a phone (handbook design/icons.md,
// pwa/link-previews.md).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import sharp from "sharp";
import { OG_IMAGE } from "../app.config";
import { ICONS, iconFiles } from "../icons.config";

const ROOT = join(import.meta.dirname, "..");
const pub = (url: string) => join(ROOT, "public", url);

test("every icon's master is a square of at least 1024 px: every file is made smaller from it, never bigger", async () => {
  for (const id of ICONS) {
    const { width, height } = await sharp(join(ROOT, "icons", `${id}.png`)).metadata();
    assert.ok(width === height && width! >= 1024, `${id}: ${width} × ${height}`);
  }
});

test("every file has the size the page and the manifests say", async () => {
  const sizes = { touch: 180, any192: 192, any512: 512, maskable: 512, favicon: 64, app: 216 } as const;
  for (const id of ICONS)
    for (const [key, size] of Object.entries(sizes)) {
      const { width, height } = await sharp(pub(iconFiles(id)[key as keyof typeof sizes])).metadata();
      assert.ok(width === size && height === size, `${id} ${key}: ${width} × ${height}, not ${size}`);
    }
});

/**
 * A maskable icon is full bleed: the art reaches the edge somewhere. Padded art on a plain frame (all four
 * edges one flat colour) is what Android showed as a small cake in a pale ring, because Chrome shows 87% of
 * the icon, not the 80% safe circle. And it's opaque: a launcher fills what's transparent with its own colour.
 */
test("every maskable icon is opaque and full bleed, not art on a plain frame", async () => {
  for (const id of ICONS) {
    const img = sharp(pub(iconFiles(id).maskable));
    const { hasAlpha } = await img.metadata();
    if (hasAlpha) {
      const { data, info } = await img.clone().extractChannel("alpha").raw().toBuffer({ resolveWithObject: true });
      assert.ok(data.every((a) => a === 255), `${id}: maskable has transparent pixels (${info.width} px)`);
    }
    const { data, info } = await img.clone().removeAlpha().greyscale().raw().toBuffer({ resolveWithObject: true });
    const w = info.width;
    // Each edge strip (the outer 6%, where only the platforms that show the most of the icon look).
    const band = Math.round(w * 0.06);
    const spread = (pick: (i: number, j: number) => number) => {
      const v: number[] = [];
      for (let i = 0; i < w; i++) for (let j = 0; j < band; j++) v.push(pick(i, j));
      const mean = v.reduce((s, x) => s + x, 0) / v.length;
      return Math.sqrt(v.reduce((s, x) => s + (x - mean) ** 2, 0) / v.length);
    };
    const edges = [spread((i, j) => data[j * w + i]!), spread((i, j) => data[(w - 1 - j) * w + i]!), spread((i, j) => data[i * w + j]!), spread((i, j) => data[i * w + w - 1 - j]!)];
    assert.ok(Math.max(...edges) > 8, `${id}: every edge of the maskable icon is one flat colour (spread ${edges.map((e) => e.toFixed(1)).join(", ")}): the art doesn't reach the edge`);
  }
});

test("the link preview picture is the size the page says, a JPEG under 300 KB", async () => {
  const bytes = readFileSync(pub(OG_IMAGE.file));
  const { width, height, format } = await sharp(bytes).metadata();
  assert.equal(format, "jpeg");
  assert.equal(width, OG_IMAGE.width);
  assert.equal(height, OG_IMAGE.height);
  assert.ok(bytes.length < 300 * 1024, `${bytes.length} bytes`);
});

test("the page names its preview with property=\"og:…\" in double quotes, the only way Signal's phones read it", () => {
  const html = readFileSync(join(ROOT, "index.html"), "utf8");
  for (const tag of ["og:title", "og:description", "og:url", "og:image", "og:image:width", "og:image:height", "og:image:type", "og:image:alt", "og:site_name", "og:type"])
    assert.match(html, new RegExp(`<meta property="${tag}" content="[^"]+"`), tag);
  assert.match(html, /<meta name="twitter:card" content="summary_large_image"/);
  assert.match(html, /<meta property="og:image" content="%OG_IMAGE%"/, "og:image is filled in at build time with an absolute address (vite.config.ts)");
});
