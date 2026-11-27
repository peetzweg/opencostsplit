// Films changing from one group to another, to look at rather than to judge by numbers: in a wide
// window (1440 × 900: one group after the other, then five in a hurry, then back to one already seen)
// and on a phone (390 × 844: into a group, back, into another, then the page loaded again inside it).
// A video and stills of each, and the wide window's frames laid out as a sheet.
//   BASE=http://localhost:5178 OUT=/tmp/space-switch NAME=after pnpm exec tsx scripts/space-switch-video.ts
// (The numbers are in scripts/ui-smoke.ts, section 17d.)
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, type BrowserContext, type Page } from "playwright-core";

const BASE = (process.env.BASE ?? "http://localhost:5178").replace(/\/$/, "");
const OUT = process.env.OUT ?? "/tmp/space-switch";
const NAME = process.env.NAME ?? "after";
const LOCALE = process.env.LOCALE ?? "de-DE";
mkdirSync(OUT, { recursive: true });
// One browser profile for all three sittings: the groups made in the first are there in the others.
const profile = mkdtempSync(join(tmpdir(), "space-switch-"));

const GROUPS: [string, [string, string][]][] = [
  ["Lisbon", [["64", "Dinner"], ["18.4", "Taxi"], ["120", "Hotel"], ["9.5", "Coffee"], ["33", "Museum"], ["41", "Groceries"], ["27", "Train"]]],
  ["Flat", [["890", "Rent"], ["45", "Internet"], ["62.3", "Groceries"]]],
  ["Ski weekend", [["240", "Ski pass"], ["75", "Pizza"], ["130", "Petrol"], ["58", "Fondue"]]],
  ["Malta", [["52", "Dinner"], ["14", "Ferry"], ["88", "Car rental"], ["23.5", "Beer"], ["36", "Pizza"]]],
  ["Malta Trip", [["310", "Flights"], ["96", "Hotel"], ["12", "Bus"], ["44", "Dinner"], ["19", "Ice cream"], ["71", "Boat tour"], ["8", "Coffee"], ["25", "Taxi"]]],
];

// The sheets are laid out in a browser of their own, out of the film.
const darkroom = await chromium.launch({ channel: "chrome", headless: true });
const open = (options: Parameters<typeof chromium.launchPersistentContext>[1]) => chromium.launchPersistentContext(profile, { channel: "chrome", headless: true, ...options });
const tray = (page: Page) => page.locator(".tray-layer:not([data-leaving]) .tray");
/** No tray up, and none still on its way out. */
const noTray = (page: Page) => page.waitForFunction(() => !document.querySelector(".tray-layer"));
const still = (page: Page, name: string) => page.screenshot({ path: join(OUT, `${NAME}-${name}.png`) });

/** Keep what the sitting filmed, as an mp4 that plays anywhere. */
async function keep(context: BrowserContext, page: Page, name: string) {
  const webm = await page.video()?.path();
  await context.close();
  if (!webm) return;
  const to = join(OUT, `${NAME}-${name}`);
  renameSync(webm, `${to}.webm`);
  try {
    execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", `${to}.webm`, "-pix_fmt", "yuv420p", "-movflags", "+faststart", `${to}.mp4`]);
    rmSync(`${to}.webm`);
  } catch {
    // No ffmpeg here: the webm is the video.
  }
}

// 1. The groups, made by hand in a wide window (in English: the buttons are found by what they say). ----
{
  const context = await open({ viewport: { width: 1440, height: 900 }, locale: "en-US" });
  const page = context.pages()[0] ?? (await context.newPage());
  await page.goto(BASE);
  for (const [title, expenses] of GROUPS) {
    await page.getByRole("button", { name: "New group" }).first().click();
    await page.keyboard.type(title);
    await page.getByLabel("Your name").fill("Phil");
    await page.keyboard.press("Enter");
    await page.locator(".pane-main .large-title", { hasText: title }).waitFor();
    await page.getByRole("button", { name: "Add people" }).click();
    for (const name of ["Anna", "Ben"]) {
      await page.getByPlaceholder("Add someone by name…").fill(name);
      await page.keyboard.press("Enter");
      await tray(page).getByRole("button", { name: `Send ${name} their link` }).waitFor();
      await page.keyboard.press("Escape");
      await noTray(page);
    }
    await page.locator(".pane-main").getByRole("button", { name: "Back", exact: true }).click();
    for (const [amount, what] of expenses) {
      await page.locator(".dock").getByRole("button", { name: "Add expense" }).click();
      await tray(page).waitFor();
      await page.keyboard.type(amount);
      await page.keyboard.press("Enter");
      await page.keyboard.type(what);
      await page.keyboard.press("Enter");
      await noTray(page);
    }
    await page.locator(".expenses li").nth(expenses.length - 1).waitFor();
  }
  await page.waitForTimeout(500);
  await context.close();
}

// 2. A wide window. ------------------------------------------------------------------------------------
{
  const dir = mkdtempSync(join(tmpdir(), "space-switch-video-"));
  const context = await open({ viewport: { width: 1440, height: 900 }, locale: LOCALE, recordVideo: { dir, size: { width: 1440, height: 900 } } });
  const page = await context.newPage();
  for (const other of context.pages()) if (other !== page) await other.close();
  await page.goto(BASE);
  const row = (title: string) => page.locator(".pane-list .group-row").filter({ has: page.getByText(title, { exact: true }) });
  await row("Malta").waitFor();
  await page.waitForTimeout(1500);
  await still(page, "desktop-1-loaded");

  // Every frame Chrome draws from here on, for the sheet.
  const cdp = await context.newCDPSession(page);
  const frames: { data: string; t: number }[] = [];
  let filming = false;
  cdp.on("Page.screencastFrame", (e) => {
    if (filming) frames.push({ data: e.data, t: e.metadata.timestamp ?? 0 });
    void cdp.send("Page.screencastFrameAck", { sessionId: e.sessionId }).catch(() => {});
  });
  await cdp.send("Page.startScreencast", { format: "jpeg", quality: 60, everyNthFrame: 1, maxWidth: 720, maxHeight: 450 });
  const sheet = async (name: string, action: () => Promise<unknown>, ms: number) => {
    frames.length = 0;
    filming = true;
    await action();
    await page.waitForTimeout(ms);
    filming = false;
    const t0 = frames[0]?.t ?? 0;
    const cells = frames.map((f) => `<figure><img src="data:image/jpeg;base64,${f.data}"><figcaption>${Math.round((f.t - t0) * 1000)} ms</figcaption></figure>`).join("");
    const html = `<style>body{margin:0;background:#888;font:11px system-ui}main{display:grid;grid-template-columns:repeat(4,1fr);gap:4px;padding:4px}figure{margin:0;background:#fff}img{display:block;width:100%}figcaption{padding:2px 4px}</style><main>${cells}</main>`;
    const dark = await darkroom.newPage({ viewport: { width: 1440, height: 900 } });
    await dark.setContent(html);
    await dark.screenshot({ path: join(OUT, `${NAME}-desktop-sheet-${name}.png`), fullPage: true });
    await dark.close();
  };

  // One after the other: each a group not seen yet.
  await sheet("first-visit", () => row("Malta").click(), 800);
  await still(page, "desktop-2-malta");
  for (const title of ["Ski weekend", "Flat"]) {
    await row(title).click();
    await page.waitForTimeout(140);
    await still(page, `desktop-3-mid-${title.split(" ")[0]!.toLowerCase()}`);
    await page.waitForTimeout(900);
  }
  // Back to one that was already open.
  await sheet("revisit", () => row("Malta").click(), 600);
  await page.waitForTimeout(500);
  // Five in a hurry.
  await sheet(
    "hurry",
    async () => {
      for (const title of ["Lisbon", "Flat", "Ski weekend", "Malta Trip", "Malta"]) {
        await row(title).click({ noWaitAfter: true });
        await page.waitForTimeout(70);
      }
    },
    800,
  );
  await still(page, "desktop-4-after-hurry");
  await page.waitForTimeout(600);
  await row("Malta Trip").click();
  await page.waitForTimeout(1200);
  await cdp.send("Page.stopScreencast");
  await keep(context, page, "desktop-1440x900");
}

// 3. A phone. ------------------------------------------------------------------------------------------
{
  const dir = mkdtempSync(join(tmpdir(), "space-switch-video-"));
  const context = await open({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: LOCALE, recordVideo: { dir, size: { width: 390, height: 844 } } });
  const page = await context.newPage();
  for (const other of context.pages()) if (other !== page) await other.close();
  await page.goto(BASE);
  const row = (title: string) => page.locator(".group-row").filter({ has: page.getByText(title, { exact: true }) });
  await row("Malta").waitFor();
  await page.waitForTimeout(1500);
  await still(page, "phone-1-list");
  await row("Malta Trip").tap();
  for (const ms of [120, 240, 400]) {
    await page.waitForTimeout(ms === 120 ? 120 : ms === 240 ? 120 : 160);
    await still(page, `phone-2-entering-${ms}ms`);
  }
  await page.waitForTimeout(1000);
  await page.locator("#root .nav-back").tap();
  await page.waitForTimeout(1200);
  await row("Lisbon").tap();
  await page.waitForTimeout(1500);
  await still(page, "phone-3-second-group");
  // Loaded again inside the group, as when the app is opened where it was left: it's simply there.
  await page.reload();
  await page.locator(".expenses li").first().waitFor();
  const entering = await page.evaluate(() => document.getAnimations().filter((a) => a.playState === "running").length);
  await still(page, "phone-4-reloaded-at-once");
  await page.waitForTimeout(1500);
  await still(page, "phone-5-reloaded-later");
  writeFileSync(join(OUT, `${NAME}-phone-reload.txt`), `animations running when the group's rows appeared after a reload: ${entering}\n`);
  await keep(context, page, "phone-390x844");
}

await darkroom.close();
rmSync(profile, { recursive: true, force: true });
console.log(`saved to ${OUT}`);
