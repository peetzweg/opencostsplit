// A real update: a production build served by `vite preview`, new versions of the service worker, and the
// page's clock moved on. At phone size (390 × 844), in light and in dark (src/platform/pwa.ts):
// - a new version downloads and takes over in the background: the open app is never reloaded, never blank;
// - not on a quick switch to another app and back, nor on coming back after the cooldown;
// - the next launch is the new version at once: one load, nothing waiting;
// - another tab's open form is left alone;
// - a tab hidden for the cooldown reloads while hidden; one left on screen untouched for it hands over:
//   the screen goes to the page colour, never the other one, and the new version comes in on the same
//   group's first tab.
// Every frame is read for a flash; RECORD=<dir> also writes the frames as a video per colour scheme.
//   pnpm exec vite build && pnpm handover           (serves dist/ on PORT, 5186 by default)
import { spawn, type ChildProcess } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium, type BrowserContext, type CDPSession, type Page } from "playwright-core";
import sharp from "sharp";

const PORT = Number(process.env.PORT ?? 5186);
const BASE = `http://localhost:${PORT}`;
const RECORD = process.env.RECORD;
const APP = join(import.meta.dirname, "..");
const SW = join(APP, "dist/client/sw.js");
const MIN = 60_000;

let failures = 0;
const check = (name: string, ok: unknown, detail?: unknown) => {
  console.log(`${ok ? "✅" : "❌"} ${name}${!ok && detail !== undefined ? `  → ${JSON.stringify(detail)}` : ""}`);
  if (!ok) failures++;
};
const seen = (p: Promise<unknown>) => p.then(() => true, () => false);

// ---- the server, and a new version of the service worker ----

let server: ChildProcess | undefined;
async function serve() {
  server?.kill();
  await new Promise((r) => setTimeout(r, 500));
  server = spawn("pnpm", ["exec", "vite", "preview", "--port", String(PORT), "--strictPort"], { cwd: APP, stdio: "ignore" });
  for (let i = 0; i < 60; i++) {
    if (await fetch(BASE).then((r) => r.ok, () => false)) return;
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`vite preview didn't come up on ${PORT}`);
}
const original = readFileSync(SW, "utf8");
let version = 0;
/** A new version: the service worker's bytes change, which is what a browser goes by. (A preview server only reads dist/ when it starts.) */
async function nextVersion() {
  writeFileSync(SW, `${original}\n// version ${++version}\n`);
  await serve();
}

// ---- a phone whose visibility and clock the test controls ----

const browser = await chromium.launch({ channel: "chrome", headless: true });

async function phone(colorScheme: "light" | "dark", reducedMotion: "reduce" | "no-preference") {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme, reducedMotion, locale: "en-US" });
  await context.addInitScript("window.__name = (f) => f");
  // Hidden and shown again without a real app switch: what `visibilitychange` says, under the test's control.
  await context.addInitScript(() => {
    // Kept across a reload: a tab reloaded in the background is still in the background.
    const state = () => ((window as unknown as { __vis?: string }).__vis ?? sessionStorage.getItem("__vis") ?? "visible") as DocumentVisibilityState;
    Object.defineProperty(Document.prototype, "visibilityState", { configurable: true, get: state });
    Object.defineProperty(Document.prototype, "hidden", { configurable: true, get: () => state() === "hidden" });
  });
  await context.clock.install();
  return context;
}
const setVisible = (page: Page, visible: boolean) =>
  page.evaluate((v) => {
    (window as unknown as { __vis?: string }).__vis = v ? "visible" : "hidden";
    sessionStorage.setItem("__vis", v ? "visible" : "hidden");
    document.dispatchEvent(new Event("visibilitychange"));
  }, visible);
/** Time passes while the app is in the background, as on a phone: the clock moves, but no timer runs meanwhile. */
const awayFor = async (page: Page, ms: number) => page.clock.setSystemTime((await page.evaluate(() => Date.now())) + ms);
/** Marks this page, so a reload shows as the mark being gone. */
const mark = (page: Page) => page.evaluate(() => ((window as unknown as { __old: boolean }).__old = true));
const reloaded = (page: Page) => page.evaluate(() => !(window as unknown as { __old?: boolean }).__old).catch(() => true);
const waiting = (page: Page) => page.evaluate(async () => Boolean((await navigator.serviceWorker.getRegistration())?.waiting));
const checkNow = (page: Page) => page.evaluate(async () => void (await (await navigator.serviceWorker.getRegistration())?.update().catch(() => {})));

// ---- frames ----

type Frame = { at: number; png: Buffer };
async function screencast(page: Page) {
  const cdp: CDPSession = await page.context().newCDPSession(page);
  const frames: Frame[] = [];
  cdp.on("Page.screencastFrame", ({ data, metadata, sessionId }) => {
    frames.push({ at: metadata.timestamp ?? Date.now() / 1000, png: Buffer.from(data, "base64") });
    void cdp.send("Page.screencastFrameAck", { sessionId }).catch(() => {});
  });
  await cdp.send("Page.startScreencast", { format: "png", maxWidth: 390, maxHeight: 844, everyNthFrame: 1 });
  return {
    frames,
    stop: async () => {
      await cdp.send("Page.stopScreencast").catch(() => {});
      await cdp.detach().catch(() => {});
    },
  };
}

/** Per frame: how much of it is the other scheme's colour (a flash), and how much is anything but the page colour (content). */
async function read(frame: Frame, scheme: "light" | "dark") {
  const { data, info } = await sharp(frame.png).greyscale().raw().toBuffer({ resolveWithObject: true });
  let opposite = 0;
  let content = 0;
  for (const v of data) {
    if (scheme === "dark" ? v > 200 : v < 55) opposite++;
    if (scheme === "dark" ? v > 12 : v < 243) content++;
  }
  const n = info.width * info.height;
  return { opposite: opposite / n, content: content / n };
}

async function video(frames: Frame[], file: string) {
  const dir = `${file}.frames`;
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  // Held as long as each was on screen, so the video runs at the real speed.
  const lines: string[] = [];
  frames.forEach((f, i) => {
    const name = `${String(i).padStart(4, "0")}.png`;
    writeFileSync(join(dir, name), f.png);
    const next = frames[i + 1]?.at ?? f.at + 0.5;
    lines.push(`file '${name}'`, `duration ${Math.max(0.001, next - f.at).toFixed(4)}`);
  });
  lines.push(`file '${String(frames.length - 1).padStart(4, "0")}.png'`);
  writeFileSync(join(dir, "list.txt"), lines.join("\n"));
  await new Promise<void>((resolve, reject) =>
    spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", join(dir, "list.txt"), "-vf", "scale=390:844:flags=lanczos,format=yuv420p", "-r", "60", "-c:v", "libx264", "-crf", "18", file], { stdio: "inherit" }).on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg ${code}`)))),
  );
  rmSync(dir, { recursive: true, force: true });
}

// ---- a group worth looking at ----

async function setUp(context: BrowserContext) {
  const page = await context.newPage();
  page.on("pageerror", (e) => console.log(`  [page error] ${e.message}`));
  await page.goto(BASE);
  await page.getByRole("button", { name: "New group" }).click();
  await page.getByLabel("What's it for?").fill("Lisbon trip");
  await page.getByLabel("Your name").fill("Alice");
  await page.getByRole("button", { name: "Create group" }).click();
  await page.getByText("Nothing yet").waitFor();
  const id = new URL(page.url()).pathname.split("/")[2]!;
  for (const [description, amount] of [["Dinner at Ramiro", "8640"], ["Taxi from the airport", "3200"], ["Pastéis de nata", "1150"], ["Tram 28", "900"]] as const) {
    await page.locator(".dock").getByRole("button", { name: "Add expense" }).click();
    const tray = page.locator(".tray-layer:not([data-leaving]) .tray");
    for (const c of amount) await tray.locator(`.keypad:not([data-gone]) [data-key="${c}"]`).click();
    await tray.getByLabel("What for?").fill(description);
    await tray.getByLabel("What for?").blur();
    await tray.getByRole("button", { name: /^Add\b/ }).click();
    await page.locator(".tray-layer").waitFor({ state: "detached" });
  }
  // On another tab than the first, scrolled: what a fresh start puts back.
  await page.getByRole("tab", { name: "Balances" }).click();
  await page.waitForURL(/\/balances$/);
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, { timeout: 20_000 });
  return { page, id };
}

// ---- the run ----

/** Listen for the new version taking over this page (it isn't reloaded for it). */
const listen = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as { __takenOver?: number };
    w.__takenOver = 0;
    navigator.serviceWorker.addEventListener("controllerchange", () => void (w.__takenOver! += 1));
  });
const takenOver = (page: Page, n = 1) => seen(page.waitForFunction((n) => ((window as unknown as { __takenOver?: number }).__takenOver ?? 0) >= n, n, { timeout: 20_000, polling: 100 }));

try {
  await serve();
  for (const [scheme, reduced] of [["light", false], ["dark", false], ["dark", true]] as const) {
    const name = `${scheme}${reduced ? ", reduced motion" : ""}`;
    console.log(`\n${name}`);
    const context = await phone(scheme, reduced ? "reduce" : "no-preference");
    const { page, id } = await setUp(context);
    // Every part of the app is in (the trays were opened), so nothing holds a new version back.
    await page.waitForTimeout(3000);
    await mark(page);
    await listen(page);

    // A deploy while the app is open and in use.
    const quiet = await screencast(page);
    await nextVersion();
    await checkNow(page);
    check(`${name}: a new version downloads and takes over in the background`, (await takenOver(page)) && !(await waiting(page)));
    await page.waitForTimeout(1000);
    await quiet.stop();
    const quietStats = await Promise.all(quiet.frames.map((f) => read(f, scheme)));
    check(`${name}: …without reloading the open app, which never goes blank`, !(await reloaded(page)) && page.url().endsWith("/balances") && quietStats.length > 0 && quietStats.every((s) => s.content > 0.005), { frames: quietStats.length });

    // A quick switch: to the bank app and back in three minutes.
    await setVisible(page, false);
    await awayFor(page, 3 * MIN);
    await setVisible(page, true);
    await page.waitForTimeout(1500);
    check(`${name}: back from a quick switch, the app is exactly as it was left`, !(await reloaded(page)) && page.url().endsWith("/balances"));
    // A phone: frozen in the background for a while, woken by someone who wants to use it.
    await setVisible(page, false);
    await awayFor(page, 12 * MIN);
    await setVisible(page, true);
    await page.waitForTimeout(2500);
    check(`${name}: back after the cooldown, it isn't reloaded either: nobody is interrupted`, !(await reloaded(page)) && page.url().endsWith("/balances"));

    // The next launch.
    await page.close();
    const launch = await context.newPage();
    await launch.addInitScript(() => sessionStorage.setItem("__loads", String(Number(sessionStorage.getItem("__loads")) + 1)));
    await launch.goto(`${BASE}/g/${id}`);
    await launch.locator(".large-title").first().waitFor();
    await launch.waitForTimeout(800);
    const boot = await launch.evaluate(async () => ({ loads: sessionStorage.getItem("__loads"), waiting: Boolean((await navigator.serviceWorker.getRegistration())?.waiting), controlled: navigator.serviceWorker.controller !== null }));
    check(`${name}: the next launch is the new version at once: one load, nothing waiting`, boot.loads === "1" && !boot.waiting && boot.controlled, boot);

    // Another tab has the expense form open: a new version taking over leaves it alone.
    const other = await context.newPage();
    await other.goto(`${BASE}/g/${id}`);
    await other.locator(".dock").getByRole("button", { name: "Add expense" }).click();
    await other.locator("[data-busy]").first().waitFor({ state: "attached" });
    await other.locator(".tray-layer:not([data-leaving]) .tray").getByLabel("What for?").fill("Half-typed");
    await other.waitForTimeout(3000);
    await mark(other);
    await listen(other);
    await nextVersion();
    await checkNow(other);
    check(`${name}: with another tab's form open, the new version takes over there too`, (await takenOver(other)) && !(await waiting(other)));
    await other.waitForTimeout(1000);
    check(`${name}: …and that tab isn't reloaded: its typing is still there`, !(await reloaded(other)) && (await other.locator(".tray-layer:not([data-leaving]) .tray").getByLabel("What for?").inputValue()) === "Half-typed");
    await other.close();

    // A computer: a hidden tab's timers still run, so it's reloaded while nobody looks, and comes in when shown.
    await mark(launch);
    await setVisible(launch, false);
    await awayFor(launch, 11 * MIN);
    const swappedHidden = await seen(launch.waitForFunction(() => !(window as unknown as { __old?: boolean }).__old && document.documentElement.dataset.arriveWait === "", null, { timeout: 15_000, polling: 100 }));
    check(`${name}: a tab hidden for the cooldown is reloaded into the new version while hidden, and shows nothing until it's looked at`, swappedHidden);
    await setVisible(launch, true);
    check(`${name}: …then comes in like a fresh launch`, await seen(launch.waitForFunction((kind) => document.documentElement.dataset.arrive === kind, reduced ? "none" : "full", { timeout: 3000, polling: 16 })));
    await seen(launch.waitForFunction(() => !document.documentElement.dataset.arrive, null, { timeout: 6000 }));

    // The tab left on screen, untouched for the cooldown, with a newer version in: the handover.
    await launch.getByRole("tab", { name: "Balances" }).click();
    await listen(launch);
    await nextVersion();
    await checkNow(launch);
    check(`${name}: (a newer version again)`, await takenOver(launch));
    await mark(launch);
    await launch.waitForTimeout(500);
    const cast = await screencast(launch);
    await launch.waitForTimeout(400); // the app as it was, for the baseline
    // The clock moved on, not run through: the handover's own fade still takes its real time.
    await awayFor(launch, 11 * MIN);
    const arrived = await seen(launch.waitForFunction((kind) => document.documentElement.dataset.arrive === kind, reduced ? "none" : "full", { timeout: 15_000, polling: 16 }));
    await seen(launch.waitForFunction(() => !document.documentElement.dataset.arrive, null, { timeout: 6000 }));
    await launch.waitForTimeout(500);
    await cast.stop();
    check(`${name}: left untouched on screen for the cooldown, it hands over to the new version`, await reloaded(launch));
    check(`${name}: …and comes in like a fresh launch (${reduced ? "a plain fade" : "the stagger"})`, arrived);
    check(`${name}: …on the same group, on its first tab, at the top`, new URL(launch.url()).pathname === `/g/${id}` && (await launch.getByRole("tab", { name: "Expenses" }).getAttribute("aria-selected")) === "true" && (await launch.locator(".scroll").first().evaluate((el) => el.scrollTop)) === 0);

    const stats = await Promise.all(cast.frames.map((f) => read(f, scheme)));
    const before = stats.slice(0, 3);
    // What either version shows at rest: the old one's tab and the new one's first tab differ (the button at the bottom, more rows).
    const baseline = Math.max(...[...before, ...stats.slice(-3)].map((s) => s.opposite));
    const worst = Math.max(...stats.map((s) => s.opposite));
    const blank = stats.findIndex((s) => s.content < 0.005);
    const steady = Math.min(...before.map((s) => s.content));
    const fadingOut = blank > 0 && stats.slice(0, blank).some((s) => s.content > 0.005 && s.content < steady * 0.85);
    const comingIn = blank >= 0 ? stats.slice(blank + 1).filter((s, i, rest) => s.content > 0.005 && s.content < (rest.at(-1)?.content ?? 1) * 0.9).length : 0;
    console.log(`  ${cast.frames.length} frames; the other scheme's colour: ${(baseline * 100).toFixed(1)} % before, ${(worst * 100).toFixed(1)} % at most; plain page colour at frame ${blank}`);
    check(`${name}: no frame flashes the other scheme's colour`, worst <= baseline + 0.02, { baseline, worst });
    // From the first plain frame to the first of the new version: the new version loading, nothing to wait for.
    const firstIn = blank >= 0 ? stats.findIndex((s, i) => i > blank && s.content > 0.005) : -1;
    const dark = firstIn > blank ? cast.frames[firstIn]!.at - cast.frames[blank]!.at : Infinity;
    console.log(`  plain page colour for ${Math.round(dark * 1000)} ms`);
    check(`${name}: the screen goes to the plain page colour in between`, blank > 0);
    check(`${name}: …only for a moment (under 1 s: the new version has taken over already)`, dark < 1, { seconds: dark });
    check(`${name}: …and once the new version shows, it never goes back to blank (nothing drawn, then taken away)`, firstIn > 0 && !stats.slice(firstIn + 1).some((s) => s.content < 0.005));
    check(`${name}: …fading there, not cut`, fadingOut);
    check(`${name}: …and the new version comes in over several frames`, comingIn >= 2, { comingIn });
    if (RECORD) {
      mkdirSync(RECORD, { recursive: true });
      const file = join(RECORD, `handover-${scheme}${reduced ? "-reduced" : ""}-390x844.mp4`);
      await video(cast.frames, file);
      console.log(`  recorded ${file}`);
    }
    await context.close();
    writeFileSync(SW, original);
    version = 0;
    await serve();
  }
} finally {
  writeFileSync(SW, original);
  server?.kill();
  await browser.close();
}

console.log(failures ? `\n${failures} failed` : "\nall passed");
process.exit(failures ? 1 : 0);
