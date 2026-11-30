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
 * The maskable icon (Android's launcher, Chrome's installed apps). The cake runs off the art's top and left,
 * so the art is made smaller about its top-left corner: the cake still runs off those two edges, and the
 * room it gives up at the right and the bottom is the art's own background, carried on to the edge. No
 * straight cut anywhere, whatever mask the platform draws, the Mac's whole-square Dock tile included.
 * It's made only as small as the wedge needs to sit inside the W3C safe circle (80% of the icon): Chrome on
 * Android shows a bit more than that (it pads a maskable icon by 15.5% per side, then Android shows the
 * middle 72 of 108 dp: 87% of the icon, WebappsIconUtils.java), so the wedge is never cut and the cake is
 * as big as it can be. Before (2026-11-30) the whole art sat at 0.69 in the middle, and that 87% showed a
 * pale ring and the cut around a small cake.
 */
const SAFE_RADIUS = 0.39;
/** Over how much of the icon (at the right and the bottom) the art fades into its background colour. */
const FADE = 0.05;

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

/**
 * The background the maskable icon is carried on with: the median of the art's right column and bottom
 * row, which is where the art fades into it (the cake runs off the top left; a shadow may touch the bottom).
 */
async function background(master: string) {
  const { data, info } = await sharp(master).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const w = info.width;
  const edge = Array.from({ length: w }, (_, i) => [(i * w + w - 1) * 3, ((w - 1) * w + i) * 3]).flat();
  const median = (c: number) => {
    const v = edge.map((o) => data[o + c]!).sort((a, b) => a - b);
    return v[v.length >> 1]!;
  };
  return { r: median(0), g: median(1), b: median(2) };
}

/**
 * The wedge: the pieces of cake that don't touch the art's top or left edge. Cake is told from the
 * background and the shadows by its colour (they're grey); the bar goes up until the wedge comes apart
 * from the cake (on Basque the warm shadow joins them at first).
 */
async function wedge(master: string) {
  const { data, info } = await sharp(master).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const w = info.width;
  for (let chroma = 18; chroma <= 60; chroma += 6) {
    const label = new Int32Array(w * w);
    const pieces: number[][] = [];
    for (let i = 0; i < w * w; i++) {
      if (label[i] || !isCake(data, i, chroma)) continue;
      const id = pieces.length + 1;
      const px: number[] = [];
      let edge = false;
      const stack = [i];
      label[i] = id;
      while (stack.length) {
        const j = stack.pop()!;
        px.push(j);
        const x = j % w;
        const y = (j - x) / w;
        if (x === 0 || y === 0) edge = true;
        for (const k of [x > 0 ? j - 1 : -1, x < w - 1 ? j + 1 : -1, y > 0 ? j - w : -1, y < w - 1 ? j + w : -1])
          if (k >= 0 && !label[k] && isCake(data, k, chroma)) {
            label[k] = id;
            stack.push(k);
          }
      }
      pieces.push(edge ? [] : px);
    }
    const loose = pieces.filter((p) => p.length > w * w * 0.02);
    if (loose.length) return { size: w, px: loose.flat() };
  }
  throw new Error(`${master}: no wedge apart from the cake`);
}
const isCake = (data: Buffer, i: number, chroma: number) => {
  const r = data[i * 3]!, g = data[i * 3 + 1]!, b = data[i * 3 + 2]!;
  return Math.max(r, g, b) - Math.min(r, g, b) > chroma;
};

/** The biggest scale (about the top-left corner) at which every pixel of the wedge is inside the safe circle. */
function maskableScale({ size, px }: { size: number; px: number[] }) {
  // A point p scaled by s lands at s·p; it's inside when |s·p − ½| ≤ r. Find the s where the first one leaves.
  const fits = (s: number) => px.every((j) => {
    const x = (((j % size) + 0.5) / size) * s - 0.5;
    const y = ((Math.floor(j / size) + 0.5) / size) * s - 0.5;
    return x * x + y * y <= SAFE_RADIUS * SAFE_RADIUS;
  });
  let lo = 0.5, hi = 1;
  if (fits(1)) return 1;
  for (let k = 0; k < 24; k++) {
    const mid = (lo + hi) / 2;
    if (fits(mid)) lo = mid;
    else hi = mid;
  }
  return lo;
}

/** The art, made smaller about its top-left corner, carried on to the edge in its own background colour. */
async function maskable(master: string, size: number, bg: { r: number; g: number; b: number }) {
  const scale = maskableScale(await wedge(master));
  const inner = Math.round(size * scale);
  const fade = Math.max(1, Math.round(size * FADE));
  // Opaque art, its last `fade` pixels at the right and the bottom going over into the background.
  const alpha = Buffer.alloc(inner * inner);
  for (let y = 0; y < inner; y++)
    for (let x = 0; x < inner; x++) {
      const t = (d: number) => (inner === size ? 1 : Math.min(1, (d + 0.5) / fade));
      const a = t(inner - 1 - x) * t(inner - 1 - y);
      alpha[y * inner + x] = Math.round(255 * a * a * (3 - 2 * a));
    }
  // One resample from the master, then a light sharpen: Chrome and the launcher each resample it again.
  const art = await sharp(master).resize(inner, inner, { kernel: "lanczos3" }).sharpen({ sigma: 0.6 }).removeAlpha().joinChannel(alpha, { raw: { width: inner, height: inner, channels: 1 } }).png().toBuffer();
  return { scale, image: sharp({ create: { width: size, height: size, channels: 3, background: bg } }).composite([{ input: art, left: 0, top: 0 }]).removeAlpha() };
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
  const { scale, image } = await maskable(master, 512, bg);
  await image.png().toFile(out(files.maskable));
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
  console.log(`${id}: bg rgb(${bg.r} ${bg.g} ${bg.b}) · maskable at ${scale.toFixed(3)} · touch ${kb(files.touch)} · 192 ${kb(files.any192)} · 512 ${kb(files.any512)} · maskable ${kb(files.maskable)} · favicon ${kb(files.favicon)} · app ${kb(files.app)}`);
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
