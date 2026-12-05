// Records every animated interaction frame by frame, in each motion tier, and lays the frames of each
// one out as a contact sheet to look at. Also watches a few numbers on every frame that a glitch shows
// up in before the eye finds it: the tray's height against what's in it, how wide the amount is, and
// whether anything is left behind when the interaction is over.
//   BASE=http://localhost:5175 pnpm motion            sheets go to /tmp/split-motion/<tier>/<nn-name>.png
//   TIERS=full,light,none  ONLY=save  WIDTH=1440 HEIGHT=900
// The checklist this serves is in docs/dogfood-spaces-kit.md ("Animation checklist").
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium, type CDPSession, type Page } from "playwright-core";

const BASE = (process.env.BASE ?? "http://localhost:5175").replace(/\/$/, "");
const OUT = process.env.OUT ?? "/tmp/split-motion";
const TIERS = (process.env.TIERS ?? "full,light,none").split(",") as ("full" | "light" | "none")[];
const ONLY = process.env.ONLY;
const WIDTH = Number(process.env.WIDTH ?? 390);
const HEIGHT = Number(process.env.HEIGHT ?? 844);
const phone = WIDTH < 700;

const browser = await chromium.launch({ channel: "chrome", headless: true, args: [`--window-size=${WIDTH},${HEIGHT}`] });
// The sheets are laid out in a browser of their own: a second page in the recorded one resizes its window.
const darkroom = await chromium.launch({ channel: "chrome", headless: true });
const findings: string[] = [];

/** What's watched on every frame while something moves. */
interface Sample {
  t: number;
  /** The tray's window onto its content, and the content's own height. */
  size?: number;
  inner?: number;
  top?: number;
  /** How wide the figure (the amount) is drawn. */
  figure?: number;
  /** Copies of things in flight, and trays in the page. */
  flying: number;
  trays: number;
}

// A string, not a function: tsx wraps named functions in a helper the page doesn't have.
const PROBE = `(() => {
  const w = window;
  w.__samples = [];
  w.__probe = true;
  const frame = (t) => {
    if (!w.__probe) return;
    const size = document.querySelector(".tray-layer:not([data-leaving]) .tray-size");
    const inner = size && size.querySelector(".tray-inner");
    const tray = size && size.closest(".tray");
    const figure = document.querySelector(".tray-layer:not([data-leaving]) .figure .typed, .tray-layer:not([data-leaving]) .figure .money");
    w.__samples.push({ t, size: size ? size.getBoundingClientRect().height : undefined, inner: inner ? inner.offsetHeight : undefined, top: tray ? tray.getBoundingClientRect().top : undefined, figure: figure ? figure.getBoundingClientRect().width : undefined, flying: document.querySelectorAll("body > img").length, trays: document.querySelectorAll(".tray-layer").length });
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
})()`;
const probe = (page: Page) => page.evaluate(PROBE);
const stopProbe = (page: Page) =>
  page.evaluate("(window.__probe = false, window.__samples)") as Promise<Sample[]>;

/** Record `action` and what follows it for `ms`, as frames; then judge the numbers. */
async function record(page: Page, cdp: CDPSession, dir: string, name: string, action: () => Promise<unknown>, ms = 700) {
  if (ONLY && !name.includes(ONLY)) return void (await action(), await page.waitForTimeout(ms));
  const frames: { data: string; t: number }[] = [];
  const onFrame = (e: { data: string; metadata: { timestamp?: number }; sessionId: number }) => {
    frames.push({ data: e.data, t: e.metadata.timestamp ?? 0 });
    void cdp.send("Page.screencastFrameAck", { sessionId: e.sessionId }).catch(() => {});
  };
  cdp.on("Page.screencastFrame", onFrame);
  await cdp.send("Page.startScreencast", { format: "jpeg", quality: 70, everyNthFrame: 1 });
  await probe(page);
  await page.waitForTimeout(60);
  await action();
  await page.waitForTimeout(ms);
  const samples = await stopProbe(page);
  await cdp.send("Page.stopScreencast");
  cdp.off("Page.screencastFrame", onFrame);
  judge(`${dir.split("/").pop()}/${name}`, samples);
  if (!frames.length) return;
  // The sheet: every frame in order, with the time since the first.
  const t0 = frames[0]!.t;
  const cols = phone ? 8 : 4;
  const html = `<body style="margin:0;background:#888;display:grid;grid-template-columns:repeat(${cols},1fr);gap:3px;font:11px monospace">${frames
    .slice(0, phone ? 40 : 24)
    .map((f, i) => `<div style="position:relative"><img style="width:100%;display:block" src="data:image/jpeg;base64,${f.data}"><span style="position:absolute;left:2px;top:2px;background:#ff0;padding:0 2px">${i} +${Math.round((f.t - t0) * 1000)}</span></div>`)
    .join("")}</body>`;
  const sheet = await darkroom.newPage({ viewport: { width: phone ? 1600 : 1800, height: 800 } });
  await sheet.setContent(html);
  await sheet.screenshot({ path: join(dir, `${name}.png`), fullPage: true });
  await sheet.close();
  console.log(`  ${name}: ${frames.length} frames`);
}

function judge(name: string, samples: Sample[]) {
  // Outside the full tier the tray takes its new height at once, on purpose: nothing to judge there.
  const grows = name.startsWith("full");
  const say = (what: string) => (findings.push(`${name}: ${what}`), console.log(`  ⚠️  ${name}: ${what}`));
  // The tray's window is shorter than its content while the content is already the new one: clipped.
  // (Growing towards it is the design; standing still short of it, or still short at the end, is not.)
  const short = (s: Sample | undefined) => s?.size !== undefined && s.inner !== undefined && s.inner - s.size > 2;
  const stuck = samples.filter((s, i) => short(s) && i > 0 && samples[i - 1]!.size === s.size);
  if (stuck.length > 3 || short(samples.at(-1))) say(`tray content clipped and not growing for ${stuck.length} frames`);
  // The height goes one way and then back: it started for the wrong target.
  const sizes = samples.map((s) => s.size).filter((n): n is number => n !== undefined);
  let turns = 0;
  for (let i = 2; i < sizes.length; i++) if (Math.sign(sizes[i]! - sizes[i - 1]!) * Math.sign(sizes[i - 1]! - sizes[i - 2]!) < 0 && Math.abs(sizes[i]! - sizes[i - 1]!) > 1) turns++;
  if (turns > 0) say(`tray height changes direction ${turns} time(s)`);
  // A jump: more than a third of the whole change in one frame, in the middle of it.
  for (let i = 1; i < sizes.length; i++) {
    const step = Math.abs(sizes[i]! - sizes[i - 1]!);
    const whole = Math.abs(sizes.at(-1)! - sizes[0]!);
    if (grows && step > 40 && whole > 0 && step > whole * 0.6 && samples.length > 6) say(`tray height jumps ${Math.round(step)} px in one frame (frame ${i})`);
  }
  const last = samples.at(-1);
  if (last && last.flying > 0) say(`${last.flying} flying copy left behind`);
  if (last && last.trays > 1) say(`${last.trays} trays in the page at the end`);
}

for (const tier of TIERS) {
  const dir = join(OUT, `${tier}${phone ? "" : "-desktop"}`);
  if (!ONLY) rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  console.log(`\n${tier}${phone ? "" : " (desktop)"}`);
  const context = await browser.newContext({ viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: 1, isMobile: phone, hasTouch: phone, locale: "en-US", reducedMotion: tier === "none" ? "reduce" : "no-preference" });
  const page = await context.newPage();
  page.on("pageerror", (e) => console.log(`  [page error] ${e.message}`));
  if (tier === "light")
    await page.addInitScript(() => {
      window.requestAnimationFrame = (cb) => setTimeout(() => cb(performance.now()), 1000 / 30) as unknown as number;
    });
  const cdp = await context.newCDPSession(page);
  const tray = () => page.locator(".tray-layer:not([data-leaving]) .tray");
  const key = (k: string) => tray().locator(`.keypad:not([data-gone]) [data-key="${k}"]`).click();
  let n = 0;
  const rec = (name: string, action: () => Promise<unknown>, ms?: number) => record(page, cdp, dir, `${String(++n).padStart(2, "0")}-${name}`, action, ms);

  await page.goto(BASE);
  await page.locator(`html[data-motion="${tier}"]`).waitFor({ state: "attached", timeout: 8000 });
  await rec("tray-open-new-group", () => page.getByRole("button", { name: "New group" }).first().click());
  await page.getByLabel("What's it for?").fill("Lisbon trip");
  await page.getByLabel("Your name").fill("Alice");
  await rec("create-group-push", () => page.getByRole("button", { name: "Create group" }).click(), 900);
  await page.getByRole("button", { name: "Add people" }).click();
  for (const name of ["Bob", "Carol"]) {
    await page.getByPlaceholder("Add someone by name…").fill(name);
    await rec(`add-person-${name}`, () => page.getByRole("button", { name: "Add", exact: true }).click(), 700);
    await rec(`add-person-${name}-later`, () => page.locator(".tray-layer:not([data-leaving]) .tray").getByRole("button", { name: "Later" }).click(), 700);
  }
  await rec("pop-people-to-group", () => page.locator("#root").getByRole("button", { name: "Back", exact: true }).click(), 700);

  // The expense tray, step by step.
  await rec("tray-open-expense", () => page.getByRole("button", { name: "Add expense" }).click(), 800);
  await rec("type-digits", async () => {
    for (const k of ["1", "2", "3", "4", ".", "5", "0"]) await key(k), await page.waitForTimeout(140);
  }, 500);
  await rec("backspace-digits", async () => {
    for (let i = 0; i < 5; i++) await key("back"), await page.waitForTimeout(120);
  }, 500);
  await rec("next-focuses-description", () => tray().locator(".button.primary").click(), 700);
  await rec("type-description-object-pops", () => tray().locator(".what").pressSequentially("Taxi home", { delay: 60 }), 600);
  await rec("blur-description-pad-returns", () => tray().locator(".what").blur(), 700);
  await rec("step-to-payer", () => tray().locator(".chips .chip").nth(0).click(), 700);
  await rec("step-payer-pick-back", () => tray().locator(".person").nth(1).click(), 700);
  await rec("step-to-date", () => tray().locator(".chips .chip").last().click(), 800);
  await rec("date-month-earlier", () => tray().locator(".month-turn").first().click(), 500);
  await rec("date-month-later", () => tray().locator(".month-turn").last().click(), 500);
  // (Quick picks above the month were cut: a day in the month, the first one that can be picked.)
  await rec("date-pick-back", () => tray().locator(".day-cell:not(:disabled)").first().click(), 800);
  await rec("step-to-split", () => tray().locator(".chips .chip").nth(1).click(), 700);
  await rec("split-toggle-out", () => tray().locator(".person").nth(2).click(), 600);
  await rec("split-toggle-in", () => tray().locator(".person").nth(2).click(), 700);
  await rec("split-to-by-amount", () => tray().getByRole("radio").nth(1).click(), 800);
  await rec("split-type-per-person", async () => {
    await tray().locator(".person").nth(1).click();
    for (const k of ["back", "back", "back", "back", "back", "7", ".", "5"]) await key(k), await page.waitForTimeout(110);
  }, 500);
  await rec("split-back-to-equally", () => tray().getByRole("radio").nth(0).click(), 800);
  await rec("step-split-back", () => tray().locator(".tray-icon").click(), 700);
  await rec("step-to-objects", () => tray().locator(".entry-thing").click(), 700);
  await rec("objects-search", () => tray().locator(".search").pressSequentially("piz", { delay: 80 }), 500);
  await rec("objects-pick-back", () => tray().locator(".objects button").first().click(), 700);
  await rec("save-object-flies-to-list", () => tray().locator(".button.primary").click(), 1300);

  // Fast hands: open and close before it has arrived; step and step back; two expenses in a row.
  await rec("interrupt-open-then-close", async () => {
    await page.getByRole("button", { name: "Add expense" }).click();
    await page.waitForTimeout(120);
    await page.keyboard.press("Escape");
  }, 900);
  await rec("interrupt-open-close-open", async () => {
    await page.getByRole("button", { name: "Add expense" }).click();
    await page.waitForTimeout(150);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(100);
    await page.getByRole("button", { name: "Add expense" }).click({ force: true });
  }, 1100);
  await rec("interrupt-step-and-back", async () => {
    await tray().locator(".chips .chip").nth(1).click();
    await page.waitForTimeout(90);
    await tray().locator(".tray-icon").click();
  }, 900);
  await key("9");
  await tray().locator(".what").fill("Beer");
  await tray().locator(".what").blur();
  await page.waitForTimeout(300);
  await rec("save-second-expense", () => tray().locator(".button.primary").click(), 1300);

  // An existing expense: open, to the delete step, delete.
  await rec("open-existing", () => page.locator(".expenses li").first().click(), 800);
  await rec("edit-amount-label-morphs", async () => {
    for (const k of ["back", "1", "2"]) await key(k), await page.waitForTimeout(160);
  }, 600);
  await rec("step-to-delete", () => tray().locator(".text-button.quiet").click(), 700);
  await rec("delete-row-leaves", () => tray().locator(".button.danger").click(), 1100);

  // Tabs, pages, and going back mid-way.
  await rec("tab-balances", () => page.getByRole("tab").nth(1).click(), 500);
  await rec("tab-activity", () => page.getByRole("tab").nth(2).click(), 500);
  await rec("tab-expenses", () => page.getByRole("tab").nth(0).click(), 500);
  if (phone) {
    await rec("pop-group-to-list-name-flies", () => page.locator("#root").getByRole("button", { name: "Back", exact: true }).click(), 800);
    await rec("push-list-to-group-name-flies", () => page.locator(".group-row").first().click(), 800);
    await rec("interrupt-push-then-back", async () => {
      await page.locator("#root").getByRole("button", { name: "Back", exact: true }).click();
      await page.waitForTimeout(500);
      await page.locator(".group-row").first().click();
      await page.waitForTimeout(110);
      await page.goBack();
    }, 1000);
    await page.locator(".group-row").first().click();
    await page.waitForTimeout(500);
  }
  await rec("push-people", () => page.getByRole("button", { name: "People and sharing" }).click(), 800);
  await rec("tray-open-member", () => page.locator(".members li").nth(1).click(), 800);
  await rec("tray-close-scrim", () => (phone ? page.touchscreen.tap(30, 120) : page.mouse.click(30, 120)), 800);
  await page.locator("#root").getByRole("button", { name: "Back", exact: true }).click();
  await page.waitForTimeout(500);

  // Settling up: the one big moment.
  await rec("tab-to-balances-for-settle", () => page.getByRole("tab").nth(1).click(), 500);
  await rec("tray-open-settle", () => page.locator(".transfers .row-link").first().click(), 900);
  await rec("settle-to-amount", () => tray().locator(".figure-button").click(), 800);
  await rec("settle-amount-back", () => tray().locator(".tray-icon").click(), 800);
  const lastOne = (await page.locator(".transfers .row-link").count()) === 1;
  await rec(lastOne ? "settle-paid-all-settled-moment" : "settle-paid-coin-crosses-tray-leaves", () => tray().locator(".button.primary").click(), 2400);
  if (!lastOne) {
    await rec("tray-open-settle-last", () => page.locator(".transfers .row-link").first().click(), 900);
    await rec("settle-paid-all-settled-moment", () => tray().locator(".button.primary").click(), 2600);
  }
  await rec("moment-done", () => tray().locator(".button.primary").click(), 900);

  // The app's own tray, and its steps of very different heights.
  if (phone) await page.locator("#root").getByRole("button", { name: "Back", exact: true }).click();
  await page.waitForTimeout(500);
  await rec("tray-open-settings", () => page.getByRole("button", { name: "Settings" }).click(), 800);
  // (About is the last of the rows that open a step; the support link after it leaves the app.)
  await rec("settings-step-about", () => tray().locator("button.row-link").last().click(), 700);
  await rec("settings-step-back", () => tray().locator(".tray-icon").click(), 700);
  await rec("tray-close-settings", () => tray().locator(".tray-icon").click(), 800);
  await context.close();
}

await browser.close();
await darkroom.close();
writeFileSync(join(OUT, `findings${phone ? "" : "-desktop"}.txt`), findings.join("\n") + "\n");
console.log(`\n${findings.length ? `⚠️  ${findings.length} to look at` : "nothing flagged by the numbers"}; sheets in ${OUT}`);
