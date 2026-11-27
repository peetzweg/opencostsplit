/**
 * Makes every icon file from the 1024 px masters in icons/ (`pnpm icons`), and the launch screens.
 * The art is used as it is: scaled, never re-cropped. Where the OS masks the icon (iOS, Android, the
 * Dock) it gets the full square; where we draw it ourselves it's clipped with the Wikipedia squircle.
 * Then oxipng (lossless), and pngquant for the small sizes at a quality that looks the same.
 *
 *   brew install oxipng pngquant   # optional: without them the files are only bigger
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { THEME } from "../app.config";
import { DEFAULT_ICON, ICONS, iconFiles, SPLASH_SCREENS, splashFile, SQUIRCLE, type IconId } from "../icons.config";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const PUBLIC = join(ROOT, "public");
const out = (url: string) => join(PUBLIC, url);

/**
 * How big the art sits on the maskable icon, on its own background. W3C promises only a circle of 80% of
 * the icon; Android 16's launcher showed the middle two thirds (seen in the emulator, 2026-11-27). The
 * cake runs off the art's top and left, so padding shows a straight cut wherever the padding is seen: at
 * 0.69 that cut sits just outside Android's circle, and the wedge reaches about 0.4 from the middle.
 * The catch: Chrome on macOS builds the Dock icon from this image whole, so there the cut shows.
 */
const MASKABLE_SCALE = 0.69;

const has = (bin: string) => {
  try {
    execFileSync("which", [bin], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
};
const OXIPNG = has("oxipng");
const PNGQUANT = has("pngquant");

/** pngquant only where its palette can't be seen (opaque art at icon sizes), then oxipng on everything. */
function squeeze(file: string, { quantise }: { quantise: boolean }) {
  if (quantise && PNGQUANT) {
    try {
      execFileSync("pngquant", ["--quality=88-100", "--speed=1", "--strip", "--force", "--ext=.png", file]);
    } catch {
      // Exit 99: it couldn't reach the quality, so the file stays as it was. That's the point of the floor.
    }
  }
  if (OXIPNG) execFileSync("oxipng", ["-o", "4", "--strip", "safe", "-q", file]);
}

/** The background the art sits on: the corners that aren't cake (the cake runs off the top left). */
async function background(master: string) {
  const { data, info } = await sharp(master).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const w = info.width;
  const patch = (x0: number, y0: number) => {
    const sum: [number, number, number] = [0, 0, 0];
    for (let y = y0; y < y0 + 24; y++) for (let x = x0; x < x0 + 24; x++) for (let c = 0; c < 3; c++) sum[c as 0 | 1 | 2] += data[(y * w + x) * 3 + c]!;
    return sum.map((v) => Math.round(v / 576)) as [number, number, number];
  };
  const corners = [patch(0, 0), patch(w - 24, 0), patch(0, w - 24), patch(w - 24, w - 24)];
  // The lightest three: one corner may be cake.
  const light = corners.sort((a, b) => b[0] + b[1] + b[2] - (a[0] + a[1] + a[2])).slice(0, 3);
  const mean = (c: 0 | 1 | 2) => Math.round(light.reduce((s, p) => s + p[c], 0) / light.length);
  return { r: mean(0), g: mean(1), b: mean(2) };
}

const square = (master: string, size: number) => sharp(master).resize(size, size, { kernel: "lanczos3" }).removeAlpha();

/** Clipped with the squircle by an SVG clipPath in the object's own box, transparent around it. */
async function clipped(master: string, size: number) {
  const art = await sharp(master).resize(size, size, { kernel: "lanczos3" }).png().toBuffer();
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"><clipPath id="s" clipPathUnits="objectBoundingBox"><path d="${SQUIRCLE}"/></clipPath><image width="${size}" height="${size}" clip-path="url(#s)" xlink:href="data:image/png;base64,${art.toString("base64")}"/></svg>`;
  return sharp(Buffer.from(svg), { density: 72 }).png();
}

/** An .ico holding PNGs, which every browser reads. */
function ico(pngs: { size: number; data: Buffer }[]) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(pngs.length, 4);
  let offset = 6 + 16 * pngs.length;
  const entries = pngs.map(({ size, data }) => {
    const e = Buffer.alloc(16);
    e.writeUInt8(size % 256, 0);
    e.writeUInt8(size % 256, 1);
    e.writeUInt16LE(1, 4);
    e.writeUInt16LE(32, 6);
    e.writeUInt32LE(data.length, 8);
    e.writeUInt32LE(offset, 12);
    offset += data.length;
    return e;
  });
  return Buffer.concat([header, ...entries, ...pngs.map((p) => p.data)]);
}

async function icon(id: IconId) {
  const master = join(ROOT, "icons", `${id}.png`);
  const files = iconFiles(id);
  mkdirSync(dirname(out(files.touch)), { recursive: true });
  const bg = await background(master);

  await square(master, 180).png().toFile(out(files.touch));
  await square(master, 192).png().toFile(out(files.any192));
  await square(master, 512).png().toFile(out(files.any512));
  const inner = Math.round(512 * MASKABLE_SCALE);
  const offset = Math.round((512 - inner) / 2);
  await sharp({ create: { width: 512, height: 512, channels: 3, background: bg } })
    .composite([{ input: await square(master, inner).png().toBuffer(), left: offset, top: offset }])
    .png()
    .toFile(out(files.maskable));
  // The small ones are fetched all the time and their dither can't be seen; the 512s are what an install
  // dialog and the Dock show large, so they keep every colour.
  for (const url of [files.touch, files.any192]) squeeze(out(url), { quantise: true });
  for (const url of [files.any512, files.maskable]) squeeze(out(url), { quantise: false });

  // Drawn by us: the squircle. 64 px for a tab (16 pt at up to 4×), 216 px for the app (72 pt at 3×).
  await (await clipped(master, 64)).toFile(out(files.favicon));
  await (await clipped(master, 216)).toFile(out(files.app));
  squeeze(out(files.app), { quantise: true });
  squeeze(out(files.favicon), { quantise: false });

  if (id === DEFAULT_ICON) {
    // For whatever asks for /favicon.ico without reading the page (bookmarks, feed readers).
    const sizes = [16, 32, 48];
    const pngs = await Promise.all(sizes.map(async (size) => ({ size, data: await (await clipped(master, size)).toBuffer() })));
    writeFileSync(out("/favicon.ico"), ico(pngs));
  }
  const kb = (url: string) => `${(statSync(out(url)).size / 1024).toFixed(1)} KB`;
  console.log(`${id}: bg rgb(${bg.r} ${bg.g} ${bg.b}) · touch ${kb(files.touch)} · 192 ${kb(files.any192)} · 512 ${kb(files.any512)} · maskable ${kb(files.maskable)} · favicon ${kb(files.favicon)} · app ${kb(files.app)}`);
}

async function splashes() {
  const hex = (h: string) => ({ r: parseInt(h.slice(1, 3), 16), g: parseInt(h.slice(3, 5), 16), b: parseInt(h.slice(5, 7), 16) });
  for (const screen of SPLASH_SCREENS) {
    const [w, h, r] = screen;
    for (const mode of ["light", "dark"] as const)
      for (const orientation of ["portrait", "landscape"] as const) {
        const [width, height] = orientation === "portrait" ? [w * r, h * r] : [h * r, w * r];
        const file = out(splashFile(mode, orientation, screen));
        await sharp({ create: { width, height, channels: 3, background: hex(mode === "light" ? THEME.light : THEME.dark) } })
          .png({ palette: true, colours: 2 })
          .toFile(file);
        if (OXIPNG) execFileSync("oxipng", ["-o", "4", "--strip", "safe", "-q", file]);
      }
  }
  console.log(`launch screens: ${SPLASH_SCREENS.length * 4}, plain ${THEME.light} and ${THEME.dark}`);
}

if (!OXIPNG || !PNGQUANT) console.warn("oxipng or pngquant missing (brew install oxipng pngquant): the files will be bigger than they need to be.");
for (const id of ICONS) await icon(id);
await splashes();
