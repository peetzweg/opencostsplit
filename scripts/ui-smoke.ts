// Drives the real UI in headless Chrome at phone size (390 px), one browser context per device:
// a group made offline-first on one phone, shared, joined by link, expenses with each kind of split,
// balances that agree everywhere, an offline edit that syncs later, a refused change that's shown,
// settling up, a view-only link, another device, export. Against a built app it also checks the PWA:
// manifest, service worker, and loading with no network.
//   BASE=http://localhost:5175 pnpm ui            SHOTS=1 also saves screenshots to docs/screens/ (SHOTS=/a/folder: there)
import { mkdirSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { chromium, firefox, webkit, type Browser, type BrowserContext, type Locator, type Page } from "playwright-core";
import { unreadableInBoth } from "./readable.ts";

// The browsers run in UTC wherever the suite runs, as on CI: a new group's currency follows the time zone
// where the language doesn't say (an "en-US" phone in Berlin starts in euros, core/currencies.ts).
process.env.TZ = "UTC";
const BASE = (process.env.BASE ?? "http://localhost:5175").replace(/\/$/, "");
// SHOTS=1: into docs/screens; SHOTS=/some/folder: there instead, leaving the committed ones as they are.
const SHOTS = process.env.SHOTS ? (process.env.SHOTS.includes("/") ? process.env.SHOTS : join(import.meta.dirname, "../docs/screens")) : undefined;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
let failures = 0;
let checks = 0;
const check = (name: string, ok: unknown, detail?: unknown) => {
  checks++;
  console.log(`${ok ? "✅" : "❌"} ${name}${!ok && detail !== undefined ? `  → ${JSON.stringify(detail)}` : ""}`);
  if (!ok) failures++;
};
const seen = (p: Promise<unknown>) => p.then(() => true, () => false);
const visible = (page: Page, text: string | RegExp, timeout = 8000) => seen(page.getByText(text, typeof text === "string" ? { exact: true } : undefined).first().waitFor({ timeout }));
const gone = (page: Page, text: string | RegExp, timeout = 8000) => seen(page.getByText(text).first().waitFor({ state: "detached", timeout }));
/**
 * A screen worth a look: every line on it is read against what's behind it, in light and in dark (4.5:1,
 * 3:1 when large; scripts/readable.ts), and with SHOTS it's saved.
 */
const shot = async (page: Page, name: string) => {
  // Let a sheet finish sliding in, and a toast leave.
  await page.waitForTimeout(700);
  const faint = await unreadableInBoth(page);
  check(`${name}: every line on screen is readable, light and dark`, faint.light.length + faint.dark.length === 0, faint);
  if (!SHOTS) return;
  await page.screenshot({ path: join(SHOTS, `${name}.png`) });
};

const browser = await chromium.launch({ channel: "chrome", headless: true });
const contexts: BrowserContext[] = [];
/** A phone: 390 px wide, touch, its own storage. */
async function device(name: string, colorScheme: "light" | "dark" = "light", locale = "en-US") {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale, colorScheme, acceptDownloads: true });
  contexts.push(context);
  // (tsx wraps a named function in a helper the page doesn't have.)
  await context.addInitScript("window.__name = (f) => f");
  const page = await context.newPage();
  page.on("pageerror", (e) => console.log(`  [${name} page error] ${e.message}`));
  return page;
}

/**
 * Where a device stands with the server. The app only says so when it matters (changes waiting, view
 * only), so this reads the state off the element: `data-status`, and how many changes are waiting.
 */
const statusIs = (page: Page, status: "local" | "live" | "offline", pending?: number, timeout = 15_000) => seen(page.locator(`.status[data-status="${status}"]${pending === undefined ? "" : `[data-pending="${pending}"]`}`).first().waitFor({ state: "attached", timeout }));
/** What the app says about syncing, if anything. */
const statusText = async (page: Page) => ((await page.locator(".status").first().isVisible()) ? page.locator(".status").first().innerText() : "");
/** The clock on a row that hasn't reached the server yet. */
const waiting = (page: Page) => page.locator(".waiting");
const tab = (page: Page, name: "Expenses" | "Balances" | "Activity") => page.getByRole("tab", { name }).click();
const expenseRow = (page: Page, text: string) => page.locator(".expenses li", { hasText: text });
/** Wait until "my balance" reads a certain way. (Its digits roll, so the plain text is on `data-text`.) */
const balanceIs = (page: Page, text: string, timeout = 10_000) => seen(page.locator(`[data-testid="my-balance"][data-text*="${text}"]`).waitFor({ timeout }));
/** The tray that's up (not one that's on its way out). */
const tray = (page: Page) => page.locator(".tray-layer:not([data-leaving]) .tray");
/** Type on the app's own number pad. "<" is backspace. */
async function keys(page: Page, text: string) {
  // By what a key is, not what it's called: the decimal key reads "," on a German phone.
  for (const c of text) await tray(page).locator(`.keypad:not([data-gone]) [data-key="${c === "<" ? "back" : c}"]`).click();
}
/** What a figure in the tray reads: the amount being typed, or the total. */
const figure = (page: Page, which: "amount" | "total") => tray(page).getByTestId(which).locator("[data-text]").getAttribute("data-text");
/** One person's share in the split tray. */
const share = (page: Page, member: string) => tray(page).locator(`.people li[data-member="${member}"] [data-text]`).getAttribute("data-text");
/** By amount: type what one person owes, over whatever was there. */
async function amountFor(page: Page, member: string, amount: string) {
  await tray(page).getByRole("button", { name: `Amount for ${member}` }).click();
  await keys(page, "<<<<<<<<" + amount);
}
/**
 * Every caret on screen: the app's own (the bar after an amount) that can be seen, and whether a
 * real text field has the focus, which draws the system's. Together there must never be more than one.
 */
const carets = (page: Page) =>
  page.evaluate(() => {
    const own = [...document.querySelectorAll<HTMLElement>(".caret")].filter((el) => getComputedStyle(el).visibility === "visible" && el.getClientRects().length > 0);
    const active = document.activeElement;
    // (The pad's own field, where the focus waits with a mouse, draws no caret: ui/keypad.tsx.)
    const field = active instanceof HTMLInputElement && !active.readOnly && active.type !== "date" && !active.matches(".pad-field") ? 1 : 0;
    return { own: own.length, field, where: own.map((el) => (el.closest(".person") ? "person" : "amount")).join() };
  });
/** Whether an expense has this picture, in the tray or in the list. (In the tray the old one is still leaving for a moment.) */
const hasObject = (el: ReturnType<Page["locator"]>, id: string) => seen(el.locator(`img.thing[data-object="${id}"]`).first().waitFor({ timeout: 5000 }));
/** The balances tab as plain text per person, the same on every device ("(you)" aside). */
async function balancesOf(page: Page) {
  await tab(page, "Balances");
  await page.locator(".balances li").first().waitFor();
  const rows = await page.locator(".balances li").evaluateAll((els) => els.map((el) => `${el.getAttribute("data-member")}: ${el.querySelector(".right")?.textContent?.trim()}`));
  await tab(page, "Expenses");
  return rows.sort().join(" | ");
}

/** Open the expense tray, say what it's for and (unless the split will decide it) how much. */
async function startExpense(page: Page, description: string, amount?: string) {
  await page.locator(".dock").getByRole("button", { name: "Add expense" }).click();
  if (amount) await keys(page, amount);
  await tray(page).getByLabel("What for?").fill(description);
  await tray(page).getByLabel("What for?").blur();
}
/** The tray's one button: "Add €90.00", "Save €100.00", "Record €2.67". */
const save = (page: Page, verb: "Add" | "Save" | "Record" = "Add") => tray(page).getByRole("button", { name: new RegExp(`^${verb}\\b`) }).click();
/** Read the link out of the share sheet, then close it. */
async function linkFromSheet(page: Page) {
  await page.locator(".link-url").waitFor();
  const url = await page.locator(".link-url").inputValue();
  return url;
}
const closeSheet = (page: Page) => tray(page).getByRole("button", { name: "Close" }).click();
/** Back a step in a tray, and let the step that's leaving go. */
const trayBack = async (page: Page) => {
  await tray(page).getByRole("button", { name: "Back", exact: true }).click();
  await page.waitForTimeout(350);
};
/** Open the ways to invite, and pick one. */
async function inviteWith(page: Page, kind: "One person" | "A group chat" | "View only") {
  await page.getByRole("button", { name: "Invite with a link" }).click();
  await page.getByRole("button", { name: kind }).click();
}
const people = (page: Page) => page.getByRole("button", { name: "People and sharing" }).click();
/** What the space says about a link, asked the way a stranger who got it would. */
async function linkStatus(url: string) {
  const link = new URL(url);
  const res = await fetch(`${BASE}/api/spaces/${link.pathname.split("/")[2]}/preview`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token: link.hash.slice(1) }) });
  return ((await res.json()) as { preview?: { status?: string } }).preview?.status;
}
const backButton = (page: Page) => page.locator("#root").getByRole("button", { name: "Back", exact: true }).click();
/** Choose the currency in the app's own picker (ui/CurrencyPicker.tsx): open it from its row, type the code, Enter. */
async function pickCurrency(page: Page, code: string) {
  await page.locator("[data-currency-choice]").first().click();
  await page.getByRole("combobox").fill(code);
  await page.keyboard.press("Enter");
  await page.locator(`[data-currency-choice="${code}"]`).waitFor({ timeout: 5000 });
}

const alice = await device("alice");
const bob = await device("bob");
const carol = await device("carol");

// 1. First launch: no account, an empty list -------------------------------------------------------
await alice.addInitScript(() => {
  navigator.storage.persist = () => (((window as any).persistAsked = ((window as any).persistAsked ?? 0) + 1), Promise.resolve(true));
});
await alice.goto(BASE);
check("first launch needs no account: an empty list and what the app is for", await visible(alice, /see who owes whom/));
// Some checks measure text: none before the fonts are in. And say which face the body text is drawn in,
// so a measured check that fails on another machine says why (CI pins it to Inter, as on a Mac).
await alice.evaluate(() => document.fonts.ready);
{
  const cdp = await alice.context().newCDPSession(alice);
  await cdp.send("DOM.enable");
  await cdp.send("CSS.enable");
  const { root } = await cdp.send("DOM.getDocument");
  const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector: ".empty p, p" });
  const faces = nodeId ? (await cdp.send("CSS.getPlatformFontsForNode", { nodeId })).fonts.map((f) => f.familyName) : [];
  console.log(`– body text is drawn in ${faces.join(", ") || "(unknown)"}`);
  await cdp.detach();
}
await shot(alice, "home-empty");
check("nothing scrolls sideways at 390 px", (await alice.evaluate(() => document.documentElement.scrollWidth)) <= 390);

// The trays come after the first paint (ui/later.tsx) and still open at once: tapped the moment the first screen is there.
{
  const quick = await device("quick");
  await quick.goto(BASE);
  const button = quick.getByRole("button", { name: "New group" });
  await button.waitFor();
  const started = Date.now();
  await button.click();
  const opened = await seen(tray(quick).getByLabel("What's it for?").waitFor({ timeout: 3000 }));
  const ms = Date.now() - started;
  check("a tray opens at once, even tapped the moment the first screen is there", opened && ms < 400, `${ms} ms`);
  await quick.context().close();
}

// 2. A group made on this device only ----------------------------------------------------------------
await alice.getByRole("button", { name: "New group" }).click();
await alice.getByLabel("What's it for?").fill("Lisbon trip");
await pickCurrency(alice, "EUR");
await alice.getByLabel("Your name").fill("Alice");
check("inputs are 16 px, so iOS doesn't zoom the page on focus", await alice.evaluate(() => [...document.querySelectorAll("input, select")].every((el) => parseFloat(getComputedStyle(el).fontSize) >= 16)));
await alice.getByRole("button", { name: "Create group" }).click();
check("a new group opens on this device only, and has nothing to say about syncing", (await visible(alice, "Nothing yet")) && (await statusIs(alice, "local")) && (await statusText(alice)) === "");
await alice.getByRole("button", { name: "Add people" }).click();
await alice.getByPlaceholder("Add someone by name…").fill("Carol");
await alice.getByRole("button", { name: "Add", exact: true }).click();
// 5 (round 7). Added by name, the next thing is their link: offered at once, with a quiet way out.
check("adding someone by name offers their link straight away", (await seen(tray(alice).getByRole("button", { name: "Send Carol their link" }).waitFor({ timeout: 5000 }))) && (await tray(alice).getAttribute("aria-label")) === "Carol" && (await tray(alice).getByRole("button", { name: "Later" }).count()) === 1);
check("…as the tray's one black button", (await tray(alice).locator(".button.primary").count()) === 1);
await shot(alice, "round7-link-after-adding");
await tray(alice).getByRole("button", { name: "Later" }).click();
await alice.locator(".tray-layer").waitFor({ state: "detached" });
check("…and Later leaves the group on this device only: no link was made", await statusIs(alice, "local"));
check("avatars carry two letters", (await alice.locator('.members li[data-member="Alice"] .avatar').innerText()) === "Al" && (await alice.locator('.members li[data-member="Carol"] .avatar').innerText()) === "Ca");
check("before sharing, alice adds Carol by name", await seen(alice.locator(".members li", { hasText: /Carol.*not joined yet/ }).waitFor({ timeout: 5000 })));
// 2 (round 7). Joined or not, on this screen and no other: a dashed, empty circle and the line under the name.
const circle = (page: Page, member: string) => page.locator(`.members li[data-member="${member}"] .avatar`).evaluate((el) => ({ hollow: el.hasAttribute("data-hollow"), dashed: getComputedStyle(el).outlineStyle === "dashed", filled: getComputedStyle(el).backgroundColor !== "rgba(0, 0, 0, 0)" }));
check("someone who hasn't joined has a dashed, empty circle; someone who has, a filled one", JSON.stringify([await circle(alice, "Carol"), await circle(alice, "Alice")]) === JSON.stringify([{ hollow: true, dashed: true, filled: false }, { hollow: false, dashed: false, filled: true }]), [await circle(alice, "Carol"), await circle(alice, "Alice")]);
await backButton(alice);
// The amount goes in on the app's own pad, and reads the way money is written.
await alice.locator(".dock").getByRole("button", { name: "Add expense" }).click();
await keys(alice, "1234.5");
check("the pad types the amount, and separators move in as it grows", (await figure(alice, "amount")) === "1234.5" && (await tray(alice).locator(".typed").getAttribute("data-shown")) === "1,234.5", await tray(alice).locator(".typed").getAttribute("data-shown"));
check("no more decimals than the currency has", (await keys(alice, "07"), await figure(alice, "amount")) === "1234.50");
await keys(alice, "<<<<<<<90");
check("typing an amount, there's one caret: the amount's", JSON.stringify(await carets(alice)) === JSON.stringify({ own: 1, field: 0, where: "amount" }), await carets(alice));
check("with an amount but no word for it, the button says Next, not Add", (await tray(alice).getByRole("button", { name: "Next" }).count()) === 1 && (await tray(alice).getByRole("button", { name: /^Add/ }).count()) === 0);
await tray(alice).getByRole("button", { name: "Next" }).click();
check("…and Next goes to what's missing: the description, with nothing added yet", (await tray(alice).getByLabel("What for?").evaluate((el) => el === document.activeElement)) && alice.url().endsWith("/add") && (await alice.locator(".expenses li").count()) === 0);
await tray(alice).getByLabel("What for?").fill("Dinner");
check("in the description there's still one caret: the field's own, and the amount's is gone", JSON.stringify(await carets(alice)) === JSON.stringify({ own: 0, field: 1, where: "" }), await carets(alice));
await tray(alice).getByLabel("What for?").blur();
check("…and it's back at the amount when the field is left", (await carets(alice)).own === 1 && (await carets(alice)).field === 0, await carets(alice));
check("only with both does it say what it will add", (await seen(tray(alice).getByRole("button", { name: "Add €90.00" }).waitFor({ timeout: 3000 }))) && (await tray(alice).getByRole("button", { name: "Next" }).count()) === 0);
check("an expense gets a picture from what it's called", await hasObject(tray(alice), "restaurant-meal"));
await tray(alice).getByRole("button", { name: "For everyone" }).click();
check("the split tray shows each person's share", (await share(alice, "Carol")) === "€45.00" && (await share(alice, "Alice")) === "€45.00");
await tray(alice).getByRole("button", { name: "Carol", exact: true }).click();
check("…tap someone out and the rest is shared again; tap them back in", (await share(alice, "Alice")) === "€90.00" && (await tray(alice).getByRole("button", { name: "Carol", exact: true }).click(), await share(alice, "Carol")) === "€45.00");
await trayBack(alice);
await save(alice);
check("an expense split equally lands in the list", await seen(expenseRow(alice, "Dinner").waitFor()));
check("…with what it means for you", (await expenseRow(alice, "Dinner").innerText()).includes("+€45.00") && (await balanceIs(alice, "€45.00")));
check("the top of the group is three things: a label, your figure, and one line saying who it's from", (await alice.locator(".hero > *").evaluateAll((els) => els.map((el) => el.className).join())) === "hero-label,hero-figure,hero-with" && (await alice.getByTestId("settles-with").innerText()) === "from Carol", await alice.locator(".hero").innerText());
await tab(alice, "Balances");
check("what the group has spent is said once, quietly, under the balances", (await alice.getByTestId("total-spent").innerText()) === "€90.00 spent in total" && (await alice.getByText(/spent in total/).count()) === 1 && (await alice.getByTestId("total-spent").evaluate((el) => parseFloat(getComputedStyle(el).fontSize) <= 15)), await alice.getByTestId("total-spent").innerText());
await tab(alice, "Expenses");
check("the first write asks the browser to keep the storage, once", (await alice.evaluate(() => (window as any).persistAsked)) === 1);
check("a local group has nothing waiting to sync", (await waiting(alice).count()) === 0 && (await statusText(alice)) === "");
await alice.reload();
check("it all survives a reload (IndexedDB)", (await seen(expenseRow(alice, "Dinner").waitFor())) && (await balanceIs(alice, "€45.00")));

// 3. Share: the group goes online, an invite link appears ------------------------------------------
await people(alice);
await shot(alice, "people");
await inviteWith(alice, "One person");
const bobLink = await linkFromSheet(alice);
check("sharing makes an invite link with the token after the #", /\/join\/[0-9a-f]{32}#[\w-]{20,}$/.test(bobLink), bobLink);
check("…with a QR code and a copy button", (await alice.locator(".qr").count()) === 1 && (await alice.getByRole("button", { name: "Copy link" }).count()) === 1);
await shot(alice, "share-link");
await closeSheet(alice);
check("the group is live, what was made offline is on the server, and that goes without saying", (await statusIs(alice, "live", 0)) && (await waiting(alice).count()) === 0 && (await statusText(alice)) === "");
check("no cookie was set: the device holds a key instead", (await alice.context().cookies()).length === 0);
await backButton(alice);

// 4. Bob opens the link ------------------------------------------------------------------------------
await bob.goto(bobLink);
check("the join screen previews the group: who invited, its name, its currency", (await visible(bob, "Lisbon trip")) && (await visible(bob, /Alice invited you to/)) && (await visible(bob, /2 people · EUR/)));
await bob.getByLabel("Your name").fill("Bob");
await shot(bob, "join");
await bob.getByRole("button", { name: "Join group" }).click();
check("bob lands in the group and sees alice's expense", (await seen(expenseRow(bob, "Dinner").waitFor({ timeout: 10_000 }))) && !/[+\-−]€/.test(await expenseRow(bob, "Dinner").innerText()));

// 5. The other two kinds of split ---------------------------------------------------------------------
// By amount: nobody types the total. Each person's amount goes in, and the total is what they come to.
await startExpense(bob, "Taxi");
check("the picture follows the words", await hasObject(tray(bob), "taxi"));
await tray(bob).getByRole("button", { name: "Next" }).click();
check("with no amount there's nothing to add yet, and the button doesn't say there is", bob.url().endsWith("/add") && (await tray(bob).count()) === 1 && (await tray(bob).getByRole("button", { name: /^Add/ }).count()) === 0);
await tray(bob).getByRole("button", { name: "For everyone" }).click();
await tray(bob).getByRole("radio", { name: "By amount" }).click();
check("by amount starts at nothing", (await figure(bob, "total")) === "€0.00");
await amountFor(bob, "Alice", "10");
check("one amount in, and the total is that amount", (await figure(bob, "total")) === "€10.00");
await amountFor(bob, "Bob", "14");
check("a second, and the total is their sum", (await figure(bob, "total")) === "€24.00" && (await tray(bob).getByRole("button", { name: "Add €24.00" }).count()) === 1);
await amountFor(bob, "Bob", "15");
check("change one, and the total follows", (await figure(bob, "total")) === "€25.00");
check("by amount, the one caret is in the row being typed into", JSON.stringify(await carets(bob)) === JSON.stringify({ own: 1, field: 0, where: "person" }), await carets(bob));
// A short list in a tray doesn't scroll, keeps its room under the last row (where a ring is drawn), and has no fade.
// (Once the digits just typed have rolled into place: mid-roll a digit reaches a pixel past its row.)
await bob.waitForTimeout(1200);
const shortList = await tray(bob).locator(".people.tray-scroll").evaluate((el) => {
  const last = el.querySelector(":scope > li:last-child")!.getBoundingClientRect();
  return { scrolls: el.scrollHeight - el.clientHeight, under: Math.round(el.getBoundingClientRect().bottom - last.bottom), fade: getComputedStyle(el, "::after").opacity, height: el.getBoundingClientRect().height, max: getComputedStyle(el).maxHeight, rows: [...el.children].map((li) => +li.getBoundingClientRect().height.toFixed(2)) };
});
check("a short list in a tray doesn't scroll, keeps room under its last row for the focus ring, and has no fade", shortList.scrolls === 0 && shortList.under >= 5 && shortList.fade === "0", shortList);
await shot(bob, "split-by-amount");
await trayBack(bob);
check("…and back on the first tray, where the total can't be typed, there's none", (await carets(bob)).own === 0, await carets(bob));
check("back on the first tray the total is the sum, and there's no pad to overtype it", (await figure(bob, "amount")) === "€25.00" && (await tray(bob).locator(".keypad").count()) === 0 && (await tray(bob).getByRole("button", { name: "By amount" }).count()) === 1);
await shot(bob, "add-expense");
await save(bob);
check("bob's taxi, split by amount, appears on alice's phone live", (await seen(expenseRow(alice, "Taxi").waitFor({ timeout: 10_000 }))) && (await expenseRow(alice, "Taxi").innerText()).includes("€10.00") && (await expenseRow(alice, "Taxi").innerText()).includes("Bob paid €25.00"));
check("…with its picture", await hasObject(expenseRow(alice, "Taxi"), "taxi"));

// A total typed first, then split by amount: it starts from the equal split, and from there the amounts decide.
await startExpense(alice, "Wine", "10");
await tray(alice).getByRole("button", { name: "Choose a picture" }).click();
// The list of pictures stops partway down a row, so that row says there's more; it blurs out under a fade that's drawn.
const pictures = await tray(alice).locator(".picker").evaluate((el) => {
  const bottom = el.getBoundingClientRect().bottom;
  const cut = [...el.querySelectorAll(".objects li")].map((li) => li.getBoundingClientRect()).find((r) => r.top < bottom && r.bottom > bottom);
  const layer = getComputedStyle(el.querySelector(".picker-fade > i")!);
  return { cut: cut ? +((bottom - cut.top) / cut.height).toFixed(2) : 0, blur: layer.backdropFilter ?? (layer as unknown as { webkitBackdropFilter: string }).webkitBackdropFilter };
});
check("the pictures stop partway down a row, so there's plainly more, and blur out at the foot", pictures.cut >= 0.35 && pictures.cut <= 0.85 && /blur/.test(pictures.blur), pictures);
await tray(alice).getByLabel("Search pictures").fill("pizza");
check("searching for a picture, the search field has the only caret", (await tray(alice).getByLabel("Search pictures").focus(), JSON.stringify(await carets(alice))) === JSON.stringify({ own: 0, field: 1, where: "" }), await carets(alice));
await tray(alice).getByRole("button", { name: "Pizza", exact: true }).click();
check("a picture can be chosen by hand", await hasObject(tray(alice), "pizza"));
await tray(alice).getByRole("button", { name: "For everyone" }).click();
await tray(alice).getByRole("radio", { name: "By amount" }).click();
check("switching to amounts keeps the total and starts everyone at their equal share", (await figure(alice, "total")) === "€10.00" && [await share(alice, "Alice"), await share(alice, "Bob"), await share(alice, "Carol")].sort().join() === "3.33,3.33,3.34");
await amountFor(alice, "Carol", "");
await amountFor(alice, "Alice", "3.33");
await amountFor(alice, "Bob", "6.67");
check("the amounts add up to the cent", (await figure(alice, "total")) === "€10.00");
await save(alice);
check("alice's wine appears on bob's phone with his part of it", (await seen(expenseRow(bob, "Wine").waitFor({ timeout: 10_000 }))) && (await expenseRow(bob, "Wine").innerText()).includes("€6.67"));
check("…and the picture she chose, not the one the word would give", await hasObject(expenseRow(bob, "Wine"), "pizza"));

// 5b. You teach it: "Kolo" is a café. Pick the coffee once, and it's coffee from then on ------------------
const pictureIn = (page: Page) => tray(page).locator(".entry-thing > :not([data-leaving]) img.thing").getAttribute("data-object");
await startExpense(alice, "Kolo", "4.20");
check("a name nobody knows gets the neutral picture", await hasObject(tray(alice), "receipt"));
await tray(alice).getByRole("button", { name: "Choose a picture" }).click();
check("the picker says a pick is remembered for the name", await visible(alice, "“Kolo” gets the one you pick, from now on."));
await tray(alice).getByLabel("Search pictures").fill("kaff");
check("…and finds the coffee by its German name", (await tray(alice).locator(".objects button").first().getAttribute("aria-label")) === "Coffee");
await tray(alice).getByRole("button", { name: "Coffee", exact: true }).click();
check("one tap, and it's back with the coffee", await hasObject(tray(alice), "coffee"));
await save(alice);
check("bob sees Kolo as coffee too: the expense keeps the picture", (await seen(expenseRow(bob, "Kolo").waitFor({ timeout: 10_000 }))) && (await hasObject(expenseRow(bob, "Kolo"), "coffee")));
await startExpense(alice, "kollo Kaffee", "3.90");
check("from then on, written any way, Kolo is coffee", (await pictureIn(alice)) === "coffee");
await closeSheet(alice);
await startExpense(bob, "Kolo", "2");
check("…and the group learned it: on bob's phone the next Kolo is coffee", (await pictureIn(bob)) === "coffee");
await closeSheet(bob);
await alice.reload();
await startExpense(alice, "KOLO, Sonntag", "5");
check("…after a reload too", (await pictureIn(alice)) === "coffee");
await closeSheet(alice);
await alice.context().setOffline(true);
await startExpense(alice, "Café Kolo", "3");
check("…and with no network", (await pictureIn(alice)) === "coffee");
await closeSheet(alice);
await alice.context().setOffline(false);
await alice.locator(".tray-layer").waitFor({ state: "detached" });
// (Kolo goes again, so the balances below are as they were.)
await expenseRow(alice, "Kolo").click();
await tray(alice).getByRole("button", { name: "Delete", exact: true }).click();
await tray(alice).getByRole("button", { name: "Delete expense" }).click();
await expenseRow(bob, "Kolo").waitFor({ state: "detached", timeout: 10_000 });

// 6. Carol claims the name alice added for her -------------------------------------------------------
await people(alice);
await alice.locator(".members li", { hasText: "Carol" }).click();
// 1 and 3 (round 7). The button says what it does, the note says what the link does, and sending it again leaves one that works.
await alice.getByRole("button", { name: "Send Carol their link" }).click();
const carolFirst = await linkFromSheet(alice);
check("a personal link says whose it is and what opening it does", (await tray(alice).getAttribute("aria-label")) === "Carol’s link" && (await visible(alice, "Whoever opens it joins as Carol. Works once, for 7 days.")));
await closeSheet(alice);
await alice.locator(".members li", { hasText: "Carol" }).click();
await alice.getByRole("button", { name: "Send Carol their link" }).click();
await alice.locator(`.link-url:not([value="${carolFirst}"])`).waitFor();
const carolLink = await linkFromSheet(alice);
await closeSheet(alice);
await backButton(alice);
const stale = await device("stale");
await stale.goto(carolFirst);
check("sent again, it's a new link, and the one before no longer works", carolLink !== carolFirst && (await visible(stale, "This invite link was revoked")));
await stale.context().close();
await carol.goto(carolLink);
check("carol's link knows who she is", (await visible(carol, /already added you as Carol/)) && (await carol.getByLabel("Your name").inputValue()) === "Carol");
await carol.getByRole("button", { name: "Join as Carol" }).click();
check("she joins as that person and already owes her half of dinner", await balanceIs(carol, "€45.00"));
check("…and alice sees her as joined", (await people(alice), await seen(alice.locator(".members li", { hasText: "Carol" }).filter({ hasNotText: "not joined yet" }).waitFor({ timeout: 8000 }))));
await backButton(alice);

// 7. Everyone agrees on the balances -----------------------------------------------------------------
const [ba, bb, bc] = [await balancesOf(alice), await balancesOf(bob), await balancesOf(carol)];
check("the balances are the same on all three phones", ba === bb && bb === bc, [ba, bb, bc]);
check("…and right: alice +41.67, bob +3.33, carol −45.00", ba === "Alice: +€41.67 | Bob: +€3.33 | Carol: −€45.00", ba);

await shot(alice, "group");

// 7b. One figure at the top, yours; everyone else's is under Balances ------------------------------------------
check("the group's screen is about one figure: yours, with one line under it", (await balanceIs(alice, "€41.67")) && (await alice.locator(".hero-figure").count()) === 1 && (await alice.getByTestId("settles-with").innerText()) === "from Carol", await alice.locator(".hero").innerText());
check("…and nothing beside it to swipe to: no dots, no second page", (await alice.locator(".hero-dots, .hero-pages, .hero-page, .hero button").count()) === 0);
await tab(alice, "Balances");
check("what everyone paid and what their share was is under the balances, a line each, and the total once", (await alice.getByTestId("paid-share").evaluateAll((els) => els.length === 3 && els.every((el) => /^Paid €[\d.,]+ · share €[\d.,]+$/.test(el.textContent ?? "")))) && (await alice.getByTestId("total-spent").innerText()) === "€125.00 spent in total", await alice.getByTestId("paid-share").allInnerTexts());
await tab(alice, "Expenses");

// 8. Offline: an edit that syncs later ---------------------------------------------------------------
await bob.context().setOffline(true);
check("the phone knows at once that it's offline, and with nothing waiting says nothing", (await statusIs(bob, "offline")) && (await statusText(bob)) === "");
await startExpense(bob, "Coffee", "6");
await save(bob);
check("offline, bob still adds an expense, marked as waiting", (await seen(expenseRow(bob, "Coffee").waitFor())) && (await expenseRow(bob, "Coffee").locator(".waiting").count()) === 1);
check("the clock on the entry says it isn't sent yet, and nothing under the figure counts it", (await statusIs(bob, "offline", 1)) && (await statusText(bob)) === "" && (await expenseRow(bob, "Coffee").locator(".waiting").getAttribute("aria-label")) === "Not sent yet" && (await bob.locator(".status:visible, .hero p:has-text('sent'), .hero p:has-text('sync')").count()) === 0);
check("alice doesn't have it yet", (await expenseRow(alice, "Coffee").count()) === 0);
await shot(bob, "offline");
await bob.context().setOffline(false);
check("back online, it reaches alice", await seen(expenseRow(alice, "Coffee").waitFor({ timeout: 20_000 })));
check("…and nothing is waiting on bob's phone any more", (await statusIs(bob, "live", 0)) && (await seen(waiting(bob).first().waitFor({ state: "detached", timeout: 8000 }))) && (await statusText(bob)) === "");

// 9. Only whoever added an expense changes it; a change the server refuses is shown, not dropped -------
// Bob's taxi, on alice's phone: hers to look at, not to change (core/rules.ts).
await expenseRow(alice, "Taxi").click();
const readOnly = async (page: Page) => ({
  field: await tray(page).getByLabel("What for?").count(),
  keypad: await tray(page).locator(".keypad").count(),
  buttons: await tray(page).locator(".button, .chip, .text-button").count(),
  note: await tray(page).locator(".footnote").allInnerTexts(),
});
check("someone else's expense opens to look at: no field, no keys, no delete, nothing to press but Close, and one quiet line saying who added it", (await seen(tray(alice).getByText("Added by Bob").waitFor({ timeout: 5000 }))) && JSON.stringify(await readOnly(alice)) === JSON.stringify({ field: 0, keypad: 0, buttons: 0, note: ["Added by Bob"] }) && (await tray(alice).getByRole("button").allInnerTexts()).length === 1, await readOnly(alice));
await shot(alice, "someone-elses-expense");
await tray(alice).getByRole("button", { name: "Close" }).click();
await alice.locator(".tray-layer").waitFor({ state: "detached" });
await expenseRow(bob, "Taxi").click();
check("…and on bob's, who added it, it opens for editing as before, with Delete", (await seen(tray(bob).getByLabel("What for?").waitFor({ timeout: 5000 }))) && (await tray(bob).getByRole("button", { name: "Delete", exact: true }).count()) === 1 && (await tray(bob).locator(".footnote").count()) === 0);
await tray(bob).getByRole("button", { name: "Close" }).click();
await bob.locator(".tray-layer").waitFor({ state: "detached" });
// An older build offered to change anyone's: its edit of alice's dinner, waiting on bob's phone while he's offline.
await bob.context().setOffline(true);
await statusIs(bob, "offline");
await bob.evaluate(async () => {
  const req = <T,>(r: IDBRequest<T>) => new Promise<T>((ok, no) => ((r.onsuccess = () => ok(r.result)), (r.onerror = () => no(r.error))));
  const db = await req(indexedDB.open("spaces-kit"));
  const all = (await req(db.transaction("ops").objectStore("ops").getAll())) as { spaceId: string; id: string; kind: string; body: any; seq?: number }[];
  const add = all.find((op) => op.kind === "expense.add" && op.body?.description === "Dinner")!;
  const latest = all.filter((op) => op.spaceId === add.spaceId && (op.id === add.id || op.body?.id === add.id)).sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0)).at(-1)!;
  const space = (await req(db.transaction("spaces").objectStore("spaces").get(add.spaceId))) as { me: string };
  const { id: _id, ...body } = latest.body;
  const tx = db.transaction(["ops", "meta"], "readwrite");
  const n = (((await req(tx.objectStore("meta").get("n"))) as number | undefined) ?? 0) + 1;
  tx.objectStore("meta").put(n, "n");
  tx.objectStore("ops").put({ spaceId: add.spaceId, id: crypto.randomUUID(), kind: "expense.edit", body: { id: add.id, ...body, description: "Dinner for two" }, at: Date.now(), author: space.me, pending: 1, n });
  await new Promise((ok) => (tx.oncomplete = ok));
  db.close();
});
await bob.reload();
check("offline, the old build's edit shows on bob's phone, waiting", (await seen(expenseRow(bob, "Dinner for two").waitFor({ timeout: 8000 }))) && (await expenseRow(bob, "Dinner for two").locator(".waiting").count()) === 1);
await bob.context().setOffline(false);
check("back online, bob is told his edit didn't go through, and why", (await visible(bob, /Changing "Dinner for two" didn't go through/, 20_000)) && (await visible(bob, /Only whoever added it can change it/)));
check("…and alice's dinner is as she left it, on both phones", (await seen(expenseRow(bob, "Dinner for two").waitFor({ state: "detached", timeout: 8000 }))) && (await seen(expenseRow(bob, "Dinner").waitFor())) && (await expenseRow(alice, "Dinner for two").count()) === 0);
await bob.reload();
check("the notice survives a reload", await visible(bob, /didn't go through/));
await bob.getByRole("button", { name: "Dismiss" }).click();
check("…until it's dismissed", await gone(bob, /didn't go through/));
// Bob's own taxi, changed offline, goes through when he's back.
await bob.context().setOffline(true);
await statusIs(bob, "offline");
await expenseRow(bob, "Taxi").click();
await tray(bob).getByLabel("What for?").fill("Taxi home");
await save(bob, "Save");
await bob.context().setOffline(false);
check("bob's own taxi, changed offline, reaches alice", (await seen(expenseRow(alice, "Taxi home").waitFor({ timeout: 20_000 }))) && (await statusIs(bob, "live", 0)));
await expenseRow(bob, "Taxi home").click();
await tray(bob).getByRole("button", { name: "Delete", exact: true }).click();
await tray(bob).getByRole("button", { name: "Delete expense" }).click();
check("…and so does deleting it", await gone(alice, "Taxi home", 10_000));

// 10. Settle up ----------------------------------------------------------------------------------------
// Dinner 90 (alice, for alice and carol), wine 10 (alice; alice 1 share, bob 2), coffee 6 (bob, three ways).
const after = await balancesOf(alice);
check("balances after the offline round: alice +49.67, bob −2.67, carol −47.00", after === "Alice: +€49.67 | Bob: −€2.67 | Carol: −€47.00" && after === (await balancesOf(carol)), after);
await tab(alice, "Balances");
check("who owes whom, in the fewest payments", (await seen(alice.locator(".transfers li").nth(1).waitFor())) && (await alice.locator(".transfers li").count()) === 2 && (await seen(alice.locator(".transfers li", { hasText: /Carol pays you.*€47\.00/ }).waitFor())) && (await seen(alice.locator(".transfers li", { hasText: /Bob pays you.*€2\.67/ }).waitFor())));
await shot(alice, "group-balances");
await tab(bob, "Balances");
await bob.locator(".transfers li", { hasText: "You pay Alice" }).click();
check("a line under 'To settle up' opens that payment: who, whom, how much, and one button that says what it does", (await seen(tray(bob).locator('.settle[data-from="Bob"][data-to="Alice"]').waitFor({ timeout: 5000 }))) && (await tray(bob).locator(".settle-line").innerText()) === "You pay Alice" && (await tray(bob).getByTestId("settle-amount").getAttribute("data-text")) === "€2.67" && (await tray(bob).getByRole("button", { name: "Paid €2.67" }).count()) === 1 && (await tray(bob).locator(".button.primary").count()) === 1);
await shot(bob, "settle-up");
await tray(bob).getByRole("button", { name: "Paid €2.67" }).click();
check("recorded, the tray goes, the line it settled is gone from the balances, and the payment is in the list", (await seen(bob.locator(".tray-layer").waitFor({ state: "detached", timeout: 5000 }))) && (await seen(bob.locator(".transfers li", { hasText: "You pay Alice" }).waitFor({ state: "detached", timeout: 5000 }))) && (await tab(bob, "Expenses"), await seen(bob.locator(".expenses li", { hasText: "You paid Alice" }).waitFor({ timeout: 5000 }))));
await shot(bob, "settled");
check("someone who's square says so in the same place, with no line under it", (await bob.getByTestId("my-balance").getAttribute("data-text")) === "You're settled" && (await bob.getByTestId("settles-with").count()) === 0);
check("bob is settled up, on his phone and on alice's", (await balanceIs(bob, "You're settled")) && (await seen(alice.locator('.balances li[data-member="Bob"]', { hasText: "settled" }).waitFor({ timeout: 10_000 }))));
check("one payment is left to make", (await alice.locator(".transfers li").count()) === 1);
await tab(alice, "Activity");
check("the activity list says who did what", (await visible(alice, /Bob paid you/)) && (await visible(alice, /You deleted/)) && (await visible(alice, /Bob joined/)) && (await visible(alice, /You added Carol/)));
await shot(alice, "activity");
await tab(alice, "Expenses");
check("the payment is in the list too", await seen(alice.locator(".expenses li", { hasText: "Bob paid you" }).waitFor()));
await alice.locator(".expenses li", { hasText: "Bob paid you" }).click();
check("bob's payment opens on alice's phone with who recorded it, and nothing to take it back", (await seen(tray(alice).getByText("Added by Bob").waitFor({ timeout: 5000 }))) && (await tray(alice).getByRole("button", { name: "Take it back" }).count()) === 0 && (await tray(alice).locator(".button").count()) === 0);
await tray(alice).getByRole("button", { name: "Close" }).click();
await alice.locator(".tray-layer").waitFor({ state: "detached" });
await bob.locator(".expenses li", { hasText: "You paid Alice" }).click();
check("…and on bob's, who recorded it, he can take it back", (await seen(tray(bob).getByRole("button", { name: "Take it back" }).waitFor({ timeout: 5000 }))) && (await tray(bob).locator(".footnote").count()) === 0);
await tray(bob).getByRole("button", { name: "Close" }).click();
await bob.locator(".tray-layer").waitFor({ state: "detached" });

// 11. Editing ---------------------------------------------------------------------------------------------
await expenseRow(alice, "Dinner").click();
check("editing an expense: one caret, at the amount", JSON.stringify(await carets(alice)) === JSON.stringify({ own: 1, field: 0, where: "amount" }), await carets(alice));
await tray(alice).getByLabel("What for?").focus();
check("…and in its description, only the field's", JSON.stringify(await carets(alice)) === JSON.stringify({ own: 0, field: 1, where: "" }), await carets(alice));
await tray(alice).getByLabel("What for?").blur();
await alice.waitForTimeout(250);
await keys(alice, "<<100");
await save(alice, "Save");
check("…and the total under the balances follows an edit", (await tab(alice, "Balances"), await seen(alice.locator('[data-testid="total-spent"]', { hasText: "€116.00 spent in total" }).waitFor({ timeout: 5000 }))) && (await tab(alice, "Expenses"), true));
check("alice corrects dinner to 100; carol's phone follows", (await balanceIs(carol, "€52.00")) && (await expenseRow(carol, "Dinner").innerText()).includes("€100.00"));

// 12. A view-only link ------------------------------------------------------------------------------------
await people(alice);
await inviteWith(alice, "View only");
const viewLink = await linkFromSheet(alice);
await closeSheet(alice);
const dave = await device("dave", "dark");
await dave.goto(viewLink);
check("a view-only link says so before opening", await visible(dave, /view only/));
await dave.getByRole("button", { name: "Open (view only)" }).click();
check("the watcher sees expenses and names, live", (await seen(expenseRow(dave, "Dinner").waitFor({ timeout: 10_000 }))) && (await expenseRow(dave, "Dinner").innerText()).includes("Alice paid") && (await statusIs(dave, "live")) && (await statusText(dave)) === "View only");
check("…and has no way to add anything", (await dave.getByRole("button", { name: "Add expense" }).count()) === 0);
check("a watcher's headline already is the total, so it isn't said again under the balances", (await dave.getByTestId("my-balance").getAttribute("data-text")) === "€116.00" && (await tab(dave, "Balances"), await dave.locator(".balances li").first().waitFor(), await dave.getByTestId("total-spent").count()) === 0 && (await tab(dave, "Expenses"), true));
await shot(dave, "view-only-dark");

// 13. Another device: the same person, a key of its own -------------------------------------------------
await alice.getByRole("button", { name: "Use on another device" }).click();
await alice.getByRole("button", { name: "Make a link" }).click();
const transfer = await linkFromSheet(alice);
await closeSheet(alice);
check("'Use on another device' makes a transfer link", /\/transfer#[0-9a-f]{32}\.[\w-]+$/.test(transfer), transfer);
const phone2 = await device("alice-2");
await phone2.goto(transfer);
await phone2.getByRole("button", { name: "Add it" }).click();
await phone2.getByRole("button", { name: "Show my groups" }).click();
check("the second device lists the group with alice's balance", (await visible(phone2, "Lisbon trip")) && (await seen(phone2.locator(".groups li", { hasText: "You're owed €52.00" }).filter({ hasText: "+€52.00" }).waitFor({ timeout: 10_000 }))));
await phone2.getByText("Lisbon trip").click();
check("…and is alice there", (await balanceIs(phone2, "€52.00")) && (await people(phone2), await visible(phone2, /Alice/)) && (await phone2.locator(".members li", { hasText: "(you)" }).innerText()).includes("Alice"));

// 14. Export ----------------------------------------------------------------------------------------------
const [download] = await Promise.all([alice.waitForEvent("download"), alice.getByRole("button", { name: "Export as CSV" }).click()]);
const csv = await readFile((await download.path())!, "utf8");
check("the CSV export has every expense, the payment and the balances", download.suggestedFilename() === "Lisbon-trip.csv" && csv.startsWith("Date,Type,Description,Paid by,Amount,Currency,Alice,Carol,Bob") && /Expense,Dinner,Alice,100\.00,EUR,50\.00,50\.00,/.test(csv) && /Payment,Bob paid Alice/.test(csv) && /,Balance,/.test(csv), csv);

// 15. Renaming and the currency: at once, everywhere -----------------------------------------------------
await alice.locator('input[name="title"]').fill("Lisbon 2026");
await alice.locator('input[name="title"]').press("Enter");
check("renaming the group reaches the others", (await backButton(alice), await visible(alice, "Lisbon 2026")) && (await visible(carol, "Lisbon 2026")));

// 15b. An experiment behind a switch: animals for avatars ------------------------------------------------------
{
  const faces = (page: Page) => page.locator(".balances .avatar").evaluateAll((els) => els.map((el) => el.getAttribute("data-animal") ?? el.textContent).join());
  await tab(alice, "Balances");
  check("by default avatars are initials", /^[A-Za-z,]+$/.test(await faces(alice)) && (await alice.locator(".avatar[data-animal]").count()) === 0, await faces(alice));
  await shot(alice, "avatars-initials");
  // The switch lives with the build, behind a long press on the app's icon.
  await backButton(alice);
  await alice.getByRole("button", { name: "Settings" }).click();
  await tray(alice).getByRole("button", { name: /^About/ }).click();
  check("…and the switch is out of sight until the icon is held", (await tray(alice).getByRole("switch").count()) === 0);
  await tray(alice).getByRole("button", { name: /hold for the build/ }).dispatchEvent("pointerdown");
  await tray(alice).getByRole("switch", { name: "Animal avatars" }).check();
  await trayBack(alice);
  await closeSheet(alice);
  await alice.getByText("Lisbon 2026").click();
  await tab(alice, "Balances");
  const animals = (await faces(alice)).split(",");
  check("switched on, everyone has an animal, with no letters left", animals.length === 3 && animals.every((a) => /^[a-z-]+$/.test(a)) && (await alice.locator(".balances .avatar img").count()) === 3, animals);
  // Bob's phone has the switch on too (by address), and shows the same animals for the same people.
  await bob.goto(`${BASE}/?avatars=animals`);
  await bob.getByText("Lisbon 2026").click();
  await tab(bob, "Balances");
  check("…the same ones on another phone, though nobody has picked yet", (await seen(bob.locator(".balances .avatar[data-animal]").nth(2).waitFor())) && (await faces(bob)) === animals.join(), [await faces(bob), animals]);
  // Alice picks her own.
  await people(alice);
  await alice.locator(".members li", { hasText: "(you)" }).click();
  const wanted = animals[0] === "octopus" ? "fox" : "octopus";
  await tray(alice).getByRole("radio", { name: wanted }).click();
  check("you pick your own animal under your name", await seen(tray(alice).locator(`.animals [role="radio"][aria-label="${wanted}"][aria-checked="true"]`).waitFor({ timeout: 3000 })));
  await shot(alice, "avatars-animals-pick");
  await closeSheet(alice);
  await backButton(alice);
  check("…and it's what the others see", (await seen(bob.locator(`.balances li[data-member="Alice"] .avatar[data-animal="${wanted}"]`).waitFor({ timeout: 10_000 }))) && (await seen(alice.locator(`.balances li[data-member="Alice"] .avatar[data-animal="${wanted}"]`).waitFor())));
  await shot(alice, "avatars-animals");
  await tab(alice, "Expenses");
  await expenseRow(alice, "Dinner").click();
  await tray(alice).locator(".chips .chip").nth(1).click();
  await shot(alice, "avatars-animals-split");
  await trayBack(alice);
  await closeSheet(alice);
  // Someone joining picks one with their name.
  await people(alice);
  await inviteWith(alice, "One person");
  const emilLink = await linkFromSheet(alice);
  await closeSheet(alice);
  await backButton(alice);
  const emil = await device("emil");
  await emil.goto(`${BASE}/?avatars=animals`);
  await emil.goto(emilLink);
  await emil.getByLabel("Your name").fill("Emil");
  await emil.getByRole("radio", { name: "turtle" }).click();
  await shot(emil, "avatars-animals-join");
  await emil.getByRole("button", { name: "Join group" }).click();
  check("someone joining picks an animal with their name, and arrives with it", (await tab(alice, "Balances"), await seen(alice.locator('.balances li[data-member="Emil"] .avatar[data-animal="turtle"]').waitFor({ timeout: 10_000 }))));
  // Carol never switched it on: nothing changes for her.
  check("a phone with the switch off still shows initials, for everyone", (await tab(carol, "Balances"), await seen(carol.locator('.balances li[data-member="Emil"]').waitFor({ timeout: 10_000 }))) && (await carol.locator(".avatar[data-animal]").count()) === 0 && (await carol.locator('.balances li[data-member="Emil"] .avatar').innerText()) === "Em");
  await tab(carol, "Expenses");
  // And back, as easily.
  await alice.goto(`${BASE}/?avatars=initials`);
  await alice.getByText("Lisbon 2026").click();
  check("switched off again, it's initials as before", (await tab(alice, "Balances"), await seen(alice.locator(".balances .avatar").first().waitFor())) && (await alice.locator(".avatar[data-animal]").count()) === 0);
  await tab(alice, "Expenses");
  await bob.goto(`${BASE}/?avatars=initials`);
  await bob.getByText("Lisbon 2026").click();
}

// 16. Leaving: still in the balances ----------------------------------------------------------------------
// Something carol adds for herself before she goes (nobody's balance moves): once she has left, it's the owner's to fix, and nobody else's.
await startExpense(carol, "Ice cream");
await tray(carol).getByRole("button", { name: "For everyone" }).click();
await tray(carol).getByRole("radio", { name: "By amount" }).click();
await amountFor(carol, "Carol", "4");
await save(carol);
await seen(expenseRow(alice, "Ice cream").waitFor({ timeout: 10_000 }));
await seen(expenseRow(bob, "Ice cream").waitFor({ timeout: 10_000 }));
await expenseRow(alice, "Ice cream").click();
check("while carol is in, her ice cream is only to look at, even for alice, the owner", (await seen(tray(alice).getByText("Added by Carol").waitFor({ timeout: 5000 }))) && (await tray(alice).getByLabel("What for?").count()) === 0);
await tray(alice).getByRole("button", { name: "Close" }).click();
await alice.locator(".tray-layer").waitFor({ state: "detached" });
await people(carol);
await carol.getByRole("button", { name: "Leave group" }).click();
check("leaving says what you still owe", await visible(carol, /you still owe €52\.00/));
await carol.getByRole("button", { name: "Yes, leave" }).click();
check("carol is back at an empty list", await visible(carol, /see who owes whom/));
check("alice still sees what carol owes", (await tab(alice, "Balances"), await seen(alice.locator('.balances li[data-member="Carol"]', { hasText: /left/ }).filter({ hasText: "€52.00" }).waitFor({ timeout: 10_000 }))));
await tab(alice, "Expenses");
await expenseRow(bob, "Ice cream").click();
check("carol has gone: on bob's phone her ice cream is still only to look at", (await seen(tray(bob).getByText("Added by Carol").waitFor({ timeout: 5000 }))) && JSON.stringify(await readOnly(bob)) === JSON.stringify({ field: 0, keypad: 0, buttons: 0, note: ["Added by Carol"] }), await readOnly(bob));
await tray(bob).getByRole("button", { name: "Close" }).click();
await bob.locator(".tray-layer").waitFor({ state: "detached" });
await expenseRow(alice, "Ice cream").click();
check("…and on alice's, the owner's, it opens for editing, with Delete", (await seen(tray(alice).getByLabel("What for?").waitFor({ timeout: 5000 }))) && (await tray(alice).getByRole("button", { name: "Delete", exact: true }).count()) === 1);
await shot(alice, "owner-fixes-a-gone-members-expense");
await tray(alice).getByRole("button", { name: "Delete", exact: true }).click();
await tray(alice).getByRole("button", { name: "Delete expense" }).click();
check("…and the owner's delete goes through: it's gone from bob's phone too, and nothing was refused", (await gone(bob, "Ice cream", 10_000)) && (await statusIs(alice, "live", 0)) && (await alice.getByText(/didn't go through/).count()) === 0);

// 17. The list of groups, and the app's own screen ---------------------------------------------------------
await backButton(alice);
await alice.getByRole("button", { name: "New group" }).click();
await alice.getByLabel("What's it for?").fill("Flat");
await pickCurrency(alice, "CHF");
await alice.getByRole("button", { name: "Create group" }).click();
await startExpense(alice, "Internet", "49.90");
await save(alice);
await seen(expenseRow(alice, "Internet").waitFor());
await backButton(alice);
// The amount alone, signed; the words are for a screen reader. A group of one says what its figure says: "You're settled".
check("the list shows each group with your balance in it", (await seen(alice.locator(".groups li", { hasText: "Lisbon 2026" }).filter({ hasText: "You're owed €52.00" }).filter({ hasText: "+€52.00" }).waitFor())) && (await alice.locator(".groups li", { hasText: "Lisbon 2026" }).locator(".group-line b").innerText()) === "+€52.00" && (await seen(alice.locator(".groups li", { hasText: "Flat" }).filter({ hasText: "You're settled" }).waitFor())));
check("still nothing scrolls sideways", (await alice.evaluate(() => document.documentElement.scrollWidth)) <= 390);
await shot(alice, "group-list");
// A line follows a change made on another phone while the list is on screen (it comes from the group's open client now).
await startExpense(bob, "Ferry", "30");
await save(bob);
check("…and a group's line follows a change made on another phone while the list is on screen", await seen(alice.locator(".groups li", { hasText: "Lisbon 2026" }).filter({ hasNotText: "€52.00" }).filter({ hasText: /€\d/ }).waitFor({ timeout: 10_000 })), await alice.locator(".groups li", { hasText: "Lisbon 2026" }).innerText());
// More groups than the list keeps open (20): the ones past them still say where you stand, read from storage.
{
  const many = await device("many");
  await many.goto(BASE);
  await many.locator(".empty h2").waitFor();
  await many.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((res, rej) => {
      const r = indexedDB.open("spaces-kit");
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    const tx = db.transaction(["spaces", "ops"], "readwrite");
    for (let i = 0; i < 22; i++) {
      const [id, me] = [`${"0".repeat(28)}${(0xb000 + i).toString(16)}`, `${"1".repeat(28)}${(0xc000 + i).toString(16)}`];
      tx.objectStore("spaces").put({ id, title: `Group ${i + 1}`, info: { currency: "EUR" }, shared: false, role: "owner", me, name: "Many", createdAt: 1_800_000_000_000 + i });
      const op = `${"2".repeat(28)}${(0xd000 + i).toString(16)}`;
      tx.objectStore("ops").put({ spaceId: id, id: op, kind: "expense.add", body: { description: "Pizza", amount: 1000 + i * 100, payer: me, date: "2026-11-20", split: { mode: "exact" }, owed: { [me]: 500, [`${"3".repeat(28)}0000`]: 500 + i * 100 } }, at: 1_800_000_000_000 + i, author: me, pending: 1, n: 100 + i });
    }
    await new Promise((res, rej) => ((tx.oncomplete = res), (tx.onerror = () => rej(tx.error))));
    db.close();
  });
  await many.reload();
  await many.locator(".groups li").nth(21).waitFor();
  const lines = async () => many.locator(".groups li .group-line").allInnerTexts();
  await many.waitForFunction(() => [...document.querySelectorAll(".groups .group-line")].every((l) => /owed/.test(l.textContent ?? "")), undefined, { timeout: 10_000 }).catch(() => {});
  const row = (i: number) => many.locator(`.groups li[data-group="${"0".repeat(28)}${(0xb000 + i).toString(16)}"]`).innerText();
  const [first, last] = [await row(21), await row(0)];
  check("with 22 groups, every line says where you stand, the two the list doesn't keep open too", (await lines()).length === 22 && (await lines()).every((l) => l.startsWith("+€") && /You're owed/.test(l)) && first.includes("€26.00") && last.includes("€5.00"), { first, last });
  await many.context().close();
}
// A long list: only what's on screen (and a little more) is in the page, and a row is drawn again only when it changes (review 2026-11-28, stage 3).
{
  const counter = await device("counter");
  // React's DevTools hook, before the app loads: count the rows that ran (a row is the component whose first element is a list item of a group's list).
  await counter.addInitScript(() => {
    const w = window as unknown as { __rows: number; __REACT_DEVTOOLS_GLOBAL_HOOK__: unknown };
    w.__rows = 0;
    type Fiber = { tag: number; flags: number; alternate: Fiber | null; child: Fiber | null; sibling: Fiber | null; stateNode: unknown };
    const walk = (f: Fiber | null) => {
      for (; f; f = f.sibling) {
        if ((f.tag === 0 || f.tag === 14 || f.tag === 15) && (f.alternate === null || f.flags & 1)) {
          let c = f.child;
          while (c && c.tag !== 5) c = c.child;
          if (c?.stateNode instanceof Element && c.stateNode.matches("ul.expenses > li")) w.__rows++;
        }
        if (f.alternate === null || f.child !== f.alternate.child) walk(f.child);
      }
    };
    w.__REACT_DEVTOOLS_GLOBAL_HOOK__ = { supportsFiber: true, renderers: new Map(), inject: () => 1, checkDCE() {}, onCommitFiberUnmount() {}, onPostCommitFiberRoot() {}, onCommitFiberRoot: (_: unknown, root: { current: Fiber }) => walk(root.current.child) };
  });
  await counter.goto(BASE);
  await counter.locator(".empty h2").waitFor();
  await counter.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((res, rej) => {
      const r = indexedDB.open("spaces-kit");
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    const tx = db.transaction(["spaces", "ops"], "readwrite");
    const [id, me, other] = [`${"4".repeat(28)}0001`, `${"5".repeat(28)}0001`, `${"6".repeat(28)}0001`];
    tx.objectStore("spaces").put({ id, title: "Long list", info: { currency: "EUR" }, shared: false, role: "owner", me, name: "Counter", createdAt: 1_800_000_000_000 });
    for (let i = 0; i < 150; i++) {
      const op = `${"7".repeat(28)}${(0x1000 + i).toString(16)}`;
      const date = `2026-10-${String(1 + Math.floor(i / 5)).padStart(2, "0")}`;
      tx.objectStore("ops").put({ spaceId: id, id: op, kind: "expense.add", body: { description: `Thing ${i + 1}`, amount: 1000, payer: me, date, split: { mode: "exact" }, owed: { [me]: 500, [other]: 500 } }, at: 1_800_000_000_000 + i, author: me, pending: 1, n: 100 + i });
    }
    await new Promise((res, rej) => ((tx.oncomplete = res), (tx.onerror = () => rej(tx.error))));
    db.close();
  });
  await counter.reload();
  await counter.locator(".groups li", { hasText: "Long list" }).click();
  await counter.locator(".expenses li").first().waitFor();
  await counter.waitForTimeout(1200);
  const inPage = await counter.locator(".expenses > li").count();
  check("a group of 150 entries has only what's on screen, and a little more, in the page", inPage >= 10 && inPage <= 70, inPage);
  const rows = () => counter.evaluate(() => (window as unknown as { __rows: number }).__rows);
  const drawnOpening = await rows();
  check("…each drawn once on the way in, or twice when its arrival ends", drawnOpening <= inPage * 2, { drawnOpening, inPage });
  await counter.evaluate(() => ((window as unknown as { __rows: number }).__rows = 0));
  await counter.locator(".dock").getByRole("button", { name: "Add expense" }).click();
  await tray(counter).waitFor();
  await keys(counter, "42");
  await counter.keyboard.press("Escape");
  await counter.locator(".tray-layer").waitFor({ state: "detached" });
  check("opening the Add tray over the group, typing in it and closing it draws no row again", (await rows()) === 0, await rows());
  // To the end and back: the oldest at the bottom, nothing blank on the way, and the newest at the top again.
  await counter.evaluate(() => (document.querySelector(".scroll")!.scrollTop = 1e6));
  check("…scrolled to the end, the oldest entry is there", await seen(counter.locator(".expenses li .row-title", { hasText: /^Thing 1$/ }).waitFor({ timeout: 3000 })));
  await counter.evaluate(() => (document.querySelector(".scroll")!.scrollTop = 0));
  check("…and back at the top, the newest", await seen(expenseRow(counter, "Thing 150").waitFor({ timeout: 3000 })));
  await counter.context().close();
}
await alice.getByRole("button", { name: "Settings" }).click();
check("settings are a tray over the list, and offer the move to another device", (await tray(alice).count()) === 1 && (await visible(alice, "Use on another device")));
await shot(alice, "settings");
await tray(alice).getByRole("button", { name: "Your pictures" }).click();
check("Settings → Your pictures lists what you taught it: Kolo, as coffee", (await seen(tray(alice).locator(".your-pictures li", { hasText: "Kolo" }).filter({ hasText: "Coffee" }).waitFor({ timeout: 3000 }))) && (await tray(alice).locator(".your-pictures li").count()) === 1);
await tray(alice).getByRole("button", { name: "Forget “Kolo”" }).click();
check("…and one tap forgets it", (await seen(tray(alice).locator(".your-pictures").waitFor({ state: "detached", timeout: 3000 }))) && (await visible(alice, /Tap an expense’s picture/)));
await trayBack(alice);
check("…with nothing left to manage, the row goes", (await tray(alice).getByRole("button", { name: "Your pictures" }).count()) === 0);
await tray(alice).getByRole("button", { name: /^About/ }).click();
check("about says where the pictures are from, and keeps which build this is out of sight", (await visible(alice, /our own, drawn for Open Cost Split/)) && (await alice.getByTestId("build").count()) === 0);
// A long press on the app's icon.
await tray(alice).getByRole("button", { name: /hold for the build/ }).dispatchEvent("pointerdown");
check("…until the icon is held down", (await seen(alice.getByTestId("build").waitFor({ timeout: 3000 }))) && /build \w+/.test(await alice.getByTestId("build").innerText()));
await trayBack(alice);
await closeSheet(alice);

// 17b. Languages, and numbers the way the app's language writes them ---------------------------------------------------
{
  const hans = await device("hans", "light", "de-DE");
  await hans.goto(BASE);
  check("a German phone gets German, without being asked", (await visible(hans, "Rechnung teilen")) && (await hans.evaluate(() => document.documentElement.lang)) === "de");
  await hans.getByRole("button", { name: "Neue Gruppe" }).click();
  await hans.getByLabel("Wofür ist die Gruppe?").fill("Berlin");
  await pickCurrency(hans, "USD");
  await hans.getByLabel("Dein Name").fill("Hans");
  await hans.getByRole("button", { name: "Gruppe anlegen" }).click();
  await hans.locator(".dock").getByRole("button", { name: "Ausgabe hinzufügen" }).click();
  check("the pad's decimal key is a comma there", (await tray(hans).locator('.keypad:not([data-gone]) [data-key="."]').innerText()) === "," && (await tray(hans).getByRole("button", { name: "Komma" }).count()) === 1);
  await keys(hans, "1234.5");
  check("…the amount is grouped and marked the German way as it's typed", (await tray(hans).locator(".typed").getAttribute("data-shown")) === "1.234,5", await tray(hans).locator(".typed").getAttribute("data-shown"));
  check("…and the currency's sign stands after it, where Germans write it", (await tray(hans).locator(".typed-sign[data-after]").innerText()) === "\u00a0$" && (await tray(hans).locator(".typed > *").last().evaluate((el) => el.className)) === "typed-sign");
  await keys(hans, "<<<<<<<");
  await hans.keyboard.type("25,5");
  check("a comma from a real keyboard is the decimal mark too", (await figure(hans, "amount")) === "25.5");
  await tray(hans).getByLabel("Wofür?").fill("Bier");
  await tray(hans).getByLabel("Wofür?").blur();
  // The currency is the group's (dollars); how it's written is the app's language's (German).
  check("money is written the German way, whatever the group's currency: 25,50 $", await seen(tray(hans).getByRole("button", { name: "25,50 $ hinzufügen" }).waitFor({ timeout: 3000 })));
  check("…and the chips are German: who paid, how it's split, when", (await tray(hans).locator(".chips").innerText()).replace(/\s+/g, " ") === "Bezahlt von dir Für alle Heute", await tray(hans).locator(".chips").innerText());
  check("…on one row, with the tray's button on the screen", (await tray(hans).locator(".chips").evaluate((el) => el.getBoundingClientRect().height)) < 56 && (await tray(hans).getByRole("button", { name: "25,50 $ hinzufügen" }).evaluate((el) => el.getBoundingClientRect().bottom <= innerHeight)));
  await hans.setViewportSize({ width: 375, height: 667 });
  await hans.waitForTimeout(300);
  const line = await tray(hans).locator(".chips").evaluate((el) => ({ rows: new Set([...el.children].map((c) => Math.round(c.getBoundingClientRect().top))).size, overflow: el.scrollWidth - el.clientWidth }));
  check("…and on an iPhone SE's width too: one line, nothing scrolling sideways", line.rows === 1 && line.overflow <= 0, line);
  await hans.setViewportSize({ width: 390, height: 844 });
  await shot(hans, "de-add-expense");
  await tray(hans).getByRole("button", { name: "25,50 $ hinzufügen" }).click();
  check("the list says it in German, with the day, and the total under the balances", (await seen(expenseRow(hans, "Bier").waitFor())) && /Du hast 25,50\s\$ bezahlt/.test(await expenseRow(hans, "Bier").innerText()) && (await visible(hans, "Heute")) && (await hans.getByRole("tab", { name: "Stand" }).click(), await visible(hans, /25,50\s\$ insgesamt ausgegeben/)) && (await hans.getByRole("tab", { name: "Ausgaben" }).click(), true), await expenseRow(hans, "Bier").innerText());
  check("…with the tabs and the headline", (await hans.getByRole("tab", { name: "Stand" }).count()) === 1 && (await balanceIs(hans, "Du bist quitt")));
  await shot(hans, "de-group");
  await hans.locator("#root").getByRole("button", { name: "Zurück", exact: true }).click();
  await hans.getByRole("button", { name: "Einstellungen" }).click();
  await shot(hans, "de-settings");
  // The override: English words at once, with no reload, and English numbers with them.
  await tray(hans).getByLabel("Sprache").selectOption("en");
  check("Settings can override the language, and the app changes at once", (await seen(tray(hans).getByRole("button", { name: "Check for updates" }).waitFor({ timeout: 3000 }))) && (await hans.evaluate(() => document.documentElement.lang)) === "en" && (await visible(hans, "New group")));
  await hans.reload();
  check("…the choice is kept", (await seen(tray(hans).getByLabel("Language").waitFor())) && (await tray(hans).getByLabel("Language").inputValue()) === "en");
  // At the very bottom of Settings, and nowhere else: a quiet row to support the app, leaving for Ko-fi in a new tab.
  const support = tray(hans).getByRole("link", { name: /Support Open Cost Split/ });
  const supportLink = { count: await support.count(), href: await support.getAttribute("href"), target: await support.getAttribute("target"), rel: await support.getAttribute("rel"), text: await support.innerText(), last: await support.evaluate((a) => { const lists = [...a.closest(".tray")!.querySelectorAll("ul.list")]; return lists.at(-1)!.contains(a); }) };
  check("Settings ends with 'Support Open Cost Split', its quiet line under it, a link to Ko-fi that opens outside the app", supportLink.count === 1 && supportLink.href === "https://ko-fi.com/peetzweg" && supportLink.target === "_blank" && /noopener/.test(supportLink.rel ?? "") && supportLink.text.includes("Free and open. Donations keep the server running.") && supportLink.last, supportLink);
  check("…and the app mentions it nowhere else", (await hans.locator('#root a[href*="ko-fi.com"]').count()) === 0);
  await tray(hans).getByLabel("Language").selectOption("auto");
  check("…and Automatic goes back to the phone's own", await seen(tray(hans).getByLabel("Sprache").waitFor({ timeout: 3000 })));
  check("…'{app} unterstützen' in German, with its line", (await tray(hans).getByRole("link", { name: /Open Cost Split unterstützen/ }).getAttribute("href")) === "https://ko-fi.com/peetzweg" && (await visible(hans, "Kostenlos und offen. Spenden halten den Server am Laufen.")));

  const lucia = await device("lucia", "light", "es-ES");
  await lucia.goto(BASE);
  check("a Spanish phone gets Spanish", (await visible(lucia, "Divide la cuenta")) && (await lucia.getByRole("button", { name: "Nuevo grupo" }).count()) === 1 && (await lucia.evaluate(() => document.documentElement.lang)) === "es");
  await lucia.getByRole("button", { name: "Nuevo grupo" }).click();
  await lucia.getByLabel("¿Para qué es?").fill("Madrid");
  await pickCurrency(lucia, "EUR");
  await lucia.getByLabel("Tu nombre").fill("Lucía");
  await lucia.getByRole("button", { name: "Crear grupo" }).click();
  await lucia.locator(".dock").getByRole("button", { name: "Añadir gasto" }).click();
  await keys(lucia, "9.5");
  await tray(lucia).getByLabel("¿En qué?").fill("Cena");
  await tray(lucia).getByLabel("¿En qué?").blur();
  await tray(lucia).getByRole("button", { name: /^Añadir 9,50\s€$/ }).click();
  check("…down to the sentences: \"Pagaste 9,50 €\"", (await seen(expenseRow(lucia, "Cena").waitFor())) && /Pagaste 9,50\s€/.test(await expenseRow(lucia, "Cena").innerText()), await expenseRow(lucia, "Cena").innerText());
  check("…and its own words for what things are: a dinner gets a plate", await hasObject(expenseRow(lucia, "Cena"), "restaurant-meal"));
  await shot(lucia, "es-group");

  const fleur = await device("fleur", "light", "fr-FR");
  await fleur.goto(BASE);
  check("a language the app doesn't speak falls back to English", (await visible(fleur, "Split the bill")) && (await fleur.evaluate(() => document.documentElement.lang)) === "en");
  await fleur.getByRole("button", { name: "New group" }).click();
  await fleur.getByLabel("What's it for?").fill("Paris");
  await pickCurrency(fleur, "EUR");
  await fleur.getByLabel("Your name").fill("Fleur");
  await fleur.getByRole("button", { name: "Create group" }).click();
  await startExpense(fleur, "Vin", "7.5");
  check("…and its numbers are the app's language's too, not the device's: a point on the pad, \"€7.50\" on the button", (await tray(fleur).locator('.keypad:not([data-gone]) [data-key="."]').innerText()) === "." && (await seen(tray(fleur).getByRole("button", { name: /^Add €7\.50$/ }).waitFor({ timeout: 3000 }))));
}

/**
 * What a long press, a double tap or click, or a drag could select that it shouldn't: every control on screen
 * (a button, a tab, a chip, a row, a key, a menu, a label) whose words are text to the browser, and every field
 * whose words aren't (fields stay selectable). Empty when all is as it should be (styles/platform.css).
 */
async function selectableControls(page: Page) {
  // (tsx names the functions below with a helper the page may not have: a desktop's context isn't given one.)
  await page.evaluate("window.__name ??= (f) => f");
  return page.evaluate(() => {
    const how = (el: Element) => {
      const style = getComputedStyle(el) as CSSStyleDeclaration & { webkitUserSelect?: string };
      return style.userSelect || style.webkitUserSelect || "";
    };
    const shown = (el: Element) => el.getClientRects().length > 0;
    const controls = [...document.querySelectorAll("button, select, label, summary, [role=button], [role=tab], [role=radio], [role=checkbox], [role=switch], [role=option], [role=menuitem]")].filter(shown);
    const fields = [...document.querySelectorAll('input:not([type="checkbox"], [type="radio"]), textarea')].filter(shown);
    const name = (el: Element) => (el.textContent ?? "").trim().slice(0, 30) || el.getAttribute("aria-label") || el.tagName;
    return [...controls.filter((el) => how(el) !== "none").map((el) => `control "${name(el)}": ${how(el)}`), ...fields.filter((el) => how(el) === "none").map((el) => `field "${el.getAttribute("aria-label") ?? el.getAttribute("placeholder")}": none`)];
  });
}

/**
 * The app's own headings, chips, tabs and buttons that take a second line: none should (names and descriptions
 * people type may wrap; the group's name isn't checked). A line is told by where its text starts, so the
 * letters a label morphs with (each its own box) count as one line.
 */
const wrappedLines = async (page: Page) =>
  (await page.evaluate("window.__name ??= (f) => f"),
  page.evaluate(() => {
    const out: string[] = [];
    const all = document.querySelectorAll("h1.large-title:not(:has(.fly-name)), h2, h3, .heading, .hero-label, .hero-settled, .hero-with, .chip, .segment, .button, .text-button, .row-value");
    for (const el of all) {
      if (!el.getClientRects().length || el.closest(".tray-layer[data-leaving]")) continue;
      const range = document.createRange();
      range.selectNodeContents(el);
      const size = parseFloat(getComputedStyle(el).fontSize);
      const tops = [...range.getClientRects()].filter((r) => r.width > 1 && r.height > size * 0.5).map((r) => r.top);
      if (tops.length && Math.max(...tops) - Math.min(...tops) > size * 0.6) out.push((el.textContent ?? "").trim().slice(0, 40));
    }
    return out;
  }));

// 17b2. The currency: the app's own picker, searchable, never the browser's menu -----------------------------------------
// On an iPhone the browser's menu was a popover far from its row, and couldn't be searched (owner, 2026-11-30).
// A step of the tray instead: a search field with the caret, the list filling the tray; type, tap or Enter.
{
  const opened = (page: Page) =>
    page.evaluate(() => {
      const card = document.querySelector(".tray-layer:not([data-leaving]) .tray")!.getBoundingClientRect();
      const list = document.querySelector(".currency-list")!;
      const field = document.activeElement;
      const listbox = document.getElementById(field?.getAttribute("aria-controls") ?? "");
      return {
        caret: field?.getAttribute("role") === "combobox" && field.getAttribute("aria-expanded") === "true" && listbox?.getAttribute("role") === "listbox" && !!field.getAttribute("aria-label"),
        tall: Math.round(card.height),
        list: Math.round(list.getBoundingClientRect().height),
        pageScrolls: document.scrollingElement!.scrollTop !== 0,
        first: document.querySelector('[role="option"]')?.getAttribute("aria-label"),
        chosen: document.querySelector('[role="option"][aria-selected="true"]')?.getAttribute("data-code"),
      };
    });
  const firstCode = (page: Page) => page.locator('[role="option"]').first().getAttribute("data-code");

  // A phone: German, in Berlin.
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: "de-DE", timezoneId: "Europe/Berlin" });
  contexts.push(context);
  await context.addInitScript("window.__name = (f) => f");
  const greta = await context.newPage();
  await greta.goto(BASE);
  await greta.getByRole("button", { name: "Neue Gruppe" }).click();
  check("currency: a new group on a German phone in Berlin starts in euros, said with its name", (await greta.locator("[data-currency-choice]").getAttribute("data-currency-choice")) === "EUR" && /Währung\s*EUR · Euro/.test(await greta.locator("[data-currency-choice]").innerText()));
  check("currency: …and it's a row that opens the app's own picker, not the browser's menu", (await tray(greta).locator("select").count()) === 0 && (await greta.locator("[data-currency-choice]").getAttribute("aria-haspopup")) === "dialog");
  await greta.locator("[data-currency-choice]").click();
  await greta.waitForTimeout(500);
  let o = await opened(greta);
  check("currency: tapped, the tray is the picker: the search field has the caret (a combobox over a listbox, labelled), the tray fills the screen, the page doesn't move", o.caret && o.tall > 844 * 0.85 && !o.pageScrolls && (await tray(greta).getByRole("heading", { name: "Währung" }).count()) === 1, o);
  check("currency: with nothing typed, the chosen one first, ticked, read out with its code and name", o.first === "EUR, Euro" && o.chosen === "EUR", o);
  const names = await greta.locator('[role="group"]').nth(1).locator('[role="option"] .currency-name').allInnerTexts();
  check("currency: …then all of them by their German name", names.length > 140 && names.join() === [...names].sort(new Intl.Collator("de").compare).join(), names.slice(0, 5));
  await greta.getByRole("combobox").fill("schweiz");
  check("currency: a country finds its currency: \"schweiz\" → CHF", (await firstCode(greta)) === "CHF");
  const still = (await opened(greta)).tall;
  await greta.getByRole("combobox").fill("Dollar");
  const dollars = await greta.locator('[role="option"]').evaluateAll((els) => els.map((el) => el.getAttribute("data-code")));
  check("currency: so does a word: \"Dollar\" → the dollars, and the tray stays the same height as the list changes", dollars.includes("USD") && dollars.includes("CAD") && !dollars.includes("EUR") && (await opened(greta)).tall === still, dollars);
  await greta.getByRole("combobox").fill("€");
  check("currency: …and a sign: \"€\" → EUR", (await firstCode(greta)) === "EUR");
  await greta.getByRole("combobox").fill("qqq");
  check("currency: nothing found is one quiet line", (await greta.locator('[role="option"]').count()) === 0 && (await visible(greta, "Keine Währung mit diesem Namen.")));
  await greta.getByRole("combobox").fill("yen");
  await greta.locator('[role="option"][data-code="JPY"]').click();
  check("currency: a tap picks it and goes back to the group, which says so", await seen(greta.locator('[data-currency-choice="JPY"]', { hasText: "JPY · Japanischer Yen" }).waitFor({ timeout: 3000 })));
  await greta.getByLabel("Wofür ist die Gruppe?").fill("Tokio");
  await greta.getByLabel("Dein Name").fill("Greta");
  await greta.getByRole("button", { name: "Gruppe anlegen" }).click();
  await greta.locator(".dock").waitFor();
  await greta.goto(`${BASE}/?new`);
  await greta.waitForTimeout(600);
  check("currency: the next new group starts with the one used last", (await greta.locator("[data-currency-choice]").getAttribute("data-currency-choice")) === "JPY");
  await greta.locator("[data-currency-choice]").click();
  const suggested = await greta.locator('[role="group"]').first().locator('[role="option"]').evaluateAll((els) => els.map((el) => el.getAttribute("data-code")));
  check("currency: …and the picker suggests it, then the one around here", suggested.join() === "JPY,EUR", suggested);
  await context.close();
  contexts.splice(contexts.indexOf(context), 1);

  // The currency a new group starts with, by where the phone is. English on an iPhone is US English the world
  // over, so there the time zone has the last word (core/currencies.ts).
  for (const [locale, timezoneId, currency] of [
    ["de-DE", "Europe/Berlin", "EUR"],
    ["es-ES", "Europe/Madrid", "EUR"],
    ["en-US", "America/New_York", "USD"],
    ["en-GB", "Europe/London", "GBP"],
    ["de-CH", "Europe/Zurich", "CHF"],
    ["en-US", "Europe/Berlin", "EUR"],
  ] as const) {
    const here = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale, timezoneId });
    const page = await here.newPage();
    await page.goto(BASE);
    await page.getByRole("button", { name: /^(New group|Neue Gruppe|Nuevo grupo)$/ }).first().click();
    const got = await page.locator("[data-currency-choice]").getAttribute("data-currency-choice");
    check(`currency: a new group on a phone in ${locale}, ${timezoneId}, starts in ${currency}`, got === currency, got);
    await here.close();
  }

  // A computer: the keyboard all the way, in a dialog. In Chrome, Firefox and Safari's engine (where installed).
  for (const engine of ["Chrome", "Firefox", "WebKit"] as const) {
    let own: Browser | undefined;
    try {
      own = engine === "Chrome" ? undefined : await (engine === "Firefox" ? firefox : webkit).launch();
    } catch {
      console.log(`– ${engine} isn't installed here: its currency checks are skipped.`);
      continue;
    }
    const desk = await (own ?? browser).newContext({ viewport: { width: 1280, height: 800 }, locale: "en-US", timezoneId: "America/New_York" });
    contexts.push(desk);
    await desk.addInitScript("window.__name = (f) => f");
    const dee = await desk.newPage();
    await dee.goto(BASE);
    await dee.getByRole("button", { name: "New group" }).first().click();
    await dee.keyboard.type("Paris");
    await dee.locator("[data-currency-choice]").focus();
    await dee.keyboard.press("Enter");
    await dee.waitForTimeout(400);
    o = await opened(dee);
    check(`currency (${engine}): Enter on the row opens it in the dialog, the caret in the search, the list a list's height`, o.caret && o.list <= 440 && o.list >= 300 && o.first === "USD, US Dollar", o);
    await dee.keyboard.type("fr");
    const active = () => dee.evaluate(() => document.getElementById(document.activeElement?.getAttribute("aria-activedescendant") ?? "")?.getAttribute("data-code"));
    const francs = await dee.locator('[role="option"]').evaluateAll((els) => els.map((el) => el.getAttribute("data-code")));
    const first = await active();
    await dee.keyboard.press("ArrowDown");
    const second = await active();
    check(`currency (${engine}): typing filters ("fr": the francs), the best match is the one Enter would take, and the arrows move from it`, francs.includes("CHF") && francs.includes("XOF") && first === francs[0] && second === francs[1] && (await dee.locator('[role="option"][data-active]').getAttribute("data-code")) === second, [francs, first, second]);
    await dee.getByRole("combobox").fill("chf");
    await dee.keyboard.press("Enter");
    await dee.waitForTimeout(400);
    check(`currency (${engine}): Enter picks it and the focus is back on the row that opened it`, (await dee.locator("[data-currency-choice]").getAttribute("data-currency-choice")) === "CHF" && (await dee.evaluate(() => document.activeElement?.hasAttribute("data-currency-choice"))));
    await dee.keyboard.press("Enter");
    await dee.getByRole("combobox").waitFor();
    await dee.keyboard.type("yen");
    await dee.keyboard.press("Escape");
    // (The step leaves with a short fade: on a slow machine it's still in the page a moment later.)
    await dee.getByRole("combobox").waitFor({ state: "detached", timeout: 3000 }).catch(() => {});
    const back = { chosen: await dee.locator("[data-currency-choice]").getAttribute("data-currency-choice"), onRow: await dee.evaluate(() => document.activeElement?.hasAttribute("data-currency-choice")), pickers: await dee.getByRole("combobox").count() };
    check(`currency (${engine}): Escape goes back without changing it, to the row`, back.chosen === "CHF" && back.onRow && back.pickers === 0, back);
    await dee.getByLabel("What's it for?").fill("Paris");
    await dee.getByLabel("Your name").fill("Dee");
    await dee.getByRole("button", { name: "Create group" }).click();
    // While nothing is in the group, its currency can still change: with the same picker, from People.
    await dee.getByRole("button", { name: "People and sharing" }).click();
    await dee.locator("[data-currency-choice]").click();
    await dee.getByRole("combobox").waitFor();
    check(`currency (${engine}): a group with nothing in it changes its currency with the same picker`, (await opened(dee)).caret && (await dee.locator('[role="option"][aria-selected="true"]').getAttribute("data-code")) === "CHF");
    await dee.keyboard.type("eur");
    await dee.keyboard.press("Enter");
    check(`currency (${engine}): …picked, the group has it`, await seen(dee.locator('[data-currency-choice="EUR"]').waitFor({ timeout: 5000 })));
    await desk.close();
    contexts.splice(contexts.indexOf(desk), 1);
    await own?.close();
  }
}

// 17c. A wide window, a mouse and a keyboard: Chrome, Firefox and Safari's engine ------------------------------
async function desktop(engine: "Chrome" | "Firefox" | "WebKit", shots = false) {
  let own: Browser | undefined;
  try {
    own = engine === "Chrome" ? undefined : await (engine === "Firefox" ? firefox : webkit).launch();
  } catch {
    return console.log(`– ${engine} isn't installed here (pnpm exec playwright-core install firefox webkit): its desktop checks are skipped.`);
  }
  const context = await (own ?? browser).newContext({ viewport: { width: 1440, height: 900 }, locale: "en-US", timezoneId: "UTC" });
  if (!own) contexts.push(context);
  const page = await context.newPage();
  page.on("pageerror", (e) => console.log(`  [${engine} page error] ${e.message}`));
  const say = (name: string, ok: unknown, detail?: unknown) => check(`${engine}, 1440 px: ${name}`, ok, detail);
  const focused = () => page.evaluate(() => (document.activeElement as HTMLElement | null)?.getAttribute("aria-label") ?? document.activeElement?.textContent?.trim() ?? "");
  await page.goto(BASE);
  // The whole first minute without the mouse, bar the two buttons that start things. (Typed once the tray is there,
  // as a person would: on a first visit over a real network it may come a moment after the page.)
  await page.getByRole("button", { name: "New group" }).click();
  await page.getByLabel("What's it for?").waitFor();
  await page.keyboard.type("Lisbon trip");
  await page.getByLabel("Your name").fill("Alice");
  await page.keyboard.press("Enter");
  say("with a group, the list and the group are side by side", (await seen(page.locator(".panes .pane-list .group-row[aria-current]", { hasText: "Lisbon trip" }).waitFor({ timeout: 8000 }))) && (await seen(page.locator(".pane-main .large-title", { hasText: "Lisbon trip" }).waitFor())) && (await page.locator(".pane-main .nav-back").isHidden()));
  await page.getByRole("button", { name: "Add people" }).click();
  for (const name of ["Bob", "Carol"]) {
    await page.getByPlaceholder("Add someone by name…").fill(name);
    await page.keyboard.press("Enter");
    // Their link is offered; Esc is "Later", and the keyboard is back in the field for the next name.
    await tray(page).getByRole("button", { name: `Send ${name} their link` }).waitFor();
    await page.keyboard.press("Escape");
    await page.locator(".tray-layer").waitFor({ state: "detached" });
  }
  say("adding people by keyboard: Esc passes on the link, and the next name can be typed at once", await page.evaluate(() => (document.activeElement as HTMLInputElement | null)?.placeholder === "Add someone by name…"), await focused());
  await page.locator(".pane-main").getByRole("button", { name: "Back", exact: true }).click();
  await page.locator(".dock").getByRole("button", { name: "Add expense" }).click();
  // (Once it has arrived: it scales up a little on the way.)
  await page.waitForTimeout(350);
  const box = await tray(page).boundingBox();
  const column = await page.locator(".pane-main .scroll").evaluate((el) => {
    const r = el.getBoundingClientRect();
    return r.left + r.width / 2;
  });
  say("a tray is a dialog near the top, in line with the group, not a sheet at the bottom", box !== null && box.width === 440 && box.y < 140 && Math.abs(box.x + box.width / 2 - column) < 2 && box.y + box.height < 900, box);
  await page.keyboard.type("42,5");
  say("digits typed on the keyboard go into the amount, with either decimal mark", (await figure(page, "amount")) === "42.5");
  await page.keyboard.press("Enter");
  say("Enter is the tray's button: with no word for it yet, it goes to the description", (await tray(page).getByLabel("What for?").evaluate((el) => el === document.activeElement)) && (await page.locator(".expenses li").count()) === 0);
  await page.keyboard.type("Dinner");
  say("the pad stays while typing: with a real keyboard there's nothing to make room for, and the entry is a row as it will be in the list, from the start", (await tray(page).locator(".keypad").count()) === 1 && (await tray(page).locator(".entry[data-row]").count()) === 1 && (await carets(page)).own === 0 && (await carets(page)).field === 1);
  if (shots) await shot(page, "desktop-add-expense");
  await page.keyboard.press("Enter");
  say("…and Enter again adds it: an expense without touching the mouse", (await seen(expenseRow(page, "Dinner").waitFor({ timeout: 5000 }))) && (await expenseRow(page, "Dinner").innerText()).includes("$42.50"));
  say("…and the list beside it has the new balance without being asked", await seen(page.locator(".pane-list .group-row", { hasText: /You're owed/ }).waitFor({ timeout: 5000 })));
  // (Once the tray has gone, a moment after the row is there.)
  say("closing a tray puts the keyboard back on what opened it", await seen(page.waitForFunction(() => document.activeElement?.textContent?.includes("Add expense"), undefined, { timeout: 3000 })), await focused());
  // A letter at the amount starts the description.
  await page.keyboard.press("Enter");
  await tray(page).waitFor();
  await page.keyboard.type("12");
  await page.keyboard.type("Taxi home");
  say("a letter typed at the amount starts the description", (await figure(page, "amount")) === "12" && (await tray(page).getByLabel("What for?").inputValue()) === "Taxi home");
  await page.keyboard.press("Escape");
  const letGo = { tray: await tray(page).count(), words: await tray(page).getByLabel("What for?").inputValue(), focused: await tray(page).getByLabel("What for?").evaluate((el) => el === document.activeElement) };
  say("Escape in the words lets go of the caret first, keeping what's typed and the tray", letGo.tray === 1 && letGo.words === "Taxi home" && !letGo.focused, letGo);
  await page.keyboard.press("Escape");
  // It's simply gone: no frame in which it's still there and on its way out. (Going back in the history takes the browser a moment of its own.)
  // (As text: tsx wraps a named function in a helper the page doesn't have.)
  const leaving = (await page.evaluate(`new Promise((done) => {
    const started = performance.now();
    let seenLeaving = 0;
    const look = () => {
      const layer = document.querySelector(".tray-layer");
      if (!layer) return done("gone, " + seenLeaving + " frames leaving");
      if (layer.hasAttribute("data-leaving") && getComputedStyle(layer.querySelector(".tray")).opacity !== "0") seenLeaving++;
      if (performance.now() - started > 1500) return done("still there");
      requestAnimationFrame(look);
    };
    look();
  })`)) as string;
  say("…and the next Escape closes it at once", leaving === "gone, 0 frames leaving", leaving);
  say("…with nothing added", (await page.locator(".expenses li").count()) === 1, await page.locator(".expenses li").count());
  // A pasted amount.
  await page.locator(".dock").getByRole("button", { name: "Add expense" }).click();
  await tray(page).waitFor();
  await page.evaluate(() => {
    const data = new DataTransfer();
    data.setData("text", "1.234,56");
    document.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
  });
  // (Firefox gives a script-made paste event no clipboard, so there's nothing to check it with there.)
  if (engine !== "Firefox") say("an amount can be pasted", (await figure(page, "amount")) === "1234.56", await figure(page, "amount"));
  await page.keyboard.press("Escape");

  // Every amount the pad takes, the keyboard takes too: real key events, in each engine.
  // 1. A new expense's amount.
  await page.locator(".dock").getByRole("button", { name: "Add expense" }).click();
  await tray(page).waitFor();
  await page.keyboard.type("12,5");
  await page.keyboard.press("Backspace");
  await page.keyboard.press("Delete");
  say("keys: Backspace and Delete take a digit off, and the tray stays where it is (Safari's engine went back a page on Backspace)", (await figure(page, "amount")) === "12" && (await page.locator(".tray-layer").count()) === 1, await figure(page, "amount"));
  await page.keyboard.press("Backspace");
  // The number pad's keys, as Playwright sends them with Num Lock off (Home, Left, …): by where they are, they're digits.
  for (const key of ["Numpad4", "NumpadDecimal", "Numpad2"]) await page.keyboard.press(key);
  say("keys: the number pad's digits and its decimal key", (await figure(page, "amount")) === "14.2", await figure(page, "amount"));
  await tray(page).locator('.keypad [data-key="5"]').click();
  // (With a mouse the focus waits in the pad's own field instead, where an extension like Vimium leaves the keys alone: ui/keypad.tsx.)
  say("keys: a key on screen clicked with the mouse doesn't keep the focus: it's back in the pad's field", await page.evaluate(() => !document.activeElement?.closest(".key") && !!document.activeElement?.matches(".pad-field")), await page.evaluate(() => document.activeElement?.className));
  // An extension that drives the page from the keyboard (Vimium and its kind) takes every key typed with the focus on
  // no field, before the page sees it. Played here: the digits still go in, after a click on the figure as well.
  // (As a string: named helpers inside an evaluated function come back from tsx calling a __name the page hasn't got.)
  await page.evaluate(`{
    const field = (el) => el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement || (el instanceof HTMLElement && el.isContentEditable);
    const swallow = (e) => !field(e.target) && e.key.length === 1 && (e.preventDefault(), e.stopImmediatePropagation());
    addEventListener("keydown", swallow, true);
    window.unswallow = () => removeEventListener("keydown", swallow, true);
  }`);
  // (Back to "14" first: "14.25" has all the decimals it can take.)
  for (let i = 0; i < 3; i++) await page.keyboard.press("Backspace");
  const before = await figure(page, "amount");
  await page.keyboard.type("1");
  await tray(page).locator('[data-testid="amount"]').click({ delay: 40 });
  await page.keyboard.type("2");
  const after = await figure(page, "amount");
  await page.evaluate("window.unswallow()");
  say("keys: with an extension that takes the keys typed outside a field (Vimium), the digits still reach the amount", after === `${before}12`, { before, after });
  for (let i = 0; i < 2; i++) await page.keyboard.press("Backspace");
  await page.keyboard.type(".25");
  await page.keyboard.press("Enter");
  say("keys: …so Enter is the tray's button, not that key a second time", (await figure(page, "amount")) === "14.25" && (await tray(page).getByLabel("What for?").evaluate((el) => el === document.activeElement)), await figure(page, "amount"));
  await page.keyboard.type("Taxi 2.5");
  say("keys: in the description, digits and marks are words: the amount doesn't change", (await tray(page).getByLabel("What for?").inputValue()) === "Taxi 2.5" && (await figure(page, "amount")) === "14.25");
  say("keys: Tab never stops on the pad's twelve keys", await tray(page).locator(".keypad .key").evaluateAll((keys) => keys.length > 0 && keys.every((k) => (k as HTMLElement).tabIndex === -1)));
  // (The first lets go of the words, the second closes the tray.)
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await page.locator(".tray-layer").waitFor({ state: "detached" });
  // 2. Each person's amount, split by amount.
  await page.locator(".dock").getByRole("button", { name: "Add expense" }).click();
  await tray(page).waitFor();
  await page.keyboard.type("30");
  await tray(page).locator(".chips .chip").nth(1).click();
  await tray(page).getByRole("radio", { name: "By amount" }).click();
  await page.keyboard.press("Backspace");
  await page.keyboard.press("Backspace");
  await page.keyboard.type("15");
  // Getting to someone by keyboard (Tab, an arrow) gives them the digits.
  await tray(page).getByRole("button", { name: "Amount for Bob" }).focus();
  for (const key of ["Backspace", "Backspace", "5"]) await page.keyboard.press(key);
  say("keys: by amount, the digits go to whoever is chosen, and to whoever the keyboard moves to", (await share(page, "Alice")) === "15" && (await share(page, "Bob")) === "5" && (await share(page, "Carol")) === "10" && (await figure(page, "total")) === "$30.00", [await share(page, "Alice"), await share(page, "Bob"), await share(page, "Carol")]);
  await page.keyboard.press("Enter");
  say("keys: …and Enter there is the tray's button: back to the amount, for what it was", (await seen(tray(page).getByLabel("What for?").waitFor({ timeout: 3000 }))) && (await seen(page.waitForFunction(() => (document.activeElement as HTMLElement | null)?.getAttribute("aria-label") === "What for?", undefined, { timeout: 2000 }))), await focused());
  await page.keyboard.type("Groceries");
  await page.keyboard.press("Enter");
  say("keys: an expense split by amount, without the pad", (await seen(expenseRow(page, "Groceries").waitFor({ timeout: 5000 }))) && (await expenseRow(page, "Groceries").innerText()).includes("$30.00"));
  // 3. Settling up, with a part of the amount.
  await page.getByRole("tab", { name: "Balances" }).click();
  await page.locator(".transfers li", { hasText: "Bob" }).first().getByRole("button").click();
  await tray(page).getByRole("button", { name: "Change the amount" }).click();
  await tray(page).getByTestId("amount").waitFor();
  for (let i = 0; i < 8; i++) await page.keyboard.press("Backspace");
  await page.keyboard.type("5,5");
  say("keys: settling up, the amount is typed", (await figure(page, "amount")) === "5.5", await figure(page, "amount"));
  await page.keyboard.press("Enter");
  say("keys: …and Enter records it", (await seen(page.locator(".tray-layer").waitFor({ state: "detached", timeout: 5000 }))) && (await page.getByRole("tab", { name: "Expenses" }).click(), (await seen(page.locator(".expenses li", { hasText: "Bob paid you" }).waitFor({ timeout: 5000 }))) && (await page.locator(".expenses li", { hasText: "Bob paid you" }).first().innerText()).includes("$5.50")));
  // 4. Another payment.
  await page.getByRole("tab", { name: "Balances" }).click();
  await page.getByRole("button", { name: "Another payment" }).click();
  await tray(page).getByRole("button", { name: "To whom" }).click();
  await tray(page).locator(".person", { hasText: "Carol" }).click();
  await tray(page).getByTestId("amount").waitFor();
  await page.keyboard.type("7.2");
  await page.keyboard.press("Numpad5");
  say("keys: another payment, the amount is typed", (await figure(page, "amount")) === "7.25", await figure(page, "amount"));
  await page.keyboard.press("Enter");
  say("keys: …and Enter records it", (await seen(page.locator(".tray-layer").waitFor({ state: "detached", timeout: 5000 }))) && (await page.getByRole("tab", { name: "Expenses" }).click(), (await seen(page.locator(".expenses li", { hasText: "You paid Carol" }).waitFor({ timeout: 5000 }))) && (await page.locator(".expenses li", { hasText: "You paid Carol" }).first().innerText()).includes("$7.25")));
  // Mouse over, and the keyboard's own way around.
  const row = page.locator(".expenses .row-link").first();
  const plain = await row.evaluate((el) => getComputedStyle(el).backgroundColor);
  await row.hover();
  await page.waitForTimeout(250);
  say("a row answers to the mouse over it", (await row.evaluate((el) => getComputedStyle(el).backgroundColor)) !== plain && (await row.evaluate((el) => getComputedStyle(el).cursor)) === "pointer");
  await page.mouse.move(700, 880);
  await page.getByRole("tab", { name: "Expenses" }).focus();
  await page.keyboard.press("ArrowRight");
  say("the arrow keys move between tabs", (await seen(page.locator('[role="tab"][aria-selected="true"]', { hasText: "Balances" }).waitFor({ timeout: 3000 }))) && (await focused()) === "Balances");
  // (Safari's Tab keeps to fields unless told otherwise; Option-Tab stops at everything.)
  await page.keyboard.press(engine === "WebKit" ? "Alt+Tab" : "Tab");
  say("what the keyboard reaches shows a ring", await page.evaluate(() => document.activeElement?.matches(":focus-visible") && getComputedStyle(document.activeElement!).outlineStyle === "solid"));
  await page.keyboard.press("ArrowLeft");
  // A second group: the pane changes, the list stays where it is.
  await page.locator(".pane-list").evaluate((el) => el.setAttribute("data-same", ""));
  await page.locator(".pane-list").getByRole("button", { name: "New group" }).click();
  await page.keyboard.type("Flat");
  await page.keyboard.press("Enter");
  say("a second group opens beside the same list", (await seen(page.locator(".pane-main .large-title", { hasText: "Flat" }).waitFor({ timeout: 5000 }))) && (await page.locator(".pane-list[data-same] .group-row").count()) === 2 && (await seen(page.locator(".pane-list .group-row[aria-current]", { hasText: "Flat" }).waitFor())));
  await page.locator(".pane-list .group-row", { hasText: "Lisbon trip" }).click();
  // (The group that was there fades over the one arriving for a moment: once it has gone.)
  await page.locator(".pane-slot[data-leaving]").waitFor({ state: "detached" });
  say("…and a click in the list brings the other one back", (await seen(page.locator(".pane-main .large-title", { hasText: "Lisbon trip" }).waitFor({ timeout: 5000 }))) && (await seen(expenseRow(page, "Dinner").waitFor())) && (await page.locator(".pane-list[data-same]").count()) === 1);
  if (shots) await shot(page, "desktop-group");
  // E. One black button in the window: the group's own. A new group is a quiet button in the list beside it.
  const black = await page.locator("#root .button.primary").evaluateAll((els) => els.filter((el) => el.getBoundingClientRect().width > 0 && !el.closest("[data-leaving]")).map((el) => el.textContent?.trim()));
  say("one black button in the whole window, the group's; 'New group' beside it is a quiet one, still a button", black.join() === "Add expense" && (await page.locator(".pane-list").getByRole("button", { name: "New group" }).evaluate((el) => el.tagName === "BUTTON" && !el.classList.contains("primary") && getComputedStyle(el).backgroundColor !== "rgb(10, 10, 10)")), black);
  say("the top of the group is the figure and nothing to add up: the total isn't there", (await page.locator(".pane-main .hero-figure").count()) === 1 && (await page.locator(".pane-main").getByText(/spent in total/).count()) === 0);
  // C. A ring follows the shape of what it's around: round corners, a little way off. Every button and link on the screen.
  await page.getByRole("tab", { name: "Balances" }).click();
  await page.locator(".transfers li").first().waitFor();
  await page.keyboard.press("Tab");
  const square = await page.evaluate(() => {
    const out: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>("#root :is(button, a)")) {
      if (!el.getBoundingClientRect().width || el.closest("[aria-hidden]") || (el as HTMLButtonElement).disabled) continue;
      el.focus();
      const style = getComputedStyle(el);
      if (document.activeElement !== el) continue;
      if (style.outlineStyle !== "solid" || parseFloat(style.borderTopLeftRadius) < 6 || parseFloat(style.outlineOffset) < 0) out.push(`${el.className || el.tagName}: ${style.outlineStyle} ${style.borderTopLeftRadius}`);
    }
    return out;
  });
  say("every button and link the keyboard reaches has a ring with round corners, the text links too", square.length === 0 && (await page.getByRole("button", { name: "Another payment" }).evaluate((el) => (el.focus(), parseFloat(getComputedStyle(el).borderTopLeftRadius) >= 10 && getComputedStyle(el).outlineStyle === "solid"))), square);
  if (shots) await shot(page, "round7-desktop-balances-ring");
  await page.getByRole("tab", { name: "Expenses" }).click();
  await page.locator(".pane-list").getByRole("button", { name: "Settings" }).click();
  say("Settings is a dialog over the group that was open, which stays where it was", (await tray(page).count()) === 1 && (await page.locator(".pane-main .large-title", { hasText: "Lisbon trip" }).count()) === 1 && (await tray(page).getByRole("button", { name: /^Install Open Cost Split|^Check for updates/ }).first().count()) === 1);
  if (shots) await shot(page, "desktop-settings");
  await page.keyboard.press("Escape");
  // Controls are never text. A drag from the group's name to the far corner takes some of the page's words (where it
  // starts is the engine's choice: Firefox started at the day) and none of the controls' (the tabs, the row, the button
  // at the bottom, the list's own button); a double or a triple click on one selects nothing.
  {
    const wrong = await selectableControls(page);
    say("controls are never text: no button, tab, row or label can be selected, and the fields can", wrong.length === 0, wrong);
    await page.locator(".tray-layer").waitFor({ state: "detached" });
    const title = (await page.locator(".pane-main .large-title").boundingBox())!;
    await page.mouse.move(title.x + 2, title.y + title.height / 2);
    await page.mouse.down();
    await page.mouse.move(1430, 890, { steps: 12 });
    await page.mouse.up();
    const dragged = await page.evaluate(() => getSelection()?.toString().replace(/\s+/g, " ") ?? "");
    say("…a drag across the window selects the page's words and none of the controls'", dragged.trim() !== "" && !/Add expense|Balances|Activity|New group|Dinner/.test(dragged), dragged);
    await page.evaluate(() => getSelection()?.removeAllRanges());
    await page.getByRole("tab", { name: "Balances" }).dblclick();
    const doubled = await page.evaluate(() => getSelection()?.toString() ?? "");
    await page.getByRole("tab", { name: "Expenses" }).click({ clickCount: 3 });
    const tripled = await page.evaluate(() => getSelection()?.toString() ?? "");
    say("…and a double or a triple click on a tab selects nothing", doubled.trim() === "" && tripled.trim() === "", { doubled, tripled });
    await page.evaluate(() => getSelection()?.removeAllRanges());
  }
  // The banner offering to install the app (Chrome offers it; here it's told it does): its × has no circle under the
  // mouse, and sits as far in from the right as the picture does from the left. Then it's dismissed, as it stays.
  if (engine === "Chrome") {
    await page.evaluate(() => window.dispatchEvent(Object.assign(new Event("beforeinstallprompt", { cancelable: true }), { prompt: () => Promise.resolve(), userChoice: Promise.resolve({ outcome: "dismissed" }) })));
    await page.locator(".hint-close").hover();
    await page.waitForTimeout(350);
    const hint = await page.evaluate(() => {
      const banner = document.querySelector(".hint")!.getBoundingClientRect();
      const close = document.querySelector(".hint-close")!;
      const glyph = close.querySelector("svg")!.getBoundingClientRect();
      const picture = document.querySelector(".hint-main img")!.getBoundingClientRect();
      return { circle: getComputedStyle(close).backgroundColor, banner: getComputedStyle(document.querySelector(".hint")!).backgroundColor, right: Math.round(banner.right - glyph.right), left: Math.round(picture.left - banner.left) };
    });
    await page.mouse.move(5, 5);
    await page.waitForTimeout(200);
    const resting = await page.evaluate(() => getComputedStyle(document.querySelector(".hint")!).backgroundColor);
    say("the install banner's × has no circle under the mouse, doesn't light the banner up, and sits as far in from the right as the picture from the left", hint.circle === "rgba(0, 0, 0, 0)" && hint.banner === resting && Math.abs(hint.right - hint.left) <= 1, { ...hint, resting });
    await page.locator(".hint-close").click();
    await page.locator(".hint").waitFor({ state: "detached" });
  }
  for (const [width, height] of [[1280, 720], [1920, 1080]] as const) {
    await page.setViewportSize({ width, height });
    await page.locator(".dock").getByRole("button", { name: "Add expense" }).last().click();
    const fits = await tray(page).getByRole("button", { name: "Next" }).evaluate((el) => el.getBoundingClientRect().bottom <= innerHeight);
    say(`at ${width} × ${height} nothing scrolls sideways, and the dialog's button is in the window`, (await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)) && fits);
    await page.keyboard.press("Escape");
  }
  await page.setViewportSize({ width: 390, height: 844 });
  say("made narrow, it's one column again, with the way back to the list", (await seen(page.locator(".panes").waitFor({ state: "detached", timeout: 3000 }))) && (await page.locator("#root").getByRole("button", { name: "Back", exact: true }).isVisible()));
  if (shots) {
    const dark = await (own ?? browser).newContext({ viewport: { width: 1440, height: 900 }, locale: "de-DE", timezoneId: "UTC", colorScheme: "dark", storageState: await context.storageState({ indexedDB: true }) });
    contexts.push(dark);
    const night = await dark.newPage();
    await night.goto(BASE);
    await night.locator(".pane-list .group-row", { hasText: "Lisbon trip" }).click();
    await night.getByRole("tab", { name: "Stand" }).click();
    await shot(night, "desktop-dark-de");
  }
  await own?.close();
}
await desktop("Chrome", Boolean(SHOTS));
await desktop("Firefox");
await desktop("WebKit");

// 17b. The app's icon: four cakes, Basque by default, the choice kept on this device only ---------------------------
{
  const page = await device("icon");
  const api: string[] = [];
  page.on("request", (r) => void (new URL(r.url()).pathname.startsWith("/api/") && api.push(`${r.method()} ${r.url()}`)));
  await page.goto(BASE);
  const links = () => page.evaluate(() => ["manifest", "icon", "apple-touch-icon"].map((rel) => document.querySelector(`link[rel="${rel}"]`)?.getAttribute("href")));
  check("a first visit shows Basque: the manifest, the favicon and the touch icon", JSON.stringify(await links()) === JSON.stringify(["/manifest.webmanifest", "/icons/basque/favicon.png", "/icons/basque/apple-touch-icon.png"]), await links());
  await page.getByRole("button", { name: "Settings" }).click();
  check("Settings has an App icon row with the one in use", await seen(tray(page).getByRole("button", { name: "App icon Basque" }).waitFor({ timeout: 5000 })));
  await tray(page).getByRole("button", { name: "App icon Basque" }).click();
  const radios = tray(page).getByRole("radio");
  await radios.first().waitFor();
  check("…which opens four, named, Basque chosen", (await radios.count()) === 4 && (await tray(page).getByRole("radio", { name: "Basque" }).isChecked()) && (await visible(page, "No-bake")) && (await visible(page, "New York")) && (await visible(page, "Mandarin")));
  check("…with a line under them saying what it can't change", /keeps|takes this one/.test(await tray(page).locator(".icon-hint").innerText()), await tray(page).locator(".icon-hint").innerText());
  const before = api.length;
  await tray(page).getByText("Mandarin", { exact: true }).click();
  check("picking Mandarin marks it, and points the page's links at it at once", (await tray(page).getByRole("radio", { name: "Mandarin" }).isChecked()) && JSON.stringify(await links()) === JSON.stringify(["/manifest-mandarin.webmanifest", "/icons/mandarin/favicon.png", "/icons/mandarin/apple-touch-icon.png"]), await links());
  await page.waitForTimeout(500);
  check("…keeps it in this device's storage, and tells no server about it", (await page.evaluate(() => localStorage.getItem("split.icon"))) === "mandarin" && api.length === before, api.slice(before));
  const manifest = await page.evaluate(async () => (await fetch(document.querySelector<HTMLLinkElement>('link[rel="manifest"]')!.href)).json());
  check("…whose manifest is the same app with Mandarin's icons", manifest.id === "/" && manifest.start_url === "/" && manifest.scope === "/" && manifest.icons.every((i: { src: string }) => i.src.startsWith("/icons/mandarin/")) && manifest.icons.some((i: { purpose?: string }) => i.purpose === "maskable"), manifest);
  await trayBack(page);
  await tray(page).getByRole("button", { name: /^About/ }).click();
  check("About shows the chosen icon", ((await tray(page).locator(".about img").getAttribute("src")) ?? "").includes("/icons/mandarin/"));
  await trayBack(page);
  await closeSheet(page);
  // Before the page is drawn: with the app's own code kept from loading, the head alone has already switched.
  await page.route(/\/(src\/main\.tsx|assets\/index-[^/]+\.js)$/, (r) => r.abort());
  await page.reload();
  check("before any of the app's code runs, the head already points at Mandarin (no flash of Basque)", JSON.stringify(await links()) === JSON.stringify(["/manifest-mandarin.webmanifest", "/icons/mandarin/favicon.png", "/icons/mandarin/apple-touch-icon.png"]), await links());
  await page.unroute(/\/(src\/main\.tsx|assets\/index-[^/]+\.js)$/);
  await page.reload();
  await page.getByRole("button", { name: "Settings" }).click();
  check("after a reload it's still Mandarin", await seen(tray(page).getByRole("button", { name: "App icon Mandarin" }).waitFor({ timeout: 5000 })));
  await closeSheet(page);
  const icons = await Promise.all(["basque", "mandarin", "new-york", "no-bake"].flatMap((id) => ["apple-touch-icon", "192", "512", "maskable", "favicon", "app"].map((f) => fetch(`${BASE}/icons/${id}/${f}.png`).then((r) => r.ok && r.headers.get("content-type") === "image/png"))));
  check("every icon has all six files", icons.every(Boolean));
  const de = await device("icon-de", "light", "de-DE");
  await de.goto(BASE);
  await de.getByRole("button", { name: "Einstellungen" }).click();
  await tray(de).getByRole("button", { name: /^App-Symbol/ }).click();
  check("in German: App-Symbol, Baskisch, Mandarine, New York, Ohne Backen", (await visible(de, "Baskisch")) && (await visible(de, "Mandarine")) && (await visible(de, "New York")) && (await visible(de, "Ohne Backen")));
  await shot(de, "icon-picker-de");
  await de.context().close();
}

// 17d. Changing group: the mark slides, the group arrives; opened on a group, it's simply there ------------------
{
  // What is moving in the group's screen right now: the names of the animations and when each starts.
  const ARRIVING = `[...document.querySelectorAll(".pane-slot:not([data-leaving]) .screen, #root > .screen")].flatMap((s) => s.getAnimations({ subtree: true })).filter((a) => a.animationName && a.animationName.startsWith("part-")).map((a) => ({ name: a.animationName, delay: a.effect.getTiming().delay, what: a.effect.target.className || a.effect.target.tagName, props: a.effect.getKeyframes().flatMap((k) => Object.keys(k)).filter((k) => !["offset", "easing", "composite", "computedOffset"].includes(k)).join() }))`;
  type Part = { name: string; delay: number; what: string; props: string };
  const arriving = (page: Page) => page.evaluate(ARRIVING) as Promise<Part[]>;
  const enterIs = (page: Page, kind: "stagger" | "quick") => seen(page.locator(`.pane-slot:not([data-leaving]) .screen[data-enter="${kind}"], #root > .screen[data-enter="${kind}"]`).waitFor({ timeout: 800 }));
  const noEnter = async (page: Page) => (await page.locator(".screen[data-enter]").count()) === 0 && (await arriving(page)).length === 0 && (await page.evaluate(() => document.querySelectorAll(".pane-slot[data-leaving]").length)) === 0;

  // A wide window, three groups with something in them.
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "en-US" });
  contexts.push(context);
  await context.addInitScript("window.__name = (f) => f");
  const page = await context.newPage();
  page.on("pageerror", (e) => console.log(`  [17d page error] ${e.message}`));
  const noTray = () => page.waitForFunction(() => !document.querySelector(".tray-layer"));
  await page.goto(BASE);
  for (const title of ["Alps", "Flat", "Malta"]) {
    await page.getByRole("button", { name: "New group" }).first().click();
    await page.keyboard.type(title);
    await page.getByLabel("Your name").fill("Alice");
    await page.keyboard.press("Enter");
    await page.locator(".pane-slot:not([data-leaving]) .large-title", { hasText: title }).waitFor();
    await noTray();
    for (const [amount, what] of [["42", "Dinner"], ["12", "Taxi"], ["30", "Museum"]] as const) {
      await page.locator(".pane-slot:not([data-leaving]) .dock").getByRole("button", { name: "Add expense" }).click();
      await tray(page).waitFor();
      await page.keyboard.type(amount);
      await page.keyboard.press("Enter");
      await page.keyboard.type(what);
      await page.keyboard.press("Enter");
      await noTray();
    }
  }
  const row = (title: string) => page.locator(".pane-list .group-row").filter({ has: page.getByText(title, { exact: true }) });
  const title = () => page.locator(".pane-slot:not([data-leaving]) .large-title").innerText();
  /** Where the mark is drawn against where the open group's row is. */
  const mark = () =>
    page.evaluate(() => {
      const [thumb, current] = [document.querySelector<HTMLElement>(".groups-thumb")!, document.querySelector<HTMLElement>(".pane-list .group-row[aria-current]")!];
      const [a, b] = [thumb.getBoundingClientRect(), current.getBoundingClientRect()];
      return { off: Math.round(Math.abs(a.top - b.top) + Math.abs(a.height - b.height) + Math.abs(a.left - b.left) + Math.abs(a.width - b.width)), shown: getComputedStyle(thumb).opacity };
    });

  // Loaded again on a group, as when the app is opened where it was left.
  await page.reload();
  await page.locator(".pane-main .expenses li").first().waitFor();
  check("a wide window opened on a group: it's simply there, nothing arrives", (await noEnter(page)) && (await title()) === "Malta");
  const still = await mark();
  check("…and the list's mark is on its row from the first frame, without sliding there", still.off === 0 && still.shown === "1" && (await page.locator(".groups-thumb").evaluate((el) => el.getAnimations().length)) === 0, still);
  const curves = await page.evaluate(() => {
    const of = (el: Element | null) => (el ? `${getComputedStyle(el).transitionDuration.split(",")[0]} ${getComputedStyle(el).transitionTimingFunction.split("),")[0]}` : "");
    return [of(document.querySelector(".groups-thumb")), of(document.querySelector(".segment-thumb"))];
  });
  check("the mark moves on the tabs' curve, in the tabs' time", curves[0] !== "" && curves[0]!.replace(/\)$/, "") === curves[1]!.replace(/\)$/, "") && curves[0]!.startsWith("0.26s"), curves);

  // A group not shown yet since the app was opened: the mark slides, the old group fades, the parts arrive in turn.
  // (As text: tsx wraps a named function in a helper the page doesn't have.)
  const watched = (await page.evaluate(`new Promise((done) => {
    const thumb = document.querySelector(".groups-thumb");
    const target = [...document.querySelectorAll(".pane-list .group-row")].find((r) => r.textContent.includes("Alps"));
    const from = thumb.getBoundingClientRect().top;
    const to = target.getBoundingClientRect().top;
    const tops = [], gaps = [];
    let slots = 0, last, started;
    target.click();
    const frame = (t) => {
      started ??= t;
      if (last !== undefined) gaps.push(t - last);
      last = t;
      tops.push(thumb.getBoundingClientRect().top);
      slots = Math.max(slots, document.querySelectorAll(".pane-slot").length);
      if (t - started < 700) return requestAnimationFrame(frame);
      gaps.sort((a, b) => a - b);
      done({ between: tops.filter((y) => Math.abs(y - from) > 1 && Math.abs(y - to) > 1).length, end: Math.abs(tops[tops.length - 1] - to), slots, left: document.querySelectorAll(".pane-slot").length, median: gaps[Math.floor(gaps.length / 2)], long: gaps.filter((g) => g > 34).length, worst: Math.round(gaps[gaps.length - 1]) });
    };
    requestAnimationFrame(frame);
  })`)) as { between: number; end: number; slots: number; left: number; median: number; long: number; worst: number };
  check("another group chosen: the mark slides to its row, the way the tabs' highlight does", watched.between >= 3 && watched.end < 1 && (await mark()).off === 0, watched);
  check("…the group that was there stays for its fade, over the one arriving, and is gone after", watched.slots === 2 && watched.left === 1 && (await title()) === "Alps", watched);
  check(`…with frames inside their budget while it happens (median ${watched.median?.toFixed(1)} ms, worst ${watched.worst} ms)`, watched.median < 18 && watched.long <= 2, watched);
  await row("Flat").click();
  check("a group seen for the first time since the app opened arrives in a stagger", await enterIs(page, "stagger"));
  const parts = await arriving(page);
  const delays = parts.map((p) => p.delay);
  const order = ["title-block", "hero", "segments"].map((c) => parts.find((p) => p.what === c)?.delay ?? -1);
  check("…its name, the figure, the tabs, then the rows, each a little after the one before", order[0]! >= 0 && order[0]! < order[1]! && order[1]! < order[2]! && parts.filter((p) => p.what === "LI").length === 3 && Math.min(...parts.filter((p) => p.what === "LI").map((p) => p.delay)) > order[2]!, parts.map((p) => `${p.what}@${p.delay}`));
  check("…all inside 400 ms from first to last, and only transform and opacity", Math.max(...delays) - Math.min(...delays) < 400 && parts.every((p) => p.props.split(",").every((k) => k === "opacity" || k === "transform")), [Math.max(...delays) - Math.min(...delays), [...new Set(parts.map((p) => p.props))]]);
  await page.waitForTimeout(1000);
  check("…and once it has arrived, nothing is left of it: no mark on the screen, nothing still running", await noEnter(page));
  await page.getByRole("tab", { name: "Balances" }).click();
  await page.getByRole("tab", { name: "Expenses" }).click();
  check("a tab opened afterwards doesn't arrive again", await noEnter(page));
  await row("Malta").click();
  check("back to a group already seen: the short fade only, no stagger", (await enterIs(page, "quick")) && (await arriving(page)).length === 0 && (await title()) === "Malta");
  await page.waitForTimeout(400);
  await row("Flat").click();
  check("…and the one that staggered the first time doesn't the second", (await enterIs(page, "quick")) && (await arriving(page)).length === 0);
  await page.waitForTimeout(400);

  // Five clicks in a hurry.
  const hurry = (await page.evaluate(`new Promise((done) => {
    const rows = [...document.querySelectorAll(".pane-list .group-row")];
    const pick = (name) => rows.find((r) => r.querySelector(".fly-name").textContent === name);
    const names = ["Alps", "Malta", "Flat", "Alps", "Malta"];
    let most = 0, i = 0;
    const next = () => { pick(names[i++]).click(); if (i < names.length) setTimeout(next, 45); };
    next();
    const started = performance.now();
    const frame = () => {
      most = Math.max(most, document.querySelectorAll(".pane-slot").length);
      if (performance.now() - started < 900) return requestAnimationFrame(frame);
      done({ most, left: document.querySelectorAll(".pane-slot").length, leaving: document.querySelectorAll(".pane-slot[data-leaving]").length, titles: [...document.querySelectorAll(".pane-main .large-title")].map((el) => el.textContent).join(), opacity: getComputedStyle(document.querySelector(".pane-slot")).opacity });
    };
    requestAnimationFrame(frame);
  })`)) as { most: number; left: number; leaving: number; titles: string; opacity: string };
  check("five groups clicked through in a hurry: never more than two in the pane, and one, whole, at the end", hurry.most <= 2 && hurry.left === 1 && hurry.leaving === 0 && hurry.titles === "Malta" && hurry.opacity === "1" && (await mark()).off === 0, hurry);

  // The list changes under the mark: a new group goes to the top.
  await page.locator(".pane-list").getByRole("button", { name: "New group" }).click();
  await page.keyboard.type("Newest");
  await page.keyboard.press("Enter");
  await page.locator(".pane-slot:not([data-leaving]) .large-title", { hasText: "Newest" }).waitFor();
  await page.waitForTimeout(500);
  check("a group added to the list: the mark is on its row", (await mark()).off === 0 && (await page.locator(".pane-list .group-row[aria-current]").innerText()).includes("Newest"), await mark());
  await page.setViewportSize({ width: 1100, height: 800 });
  await page.waitForTimeout(100);
  check("…and stays on it when the window, and so the rows, change size", (await mark()).off === 0, await mark());
  await context.close();

  // Asked for less motion: a plain cross-fade, nothing slides, nothing staggers.
  const calm = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "en-US", reducedMotion: "reduce" });
  contexts.push(calm);
  await calm.addInitScript("window.__name = (f) => f");
  const quiet = await calm.newPage();
  await quiet.goto(BASE);
  for (const title of ["One", "Two"]) {
    await quiet.getByRole("button", { name: "New group" }).first().click();
    await quiet.keyboard.type(title);
    await quiet.getByLabel("Your name").fill("Alice");
    await quiet.keyboard.press("Enter");
    await quiet.locator(".pane-slot:not([data-leaving]) .large-title", { hasText: title }).waitFor();
    await quiet.waitForFunction(() => !document.querySelector(".tray-layer"));
  }
  await quiet.reload();
  await quiet.locator(".pane-main .large-title").waitFor();
  await quiet.locator(".pane-list .group-row", { hasText: "One" }).click();
  await quiet.locator('.pane-slot:not([data-leaving]) .screen[data-enter]').waitFor({ timeout: 800 }).catch(() => {});
  const calmly = (await quiet.evaluate(`({ parts: ${ARRIVING}.length, moving: document.getAnimations().filter((a) => a.effect.getKeyframes().some((k) => k.transform && k.transform !== "none")).map((a) => a.animationName || a.transitionProperty).join(), fades: document.getAnimations().map((a) => a.animationName || a.transitionProperty).join(), thumb: getComputedStyle(document.querySelector(".groups-thumb")).transitionDuration })`)) as { parts: number; moving: string; fades: string; thumb: string };
  check("with reduced motion a change of group is a plain cross-fade: no stagger, no slide, the mark simply moves", calmly.parts === 0 && calmly.moving === "" && /^0s/.test(calmly.thumb) && calmly.fades.includes("fade"), calmly);
  await calm.close();

  // A phone: into a group from the list, every time; opened on a group, never.
  const phone = await device("visitor");
  await phone.goto(BASE);
  for (const title of ["Alps", "Flat"]) {
    await phone.getByRole("button", { name: "New group" }).first().click();
    await phone.getByLabel("What's it for?").fill(title);
    await phone.getByLabel("Your name").fill("Alice");
    await phone.getByRole("button", { name: "Create group" }).click();
    await phone.locator(".large-title", { hasText: title }).waitFor();
    await phone.waitForFunction(() => !document.querySelector(".tray-layer"));
    for (const what of ["Dinner", "Taxi"]) {
      await startExpense(phone, what, "20");
      await save(phone);
      await phone.waitForFunction(() => !document.querySelector(".tray-layer"));
    }
    await backButton(phone);
    await phone.locator(".group-row", { hasText: title }).waitFor();
    await phone.waitForTimeout(400);
  }
  await phone.locator(".group-row", { hasText: "Alps" }).click();
  const first = (await enterIs(phone, "stagger")) && (await arriving(phone)).filter((p) => p.name === "part-along").length >= 4;
  await phone.waitForTimeout(1100);
  check("on a phone a group entered from the list arrives in a stagger, behind its name", first && (await noEnter(phone)));
  await people(phone);
  await phone.getByPlaceholder("Add someone by name…").waitFor();
  await phone.waitForTimeout(400);
  await backButton(phone);
  await phone.locator(".expenses li").first().waitFor();
  check("…coming back to it from one of its own screens isn't entering it: nothing arrives", await noEnter(phone));
  await phone.waitForTimeout(400);
  await backButton(phone);
  await phone.locator(".group-row", { hasText: "Alps" }).waitFor();
  await phone.waitForTimeout(400);
  await phone.locator(".group-row", { hasText: "Alps" }).click();
  check("…entered from the list again, it staggers again", (await enterIs(phone, "stagger")) && (await arriving(phone)).length >= 4);
  await phone.waitForTimeout(1100);
  // Opened where it was left: the page loaded on the group's own address.
  await phone.reload();
  await phone.locator(".expenses li").first().waitFor();
  check("the app opened on the group it was left in: already there, with no entrance at all", (await noEnter(phone)) && (await phone.evaluate(() => document.getAnimations().filter((a) => (a.effect as KeyframeEffect | null)?.getKeyframes().some((k) => "transform" in k || "opacity" in k)).length)) === 0, await phone.evaluate(() => document.getAnimations().map((a) => (a as CSSAnimation).animationName || (a as CSSTransition).transitionProperty).join()));
  // Back from the background: the page says it's hidden, then visible.
  await phone.evaluate(() => {
    for (const state of ["hidden", "visible"]) {
      Object.defineProperty(document, "visibilityState", { value: state, configurable: true });
      document.dispatchEvent(new Event("visibilitychange"));
    }
  });
  await phone.waitForTimeout(600);
  check("…and brought back to the front, nothing arrives either", await noEnter(phone));
}

// 17e. Your balance, signed and in colour: red with a minus when you owe, green with a plus when you're owed -----------
// The one place colour means something (the owner, 2026-11-28). At the top of a group and in the list of groups (the
// Home list on a phone, the list beside the group on a desktop), the same sign and the same colour; under Balances,
// each person's. In English, German and Spanish, light and dark, at an iPhone SE's width and on a desktop, with the
// most a payment can be, which the figure at the top shrinks to fit.
{
  const bea = await device("bea", "light", "en-US");
  await bea.goto(BASE);
  const groups: Record<string, string> = {};
  // Five groups of two: Bea owes, is owed, owes the most the pad takes, is owed it, and is square.
  const make = async (title: string, payments: ["bea" | "bob", string][], expense?: string) => {
    await bea.getByRole("button", { name: "New group" }).click();
    await bea.getByLabel("What's it for?").fill(title);
    await pickCurrency(bea, "EUR");
    await bea.getByLabel("Your name").fill("Bea");
    await bea.getByRole("button", { name: "Create group" }).click();
    await bea.getByRole("button", { name: "Add people" }).click();
    await bea.getByPlaceholder("Add someone by name…").fill("Bob");
    await bea.getByRole("button", { name: "Add", exact: true }).click();
    await tray(bea).getByRole("button", { name: "Later" }).click();
    await bea.locator(".tray-layer").waitFor({ state: "detached" });
    await backButton(bea);
    groups[title] = new URL(bea.url()).pathname;
    if (expense) {
      await startExpense(bea, "Taxi", expense);
      await save(bea);
      await bea.locator(".tray-layer").waitFor({ state: "detached" });
    }
    // A person in the step that's showing: the one before stays in the page for a moment while it leaves, with the same people in it.
    const pick = async (name: string) => {
      await bea.waitForFunction((name) => [...document.querySelectorAll(".tray-layer:not([data-leaving]) .tray .person")].filter((p) => p.textContent?.includes(name)).length === 1, name);
      await tray(bea).locator(".person", { hasText: name }).click();
    };
    for (const [from, amount] of payments) {
      await bea.goto(`${BASE}${groups[title]}/pay`);
      if (from === "bob") {
        await tray(bea).getByRole("button", { name: "Who paid" }).click();
        await pick("Bob");
        await tray(bea).getByRole("button", { name: "To whom" }).click();
        await pick("Bea");
      } else {
        await tray(bea).getByRole("button", { name: "To whom" }).click();
        await pick("Bob");
      }
      await keys(bea, amount);
      await tray(bea).getByRole("button", { name: /^Record/ }).click();
      await bea.locator(".tray-layer").waitFor({ state: "detached" });
    }
    await bea.goto(BASE);
    await bea.locator(".groups li", { hasText: title }).waitFor();
  };
  await make("Owe", [["bob", "117.15"]]);
  await make("Owed", [["bea", "42"]]);
  await make("Owe most", [["bob", "9999999.99"]]);
  await make("Owed most", [["bea", "9999999.99"]]);
  // (With an expense in it, or the list says "Nothing yet".)
  await make("Square", [["bob", "5"]], "10");

  // What each says, per language: the label at the top, the figure, and the list's line.
  const words = {
    en: { owe: "You owe", owed: "You're owed", square: "All settled", amounts: ["−€117.15", "+€42.00", "−€9,999,999.99", "+€9,999,999.99"] },
    de: { owe: "Du schuldest", owed: "Du bekommst", square: "Alles quitt", amounts: ["−117,15 €", "+42,00 €", "−9.999.999,99 €", "+9.999.999,99 €"] },
    es: { owe: "Debes", owed: "Te deben", square: "Todo saldado", amounts: ["−117,15 €", "+42,00 €", "−9.999.999,99 €", "+9.999.999,99 €"] },
  } as const;
  const plainText = (text: string | null) => (text ?? "").replace(/[  ]/g, " ");
  const PAINT = { light: { owe: "rgb(180, 35, 24)", owed: "rgb(19, 113, 70)", label: "rgb(10, 10, 10)" }, dark: { owe: "rgb(244, 112, 103)", owed: "rgb(76, 195, 130)", label: "rgb(255, 255, 255)" } } as const;
  // WCAG's contrast between two rgb() colours (the second may be see-through: it's laid over the page's).
  const contrast = (a: string, b: string, page: string) => {
    const rgba = (c: string) => (c.match(/[\d.]+/g) ?? []).map(Number);
    const [pr, pg, pb] = rgba(page);
    const [br, bg, bb, ba = 1] = rgba(b);
    const over = [br! * ba + pr! * (1 - ba), bg! * ba + pg! * (1 - ba), bb! * ba + pb! * (1 - ba)];
    const lum = ([r, g, b]: number[]) => [r!, g!, b!].map((v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i]!, 0);
    const [hi, lo] = [lum(rgba(a)), lum(over)].sort((x, y) => y - x);
    return (hi! + 0.05) / (lo! + 0.05);
  };
  // How an amount is drawn: its text, colour, what it sits on, and whether it fits its line.
  const look = (el: Locator) =>
    el.first().evaluate((el) => {
      const behind = (node: Element | null): string => {
        for (; node; node = node.parentElement) {
          const c = getComputedStyle(node).backgroundColor;
          if (c !== "rgba(0, 0, 0, 0)" && c !== "transparent") return c;
        }
        return getComputedStyle(document.documentElement).backgroundColor;
      };
      const r = el.getBoundingClientRect();
      const line = (el.closest(".hero, .group-row") ?? el.parentElement!).getBoundingClientRect();
      return { text: el.getAttribute("data-text") ?? el.textContent, color: getComputedStyle(el).color, bg: behind(el), page: getComputedStyle(document.documentElement).backgroundColor, fits: r.left >= line.left - 0.5 && r.right <= line.right + 0.5 && document.documentElement.scrollWidth <= innerWidth };
    });
  const both = async (page: Page, el: () => Locator) => {
    const seen: Record<"light" | "dark", Awaited<ReturnType<typeof look>>> = {} as never;
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await page.waitForTimeout(80);
      seen[scheme] = await look(el());
    }
    await page.emulateMedia({ colorScheme: "light" });
    return seen;
  };
  const drawnWell = (l: Awaited<ReturnType<typeof look>>, text: string, paint: string) => plainText(l.text) === text && l.color === paint && contrast(l.color, l.bg, l.page) >= 4.5 && l.fits;

  /** Each group in each language: the list's line, then the figure at the top, light and dark. `toList` and `open` are the way there on this screen size. */
  const checkAll = async (page: Page, where: string, list: string, toList: () => Promise<void>, open: (title: string) => Promise<void>) => {
    const row = (title: string) => page.locator(`${list} .group-row`).filter({ has: page.locator(".group-name", { hasText: new RegExp(`^${title}$`) }) });
    for (const lang of ["en", "de", "es"] as const) {
      await page.evaluate((l) => localStorage.setItem("split.language", l), lang);
      await page.reload();
      const w = words[lang];
      const cases = [
        ["Owe", w.owe, w.amounts[0], "owe"],
        ["Owed", w.owed, w.amounts[1], "owed"],
        ["Owe most", w.owe, w.amounts[2], "owe"],
        ["Owed most", w.owed, w.amounts[3], "owed"],
        ["Square", w.square, w.square, "label"],
      ] as const;
      for (const [title, label, text, way] of cases) {
        await toList();
        await row(title).locator(".group-line").filter({ hasText: /\S/ }).waitFor({ timeout: 10_000 });
        const line = way === "label" ? undefined : await both(page, () => row(title).locator(".group-line b"));
        const lineText = plainText(await row(title).locator(".group-line").innerText());
        // The amount alone is what shows; a screen reader hears it in words, unsigned, and not the bare figure.
        const said = way === "label" ? undefined : plainText(await row(title).locator(".group-line .sr-only").textContent());
        const named = way === "label" ? undefined : { hidden: await row(title).locator(".group-line b").getAttribute("aria-hidden"), tree: plainText(await row(title).ariaSnapshot()) };
        await open(title);
        await page.waitForFunction((t) => document.querySelector(".hero-figure")?.getAttribute("data-text")?.replace(/[\u00a0\u202f]/g, " ") === t, text, { timeout: 5000 }).catch(() => undefined);
        const top = await both(page, () => page.locator(way === "label" ? ".hero-figure" : ".hero-figure .money"));
        const heading = await page.locator(".hero-label").first().innerText();
        for (const scheme of ["light", "dark"] as const) {
          const paint = PAINT[scheme][way];
          const words = `${label} ${text.replace(/^[+\u2212]/, "")}`;
          const ok = drawnWell(top[scheme], text, paint) && (way === "label" ? lineText === w.square && !/[+\u2212-]/.test(lineText) : heading === label && drawnWell(line![scheme], text, paint) && !lineText.split(text)[0]!.trim() && said === words && named!.hidden === "true" && named!.tree.includes(words) && !named!.tree.includes(text));
          check(`${where}, ${lang}, ${scheme}: "${title}" reads ${text}${way === "label" ? ", in the text's own colour, with no sign" : `, in ${way === "owe" ? "red" : "green"}, under "${label}" at the top and alone in the list, said "${words}" to a screen reader`}`, ok, { top: top[scheme], line: line?.[scheme], heading, lineText, said, named, contrast: contrast(top[scheme].color, top[scheme].bg, top[scheme].page) });
        }
      }
      // Under Balances, each person's balance is the same thing: signed, and in the same colours. What's to settle isn't.
      await toList();
      await open("Owe");
      await page.getByRole("tab").nth(1).click();
      await page.locator(".balances li").first().waitFor();
      const mine = await look(page.locator('.balances li[data-member="Bea"] .amount'));
      const bob = await look(page.locator('.balances li[data-member="Bob"] .amount'));
      const settle = await look(page.locator(".transfers .amount"));
      check(`${where}, ${lang}: under Balances each person's balance has its sign and its colour, what's to settle has neither`, drawnWell(mine, w.amounts[0], PAINT.light.owe) && drawnWell(bob, w.amounts[0].replace("\u2212", "+"), PAINT.light.owed) && settle.color === PAINT.light.label, { mine, bob, settle });
      await page.getByRole("tab").first().click();
    }
    await page.evaluate(() => localStorage.removeItem("split.language"));
    await page.reload();
  };

  // A phone as narrow as an iPhone SE: the list is its own screen.
  await bea.setViewportSize({ width: 375, height: 667 });
  await checkAll(
    bea,
    "375 px",
    "",
    async () => {
      // (The way back by what it is: its name is the language's.)
      if (await bea.locator(".hero").isVisible()) await bea.locator("#root .nav-back").first().click();
      await bea.locator(".groups").waitFor();
    },
    async (title) => {
      await bea.locator(".groups .group-row").filter({ has: bea.locator(".group-name", { hasText: new RegExp(`^${title}$`) }) }).click();
      await bea.locator(".hero").waitFor();
    },
  );
  await bea.setViewportSize({ width: 390, height: 844 });

  // A desktop: the list beside the group.
  const wide = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "en-US", storageState: await bea.context().storageState({ indexedDB: true }) });
  contexts.push(wide);
  await wide.addInitScript("window.__name = (f) => f");
  const desk = await wide.newPage();
  await desk.goto(BASE);
  await checkAll(
    desk,
    "1440 px",
    ".pane-list",
    () => desk.locator(".pane-list").waitFor(),
    async (title) => {
      await desk.locator(".pane-list .group-row").filter({ has: desk.locator(".group-name", { hasText: new RegExp(`^${title}$`) }) }).click();
      await desk.locator(".pane-main .large-title", { hasText: new RegExp(`^${title}$`) }).waitFor();
    },
  );
}

// 18. The PWA, where there is one (a built app; `vite dev` serves no service worker) -------------------------
const sw = await fetch(`${BASE}/sw.js`).then((r) => r.ok && (r.headers.get("content-type") ?? "").includes("javascript"), () => false);
if (sw) {
  const manifest = await fetch(`${BASE}/manifest.webmanifest`).then((r) => r.json() as Promise<Record<string, any>>, () => undefined);
  check("the manifest names the app, starts standalone and has Basque's icons at 192 and 512 px, one maskable", manifest?.display === "standalone" && manifest.short_name?.length > 0 && manifest.id === "/" && manifest.icons?.some((i: any) => i.sizes === "512x512" && i.purpose === "maskable") && manifest.icons.some((i: any) => i.sizes === "192x192") && manifest.icons.every((i: any) => i.src.startsWith("/icons/basque/")), manifest);
  const others = await Promise.all(["mandarin", "new-york", "no-bake"].map((id) => fetch(`${BASE}/manifest-${id}.webmanifest`).then((r) => r.json() as Promise<Record<string, any>>, () => undefined)));
  check("…and one per other icon, the same app in each", others.every((m, i) => m?.id === "/" && m.name === manifest?.name && m.icons?.every((x: any) => x.src.startsWith(`/icons/${["mandarin", "new-york", "no-bake"][i]}/`))));
  // Chrome on Android paints an installed app's navigation bar with the manifest's theme_color, in light and dark alike
  // (manifest.config.ts): none of them has one, and the launch screen is the light page.
  check("no manifest has a theme_color (it would be the bar behind Android's gesture handle, light and dark), and each starts on the light page", [manifest, ...others].every((m) => m && !("theme_color" in m) && m.background_color === "#ffffff"), [manifest, ...others].map((m) => [m?.theme_color, m?.background_color]));
  const icon = await fetch(`${BASE}/icons/basque/apple-touch-icon.png`);
  check("the icons exist", icon.ok && icon.headers.get("content-type") === "image/png");
  const worker = await (await fetch(`${BASE}/sw.js`)).text();
  check("the service worker doesn't fetch the four icon sets up front: they're kept as they're used", !/icons\/(basque|mandarin|new-york|no-bake)\//.test(worker) && /\/icons\//.test(worker));
  // Link previews: what a messenger's fetcher reads, for the app and for an invite link. The same page for both.
  const preview = async (path: string, ua: string) => {
    const html = await (await fetch(`${BASE}${path}`, { headers: { "User-Agent": ua } })).text();
    const meta = Object.fromEntries([...html.matchAll(/<meta (?:property|name)="((?:og|twitter):[a-z:_]+)" content="([^"]*)"/g)].map((m) => [m[1]!, m[2]!]));
    return meta;
  };
  const home = await preview("/", "WhatsApp/2.23.20.0 A");
  const invite = await preview("/join/0123456789abcdef0123456789abcdef", "TelegramBot (like TwitterBot)");
  check("the page has a link preview: a large picture at an absolute https address with its size, type and alt, a title, a description", /^https:\/\/[^/]+\/og\.jpg\?v=[0-9a-f]+$/.test(home["og:image"] ?? "") && home["og:image:width"] === "1200" && home["og:image:height"] === "630" && home["og:image:type"] === "image/jpeg" && !!home["og:image:alt"] && home["twitter:card"] === "summary_large_image" && home["og:title"] === "Open Cost Split" && !!home["og:description"], home);
  check("…named for X too: its title, description and the same picture", home["twitter:title"] === home["og:title"] && home["twitter:description"] === home["og:description"] && home["twitter:image"] === home["og:image"], home);
  const robots = await fetch(`${BASE}/robots.txt`);
  const robotsText = await robots.text();
  check("robots.txt is a real one that lets every crawler fetch the page (its noindex keeps it out of search), not the app's page", robots.ok && (robots.headers.get("content-type") ?? "").startsWith("text/plain") && /User-agent: \*\nAllow: \//.test(robotsText) && !/^Disallow:/m.test(robotsText), robotsText.slice(0, 80));
  check("…and an invite link has the very same preview, nothing of the group in it", JSON.stringify(invite) === JSON.stringify(home) && !JSON.stringify(invite).includes("0123456789abcdef"), invite);
  const og = await fetch(`${BASE}${new URL(home["og:image"] ?? "https://x/og.jpg").pathname}`);
  const ogBytes = Buffer.from(await og.arrayBuffer());
  const ogMeta = await (await import("sharp")).default(ogBytes).metadata().catch(() => undefined);
  check("the preview picture is a 1200 × 630 JPEG under 300 KB", og.ok && og.headers.get("content-type") === "image/jpeg" && ogMeta?.width === 1200 && ogMeta.height === 630 && ogBytes.length < 300 * 1024, { type: og.headers.get("content-type"), width: ogMeta?.width, height: ogMeta?.height, bytes: ogBytes.length });
  check("…and isn't kept for offline: nobody needs it there", !/og\.jpg/.test(worker));
  // After a deploy, a page from before asking for one of its old chunks gets a 404, not the app's page kept for a year as that script.
  const gone = await fetch(`${BASE}/assets/index-0nlyBefore.js`);
  check("a file under /assets/ that isn't there is a 404 kept nowhere, not the app's page", gone.status === 404 && !(gone.headers.get("content-type") ?? "").includes("html") && /no-store/.test(gone.headers.get("cache-control") ?? ""), { status: gone.status, type: gone.headers.get("content-type"), cache: gone.headers.get("cache-control") });
  const html = await (await fetch(BASE)).text();
  // The manifest's <link> is added by a script in the head, never written in the HTML: Safari takes the first one it
  // sees, at once, so one written there could never carry the handoff to the app added to the Home Screen (20b).
  check("the page links the touch icon and the launch screens, adds its manifest from the head (no <link> of its own), and allows zooming", !/<link rel="manifest"/.test(html) && /l\.rel='manifest'/.test(html) && /apple-touch-icon/.test(html) && /apple-touch-startup-image/.test(html) && /viewport-fit=cover/.test(html) && !/maximum-scale|user-scalable/.test(html));
  const pwa = await device("pwa");
  await pwa.goto(BASE);
  const manifestLinks = await pwa.evaluate(() => [...document.querySelectorAll('link[rel="manifest"]')].map((l) => l.getAttribute("href")));
  check("…in Chrome that's one link, to the plain manifest", JSON.stringify(manifestLinks) === JSON.stringify(["/manifest.webmanifest"]), manifestLinks);
  const controlled = await seen(pwa.waitForFunction(async () => (await navigator.serviceWorker.ready) && navigator.serviceWorker.controller !== null, undefined, { timeout: 20_000 }));
  check("a service worker takes control", controlled);
  check("…caches the app's files, and doesn't make an announcement of it", (await seen(pwa.waitForFunction(async () => (await caches.keys()).length > 0, undefined, { timeout: 10_000 }))) && (await pwa.getByText(/offline/i).count()) === 0);
  await pwa.getByRole("button", { name: "New group" }).click();
  await pwa.getByLabel("What's it for?").fill("Offline group");
  await pwa.getByLabel("Your name").fill("Pat");
  await pwa.getByRole("button", { name: "Create group" }).click();
  await visible(pwa, "Nothing yet");
  await pwa.context().setOffline(true);
  await pwa.reload();
  check("with no network, a reload still loads the app and the group", (await visible(pwa, "Offline group", 10_000)) && (await visible(pwa, "Nothing yet")));
  await startExpense(pwa, "Candles", "4.50");
  await save(pwa);
  check("…and it takes an expense", await seen(expenseRow(pwa, "Candles").waitFor()));
  // Everything that comes after the first paint (the trays, People, Settings, the install guide) is kept for offline too.
  await expenseRow(pwa, "Candles").click();
  check("…offline, an expense opens for editing", await seen(tray(pwa).waitFor({ timeout: 5000 })));
  await tray(pwa).getByRole("button", { name: /^When: / }).click();
  check("…its day opens on the calendar", await seen(tray(pwa).locator(".dates").waitFor({ timeout: 5000 })));
  await trayBack(pwa);
  await tray(pwa).getByRole("button", { name: "Choose a picture" }).click();
  check("…and so do the pictures to choose from", await seen(tray(pwa).getByLabel("Search pictures").waitFor({ timeout: 5000 })));
  await trayBack(pwa);
  await closeSheet(pwa);
  await pwa.locator(".tray-layer").waitFor({ state: "detached" });
  await people(pwa);
  check("…People opens offline", await seen(pwa.locator(".members").waitFor({ timeout: 5000 })));
  await backButton(pwa);
  await backButton(pwa);
  await pwa.getByRole("button", { name: "Settings" }).click();
  check("…and Settings", await seen(tray(pwa).getByText("Check for updates").waitFor({ timeout: 5000 })));
  await closeSheet(pwa);
  await pwa.locator(".tray-layer").waitFor({ state: "detached" });
  await pwa.goto(`${BASE}/join/${"0".repeat(32)}#${"x".repeat(32)}`).catch(() => {});
  check("an invite link opened offline says it needs a connection, instead of a browser error page", await visible(pwa, "You're offline", 10_000));
  await pwa.context().setOffline(false);
} else {
  console.log("– no service worker at this address (vite dev): the PWA checks are skipped. Run against a build or the deployed app.");
}

// 18a. A browser that won't give the app its storage ---------------------------------------------------------------
{
  // Site data blocked: even reaching for localStorage throws, as Chrome and Firefox do then. The app's
  // settings are simply not there; the groups (IndexedDB) still are.
  const page = await device("blocked");
  await page.addInitScript(() => {
    Object.defineProperty(window, "localStorage", { configurable: true, get: () => { throw new DOMException("The operation is insecure.", "SecurityError"); } });
  });
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(BASE);
  check("with localStorage blocked the app still starts", await visible(page, /see who owes whom/), errors);
  await page.getByRole("button", { name: "New group" }).first().click();
  await page.getByLabel("What's it for?").fill("No storage");
  await page.getByLabel("Your name").fill("Pat");
  await page.getByRole("button", { name: "Create group" }).click();
  check("…and makes a group, with nothing thrown on the way", (await visible(page, "Nothing yet")) && errors.length === 0, errors);
  await page.context().close();
  contexts.splice(contexts.indexOf(page.context()), 1);
}

// 18b. Motion only where the phone can draw it -------------------------------------------------------------------
check("a phone drawing 60 frames a second gets all the motion", (await alice.evaluate(() => document.documentElement.dataset.motion)) === "full", await alice.evaluate(() => document.documentElement.dataset.fps));
{
  // An iPhone in Low Power Mode: scripts get 30 frames a second.
  const slow = await device("slow");
  await slow.addInitScript(() => {
    window.requestAnimationFrame = (cb) => setTimeout(() => cb(performance.now()), 1000 / 30) as unknown as number;
  });
  await slow.goto(BASE);
  check("at 30 frames a second the app notices, and switches to the light tier", await seen(slow.locator('html[data-motion="light"]').waitFor({ state: "attached", timeout: 5000 })), await slow.evaluate(() => document.documentElement.dataset.fps));
  await slow.getByRole("button", { name: "New group" }).click();
  await slow.getByLabel("What's it for?").fill("Slow");
  await slow.getByLabel("Your name").fill("Sam");
  await slow.getByRole("button", { name: "Create group" }).click();
  await startExpense(slow, "Beer", "4.5");
  check("…where digits and labels just change: no rolling numbers, no letter-by-letter morph", (await tray(slow).locator("number-flow-react").count()) === 0 && (await tray(slow).locator(".typed-plain").innerText()) === "4.5" && (await tray(slow).locator(".morph span").count()) === 0);
  await save(slow);
  check("…and the expense is added all the same, with nothing left flying", (await seen(expenseRow(slow, "Beer").waitFor())) && (await slow.locator("body > img").count()) === 0 && (await slow.locator("#root number-flow-react").count()) === 0);
  await slow.evaluate(() => {
    window.requestAnimationFrame = (cb) => setTimeout(() => cb(performance.now()), 1000 / 60) as unknown as number;
    document.dispatchEvent(new Event("visibilitychange"));
  });
  check("back at full speed when the app comes to the front again, it gets its motion back", await seen(slow.locator('html[data-motion="full"]').waitFor({ state: "attached", timeout: 5000 })));
  const calm = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: "reduce" });
  contexts.push(calm);
  const still = await calm.newPage();
  await still.goto(BASE);
  check("someone who asked for less motion gets none", (await still.evaluate(() => document.documentElement.dataset.motion)) === "none");
}

/** tsx wraps a function that has a name in a helper; a page that's handed such a function needs the helper too. */
const NAMED = "window.__name = (f) => f";

// 18c. Entering data on small phones: nothing clipped, nothing to scroll ------------------------------------------
// Headless Chrome has no software keyboard, so one is played: with a field focused, the window gets as
// short as what an iPhone leaves above its keyboard, the bar over it and Safari's own. (Measured in the
// simulator: 287 px on an iPhone SE, 377 on an iPhone 17 Pro; the owner's own phone left 366.)
{
  /** Where the tray's parts are, against the tray and what can be seen. */
  const fits = (page: Page) =>
    page.evaluate(() => {
      const layer = document.querySelector(".tray-layer:not([data-leaving])")!;
      const card = layer.querySelector(".tray")!.getBoundingClientRect();
      const size = layer.querySelector(".tray-size")!;
      const seenTo = visualViewport!.offsetTop + visualViewport!.height;
      const inside = (el: Element | null) => {
        if (!el) return true;
        const r = el.getBoundingClientRect();
        return r.height > 0 && r.top >= card.top - 0.5 && r.bottom <= card.bottom + 0.5 && r.top >= visualViewport!.offsetTop - 0.5 && r.bottom <= seenTo + 0.5;
      };
      const body = [...layer.querySelectorAll(".tray-body")].at(-1)!;
      return {
        button: inside(body.querySelector(".button.big")),
        field: inside(body.querySelector("input:focus")),
        pad: [...body.querySelectorAll(".key")].every(inside),
        card: card.top >= visualViewport!.offsetTop - 0.5 && card.bottom <= seenTo + 0.5,
        scrolls: size.scrollHeight > size.clientHeight + 1,
        steps: [...layer.querySelector(".tray")!.classList].filter((c) => c.startsWith("tight-")).length,
        thing: getComputedStyle(body.querySelector(".entry-thing") ?? body).opacity !== "0" && (body.querySelector(".entry-thing")?.getBoundingClientRect().height ?? 0),
        figure: parseFloat(getComputedStyle(body.querySelector(".figure") ?? body).fontSize),
      };
    });
  const ok = (f: Awaited<ReturnType<typeof fits>>) => f.button && f.field && f.pad && f.card && !f.scrolls;
  const settle = (page: Page) => page.waitForTimeout(450);

  // [what it is, width, height with Safari's bars, height left with the keyboard up]
  const phones: [string, number, number, number][] = [
    ["an iPhone SE in Safari", 375, 549, 287],
    ["an iPhone 13 mini in Safari", 375, 629, 320],
    ["an iPhone 17 Pro in Safari", 402, 714, 366],
    ["an iPhone 17 Pro Max in Safari", 440, 796, 440],
    ["a small Android phone (360 by 640) in Chrome", 360, 572, 300],
  ];
  for (const [name, width, height, above] of phones) {
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: "en-US" });
    contexts.push(context);
    const page = await context.newPage();
    page.on("pageerror", (e) => console.log(`  [${name} page error] ${e.message}`));
    await page.addInitScript(NAMED);
    await page.goto(BASE);
    await page.getByRole("button", { name: "New group" }).click();
    await page.getByLabel("What's it for?").fill("Malta");
    await page.getByLabel("Your name").fill("Phil");
    // The new group's own tray, with the keyboard it opens with.
    await page.getByLabel("What's it for?").focus();
    await page.setViewportSize({ width, height: above });
    await settle(page);
    let f = await fits(page);
    check(`${name}: naming a group with the keyboard up, the fields and "Create group" are all in view`, ok(f) && (await page.evaluate(() => document.documentElement.classList.contains("keyboard-up"))), f);
    // The currency, with the keyboard still up: the search and a few rows above it, only the list scrolling.
    await page.locator("[data-currency-choice]").click();
    await settle(page);
    const picker = await page.evaluate(() => {
      const layer = document.querySelector(".tray-layer:not([data-leaving])")!;
      const card = layer.querySelector(".tray")!.getBoundingClientRect();
      const list = layer.querySelector(".currency-list")!.getBoundingClientRect();
      const row = layer.querySelector(".currency-option")!.getBoundingClientRect();
      const size = layer.querySelector(".tray-size")!;
      return { caret: document.activeElement?.getAttribute("role") === "combobox", card: card.top >= -0.5 && card.bottom <= innerHeight + 0.5, rows: +(list.height / row.height).toFixed(1), trayScrolls: size.scrollHeight > size.clientHeight + 1 };
    });
    check(`${name}: choosing the currency with the keyboard up, the search has the caret and three rows or more show above the keyboard; only the list scrolls`, picker.caret && picker.card && picker.rows >= 3 && !picker.trayScrolls, picker);
    await trayBack(page);
    await page.getByLabel("What's it for?").blur();
    await page.setViewportSize({ width, height });
    await page.getByRole("button", { name: "Create group" }).click();
    await page.getByRole("button", { name: "Add people" }).click();
    for (const person of ["Anna", "Ben", "Carla", "Dev"]) {
      await page.getByPlaceholder("Add someone by name…").fill(person);
      await page.getByRole("button", { name: "Add", exact: true }).click();
      await tray(page).getByRole("button", { name: "Later" }).click();
      await page.locator(".tray-layer").waitFor({ state: "detached" });
    }
    await backButton(page);

    // The amount, on the app's own pad.
    await page.locator(".dock").getByRole("button", { name: "Add expense" }).click();
    await keys(page, "49.8");
    await settle(page);
    f = await fits(page);
    check(`${name}: typing an amount, every key of the pad and "Next" are in view, and the tray doesn't scroll`, ok(f), f);
    if (height >= 790) check(`${name}: with room to spare nothing gives way: the object and the figure are full size`, f.steps === 0 && f.thing === 76 && f.figure === 64, f);

    // What for: the keyboard comes up.
    await tray(page).getByLabel("What for?").focus();
    await page.setViewportSize({ width, height: above });
    await settle(page);
    f = await fits(page);
    check(`${name}: typing what it was for, the field and the button are whole, inside the tray, above the keyboard`, ok(f) && (await tray(page).locator(".keypad").count()) === 0, f);
    // The entry as it will be in the list: the picture, the words, the amount, side by side; and under the row,
    // who paid, who it's for and when, still there to tap (issue: "after entering the amount, the controls disappear").
    const entry = await tray(page)
      .locator(".entry")
      .evaluate((el) => {
        const box = (sel: string) => el.querySelector(sel)!.getBoundingClientRect();
        const [thing, what, amount] = [box(".entry-thing"), box(".what"), box(".figure")];
        const chips = el.parentElement!.querySelector(".chips")!;
        const line = chips.getBoundingClientRect();
        const style = (sel: string) => getComputedStyle(el.querySelector(sel)!);
        return {
          row: el.hasAttribute("data-row"),
          picture: Math.round(thing.height),
          inOrder: thing.right <= what.left && what.right <= amount.left,
          side: amount.top < thing.bottom && amount.bottom > thing.top,
          chips: [...chips.querySelectorAll(".chip")].map((c) => c.textContent).join(" · "),
          chipsUnder: line.top >= thing.bottom - 1 && line.height > 0 && line.height < 48,
          words: [parseFloat(style(".what").fontSize), Number(style(".what").fontWeight)],
          figure: [parseFloat(style(".figure").fontSize), Number(style(".figure").fontWeight)],
        };
      });
    check(`${name}: …the entry is laid out as it will be in the list: the picture, the words in bold, the amount at the end, bold; and "Paid by you · For everyone · Today" under it, to tap`, entry.row && entry.picture >= 44 && entry.inOrder && entry.side && entry.chipsUnder && entry.chips === "Paid by you · For everyone · Today" && entry.words[0]! >= 20 && entry.words[1]! >= 700 && entry.figure[0]! >= 24 && entry.figure[1]! >= 700, entry);
    await page.keyboard.type("Taxi");
    check(`${name}: …the button says what it adds`, await seen(tray(page).getByRole("button", { name: /^Add \$49\.80/ }).waitFor({ timeout: 3000 })));

    // The keyboard goes: everything comes back.
    await tray(page).getByLabel("What for?").blur();
    await page.setViewportSize({ width, height });
    await settle(page);
    const back = await fits(page);
    check(`${name}: when the keyboard goes the pad is back and the tray is as it was`, ok(back) && (await tray(page).locator(".keypad").count()) === 1 && !(await page.evaluate(() => document.documentElement.classList.contains("keyboard-up"))), back);

    // Who's in, by amount: a list of people and the pad at once.
    await tray(page).getByRole("button", { name: "For everyone" }).click();
    await tray(page).getByRole("radio", { name: "By amount" }).click();
    await settle(page);
    f = await fits(page);
    check(`${name}: splitting by amount between five, the pad and the button are in view; only the list of people scrolls`, ok(f) && (await tray(page).locator(".people li").count()) === 5, f);
    await tray(page).getByRole("button", { name: "Back", exact: true }).click();
    await settle(page);

    // The picture: a search field with the keyboard up.
    await tray(page).getByRole("button", { name: "Choose a picture" }).click({ force: true }).catch(() => {});
    if ((await tray(page).getByLabel("Search pictures").count()) > 0) {
      await tray(page).getByLabel("Search pictures").focus();
      await page.setViewportSize({ width, height: above });
      await settle(page);
      f = await fits(page);
      check(`${name}: searching the pictures with the keyboard up, the field is in view and the tray doesn't scroll`, ok(f), f);
      await tray(page).getByLabel("Search pictures").blur();
      await page.setViewportSize({ width, height });
      await tray(page).getByRole("button", { name: "Back", exact: true }).click();
      await settle(page);
    }
    await save(page);
    check(`${name}: and the expense is added`, await seen(expenseRow(page, "Taxi").waitFor({ timeout: 5000 })));
    const dock = await page.evaluate(() => {
      const r = document.querySelector(".dock .button")!.getBoundingClientRect();
      return { bottom: r.bottom, top: r.top, window: innerHeight, trays: document.querySelectorAll(".tray-layer").length, keyboard: document.documentElement.classList.contains("keyboard-up") };
    });
    check(`${name}: after the tray has closed, "Add expense" is whole and above the bottom of the screen`, dock.top > 0 && dock.bottom <= dock.window - 8 && !dock.keyboard, dock);
    await context.close();
    contexts.splice(contexts.indexOf(context), 1);
  }
}

// 18d. Installed to the Home Screen: the whole screen, and nothing left behind by a tray ---------------------------
{
  const html = await (await fetch(BASE)).text();
  check("installed, the page reaches under the status bar (translucent bar, viewport-fit=cover), so the strip is the page's own colour", /name="apple-mobile-web-app-status-bar-style" content="black-translucent"/.test(html) && /viewport-fit=cover/.test(html));
  for (const scheme of ["light", "dark"] as const) {
    // An installed app on an iPhone 17 Pro: the screen is 874 tall. iOS either gives the page all of it
    // (edge to edge) or starts it under a status bar of its own and gives it 812.
    for (const [how, height] of [["edge to edge", 874], ["under a status bar of the system's own", 812]] as const) {
      const context = await browser.newContext({ viewport: { width: 402, height }, screen: { width: 402, height: 874 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: scheme });
      contexts.push(context);
      const page = await context.newPage();
      await page.addInitScript(() => Object.defineProperty(navigator, "standalone", { value: true }));
      await page.addInitScript(NAMED);
      const cdp = await context.newCDPSession(page);
      await cdp.send("Emulation.setEmulatedMedia", { features: [{ name: "display-mode", value: "standalone" }, { name: "prefers-color-scheme", value: scheme }] });
      await page.goto(BASE);
      await page.getByRole("button", { name: "New group" }).click();
      await page.getByLabel("What's it for?").fill("Malta");
      await page.getByLabel("Your name").fill("Phil");
      await page.getByRole("button", { name: "Create group" }).click();
      await page.locator(".dock .button").waitFor();
      await page.locator(".tray-layer").first().waitFor({ state: "detached" });
      const look = () =>
        page.evaluate(() => {
          const r = document.querySelector(".dock .button")!.getBoundingClientRect();
          const bg = (el: Element) => getComputedStyle(el).backgroundColor;
          const hex = (c: string) => "#" + (c.match(/\d+/g) ?? []).slice(0, 3).map((n) => Number(n).toString(16).padStart(2, "0")).join("");
          const theme = [...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')].find((m) => matchMedia(m.media).matches)?.content;
          // Anything fixed to the top edge with a see-through colour of its own is what iOS takes the status bar's tint from.
          const tints = [...document.querySelectorAll<HTMLElement>("#overlays *")].filter((el) => el.getBoundingClientRect().top <= 0 && /rgba\(.*, 0?\.\d+\)/.test(bg(el))).length;
          return { standalone: document.documentElement.classList.contains("standalone"), root: document.getElementById("root")!.getBoundingClientRect().height, window: innerHeight, bottom: r.bottom, page: [hex(bg(document.documentElement)), hex(bg(document.body)), hex(bg(document.getElementById("root")!))], theme, trays: document.querySelectorAll(".tray-layer").length, tints };
        });
      let l = await look();
      check(`installed, ${scheme}, ${how}: the app is exactly as tall as what iOS gives it, and "Add expense" is whole above the bottom edge`, l.standalone && l.root === l.window && l.bottom <= l.window - 8, l);
      check(`installed, ${scheme}, ${how}: html, body and the app are the colour the status bar is told to be`, l.page.every((c) => c === l.theme), l);
      // Open the expense tray, type with the keyboard up, close it.
      await page.locator(".dock").getByRole("button", { name: "Add expense" }).click();
      await keys(page, "12");
      const open = await look();
      check(`installed, ${scheme}, ${how}: a tray's dimmed backdrop is an image, not a colour for iOS to tint its bars from`, open.trays === 1 && open.tints === 0, open);
      await tray(page).getByLabel("What for?").focus();
      // Installed, iOS shrinks the page as well as the part that can be seen.
      await page.setViewportSize({ width: 402, height: 471 });
      await page.waitForTimeout(450);
      const up = await page.evaluate(() => {
        const b = document.querySelector(".tray .button.big")!.getBoundingClientRect();
        const c = document.querySelector(".tray")!.getBoundingClientRect();
        return { keyboard: document.documentElement.classList.contains("keyboard-up"), button: b.bottom, tray: c.bottom, top: c.top, window: innerHeight };
      });
      check(`installed, ${scheme}, ${how}: with the keyboard up the tray rises above it, button and all`, up.keyboard && up.top >= 0 && up.button <= up.tray && up.tray <= up.window, up);
      await tray(page).getByLabel("What for?").blur();
      await page.setViewportSize({ width: 402, height });
      await page.waitForTimeout(450);
      await tray(page).getByRole("button", { name: "Close" }).click();
      await page.locator(".tray-layer").first().waitFor({ state: "detached", timeout: 3000 }).catch(() => {});
      l = await look();
      check(`installed, ${scheme}, ${how}: after the tray has closed nothing of it is left, and the app is back to its full height with "Add expense" whole`, l.trays === 0 && l.root === l.window && l.bottom <= l.window - 8 && l.page.every((c) => c === l.theme), l);
      await context.close();
      contexts.splice(contexts.indexOf(context), 1);
    }
  }
}

// 18d (Android). Installed on Android: the status bar is the colour of what's under it ------------------------------
// Chrome keeps an installed app out of its bars and colours the status bar from the theme-color meta
// (src/platform/system-bars.ts). With a tray up that is the dimmed page, frame by frame with the scrim;
// under the handover's cover the page again. In a tab, the meta is the page's own whatever is open.
{
  const PIXEL = "Mozilla/5.0 (Linux; Android 17; Pixel 10a) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Mobile Safari/537.36";
  for (const scheme of ["light", "dark"] as const) {
    for (const installed of [true, false]) {
      const context = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2.625, isMobile: true, hasTouch: true, colorScheme: scheme, userAgent: PIXEL });
      contexts.push(context);
      const page = await context.newPage();
      await page.addInitScript(NAMED);
      // Installed, Chrome on Android matches (display-mode: standalone); its emulation over CDP doesn't reach matchMedia.
      if (installed) await page.addInitScript(() => {
        const real = window.matchMedia.bind(window);
        const installed = (media: string) => ({ matches: true, media, onchange: null, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false }) as MediaQueryList;
        window.matchMedia = (query: string) => (/display-mode:\s*standalone/.test(query) ? installed(query) : real(query));
      });
      await page.goto(BASE);
      await page.getByRole("button", { name: "New group" }).click();
      await page.getByLabel("What's it for?").fill("Malta");
      await page.getByLabel("Your name").fill("Phil");
      await page.getByRole("button", { name: "Create group" }).click();
      await page.locator(".dock .button").waitFor();
      await page.locator(".tray-layer").first().waitFor({ state: "detached" });
      await page.waitForTimeout(100);
      const bar = () => page.evaluate(() => [...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')].find((m) => matchMedia(m.media).matches)!.content);
      const pageColour = scheme === "light" ? "#ffffff" : "#000000";
      const where = `Android, ${installed ? "installed" : "in a tab"}, ${scheme}`;
      check(`${where}: at rest the status bar is the page's colour`, (await bar()) === pageColour, await bar());
      // Every frame of the scrim's fade: what it is at, and what the bar was told.
      await page.evaluate(() => {
        const w = window as unknown as { frames_: { op: number; bar: string }[] };
        w.frames_ = [];
        const meta = () => [...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')].find((m) => matchMedia(m.media).matches)!.content;
        const loop = () => {
          const scrim = document.querySelector(".tray-layer:not([data-leaving]) .tray-scrim");
          if (scrim) w.frames_.push({ op: Number(getComputedStyle(scrim).opacity), bar: meta() });
          if (w.frames_.length < 90) requestAnimationFrame(loop);
        };
        requestAnimationFrame(loop);
      });
      await page.locator(".dock").getByRole("button", { name: "Add expense" }).click();
      await page.waitForTimeout(900);
      const frames = await page.evaluate(() => (window as unknown as { frames_: { op: number; bar: string }[] }).frames_);
      // The scrim is black at 32% (trays.css): over white #adadad, over black still black.
      const dimmed = scheme === "light" ? "#adadad" : "#000000";
      check(`${where}: with a tray up the status bar is ${installed ? `the dimmed page (${dimmed})` : "still the page's colour"}`, (await bar()) === (installed ? dimmed : pageColour), await bar());
      if (installed && scheme === "light") {
        const grey = (h: string) => parseInt(h.slice(1, 3), 16);
        // What the bar should be over the scrim at an opacity; it may be told a frame late, never later.
        const over = (op: number) => 255 - 0.32 * op * 255;
        const off = frames.map((f, i) => Math.min(Math.abs(grey(f.bar) - over(f.op)), Math.abs(grey(f.bar) - over(frames[Math.max(0, i - 1)]!.op))));
        check(`${where}: the bar fades with the scrim, never more than a frame behind it`, new Set(frames.map((f) => f.bar)).size >= 5 && Math.max(...off) <= 1.5, { frames: frames.length, worst: Math.max(...off), steps: new Set(frames.map((f) => f.bar)).size });
        // The handover's cover over the tray (src/platform/handover.ts): the plain page colour again.
        await page.evaluate(() => {
          const el = document.createElement("div");
          el.className = "handover";
          document.body.appendChild(el);
          void el.offsetWidth;
          el.dataset.on = "";
        });
        await page.waitForTimeout(400);
        check(`${where}: under the handover's cover the status bar is the page's colour again`, (await bar()) === pageColour, await bar());
        await page.evaluate(() => document.querySelector(".handover")!.remove());
        await page.waitForTimeout(100);
      }
      await tray(page).getByRole("button", { name: "Close" }).click();
      await page.locator(".tray-layer").first().waitFor({ state: "detached", timeout: 3000 }).catch(() => {});
      await page.waitForTimeout(100);
      check(`${where}: the tray gone, the status bar is the page's colour`, (await bar()) === pageColour, await bar());
      await context.close();
      contexts.splice(contexts.indexOf(context), 1);
    }
  }
}

// 18e. A ring for the keyboard, never for a finger ------------------------------------------------------------------
{
  const page = await device("ring", "light", "de-DE");
  await page.addInitScript(NAMED);
  await page.goto(BASE);
  await page.getByRole("button", { name: "Einstellungen" }).click();
  const ring = () =>
    page.evaluate(() => {
      const row = document.querySelector(".tray .form-row:has(select)")!;
      const cell = row.closest(".list")!.getBoundingClientRect();
      const after = getComputedStyle(row, "::after");
      const r = row.getBoundingClientRect();
      const drawn = after.content !== "none" && parseFloat(after.borderTopWidth) > 0;
      return { focused: document.activeElement instanceof HTMLSelectElement, keys: "keys" in document.documentElement.dataset, drawn, outline: getComputedStyle(row).outlineStyle, left: r.left + parseFloat(after.left), right: r.right - parseFloat(after.right), cell: [cell.left, cell.right] };
    });
  await tray(page).locator("select").first().tap();
  let r = await ring();
  check("tapping the language row opens its menu and draws no ring around the row", r.focused && !r.drawn && r.outline === "none", r);
  // A tapped menu may have its popup open, and the popup takes the next key, not the page: Chrome on Linux
  // draws one even headless (seen on the CI runner: a Tab after the tap never reached the page, so nothing
  // said a keyboard was in use). Put the focus elsewhere first, which closes it; then a key says there's a
  // keyboard in use, and the menu is reached again.
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press("Tab");
  await tray(page).locator("select").first().focus();
  r = await ring();
  check("reached by keyboard, the row's ring is the row itself: the full width of its grey cell", r.drawn && Math.abs(r.left - r.cell[0]!) < 1 && Math.abs(r.right - r.cell[1]!) < 1, r);
  await tray(page).getByRole("button", { name: /Über Open Cost Split/ }).tap();
  check("a tapped button or row draws no ring either", await page.evaluate(() => [...document.querySelectorAll("#overlays *")].every((el) => getComputedStyle(el).outlineStyle === "none")));
}

// 18f. Round 7: people and their links, settling up, the day, one name, one black button ---------------------------
{
  /** How many black buttons can be seen: in the tray that's up, or else on the screen. Never more than one. */
  const primaries = (page: Page) =>
    page.evaluate(() => {
      const up = document.querySelector(".tray-layer:not([data-leaving])");
      const shown = (el: Element) => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden";
      };
      // (Not a button on its way out: another tab's, dropping off the screen for a moment, Screen.tsx `Dock`.)
      return [...(up ?? document.getElementById("root")!).querySelectorAll(".button.primary")].filter((el) => shown(el) && !el.closest("[data-leaving]")).length;
    });
  const seenPrimaries: string[] = [];
  const onePrimary = async (page: Page, where: string, exactly?: number) => {
    // (Once the screen or the step has arrived: the one before is still in the page for a moment.)
    await page.waitForTimeout(600);
    const n = await primaries(page);
    if (exactly === undefined ? n > 1 : n !== exactly) seenPrimaries.push(`${where}: ${n}`);
  };
  const trayGone = (page: Page) => seen(page.locator(".tray-layer").waitFor({ state: "detached", timeout: 6000 }));
  const withLine = (page: Page) => page.getByTestId("settles-with").innerText();
  const paidShare = (page: Page, member: string) => page.locator(`.balances li[data-member="${member}"]`).getByTestId("paid-share").innerText();

  const anna = await device("anna");
  const ben = await device("ben", "light", "de-DE");
  const dora = await device("dora", "light", "es-ES");
  await anna.goto(BASE);
  await anna.getByRole("button", { name: "New group" }).waitFor();
  await onePrimary(anna, "home, empty", 1);
  await anna.getByRole("button", { name: "New group" }).click();
  await anna.getByLabel("What's it for?").fill("Malta");
  await pickCurrency(anna, "EUR");
  await anna.getByLabel("Your name").fill("Anna");
  await onePrimary(anna, "new group tray", 1);
  await anna.getByRole("button", { name: "Create group" }).click();
  await anna.getByRole("button", { name: "Add people" }).click();
  for (const name of ["Ben", "Cleo", "Dora"]) {
    await anna.getByPlaceholder("Add someone by name…").fill(name);
    await anna.getByRole("button", { name: "Add", exact: true }).click();
    if (name === "Ben") {
      // The main path: added, and the link sent at once, in a group that has never left this phone. The
      // group goes to the server, the name with it, and only then is there someone to make a link for.
      await tray(anna).getByRole("button", { name: "Send Ben their link" }).click();
      check("the link can be sent the moment someone is added, even in a group that was never shared", (await seen(anna.locator(".link-url").waitFor({ timeout: 10_000 }))) && (await anna.locator(".error-text").count()) === 0 && (await visible(anna, "Whoever opens it joins as Ben. Works once, for 7 days.")));
      await shot(anna, "round7-link-card");
      await closeSheet(anna);
    } else await tray(anna).getByRole("button", { name: "Later" }).click();
    await trayGone(anna);
  }
  await onePrimary(anna, "people", 0);
  await backButton(anna);
  await startExpense(anna, "Dinner", "90");
  await onePrimary(anna, "expense tray", 1);
  await save(anna);
  await balanceIs(anna, "€67.50");

  // 6. The figure has one line under it. What it's made of is under Balances, per person: paid against share.
  check("your own figure says only who it's from: several people, so a count", (await withLine(anna)) === "from 3 people", await withLine(anna));
  await tab(anna, "Balances");
  check("what each paid and what their share was is under the balances, with the total, once", (await paidShare(anna, "Anna")) === "Paid €90.00 · share €22.50" && (await paidShare(anna, "Ben")) === "Paid €0.00 · share €22.50" && (await anna.getByText(/spent in total/).count()) === 1 && (await anna.getByTestId("total-spent").innerText()) === "€90.00 spent in total", [await paidShare(anna, "Anna"), await paidShare(anna, "Ben")]);
  await shot(anna, "round7-balance-card");
  await tab(anna, "Expenses");
  // (Balances' own button, settling up, drops away for a moment first.)
  await anna.locator(".dock-slot[data-leaving]").waitFor({ state: "detached" });
  // Round 8: the top of a group is the figure and its lines. Settling up isn't there; it lives under the balances.
  const heroControls = (page: Page) => page.locator(".hero").evaluate((el) => [...el.querySelectorAll("button, a")].map((b) => b.textContent));
  check("there is no settle-up control by the figure: nothing to press in the hero at all", (await heroControls(anna)).length === 0 && (await anna.locator(".hero").getByText("Settle up").count()) === 0 && (await anna.locator("#root").getByRole("button", { name: "Settle up" }).count()) === 0 && (await primaries(anna)) === 1, await heroControls(anna));
  check("nothing at the top but the figure: no total, no dots, nothing to swipe to", (await anna.locator(".hero").getByText(/spent in total/).count()) === 0 && (await anna.locator(".hero button, .hero-dots, .hero-pages").count()) === 0 && (await anna.locator(".hero > *").count()) === 3, await anna.locator(".hero").innerText());
  await shot(anna, "round7-group-settle-button");

  // 4. A link for the whole chat: whoever is on the list already says so.
  await people(anna);
  await inviteWith(anna, "A group chat");
  const chat = await linkFromSheet(anna);
  await onePrimary(anna, "link card", 1);
  await closeSheet(anna);
  await ben.goto(chat);
  check("a group link's join screen has a small way in for someone already on the list (German)", (await seen(ben.getByRole("button", { name: "Stehst du schon auf der Liste?" }).waitFor({ timeout: 8000 }))) && (await ben.getByRole("button", { name: "Stehst du schon auf der Liste?" }).evaluate((el) => el.classList.contains("text-button"))) && (await primaries(ben)) === 1);
  check("…and German says Freunde, not Leute", (await visible(ben, /4 Freunde · EUR/)) && (await ben.getByText(/Leute/).count()) === 0);
  await ben.getByRole("button", { name: "Stehst du schon auf der Liste?" }).click();
  const offered = await tray(ben).locator(".person").allInnerTexts();
  check("it offers the names nobody has joined as, and nobody who has", offered.map((o) => o.replace(/\s+/g, " ").trim()).join() === "Be Ben,Cl Cleo,Do Dora", offered);
  await shot(ben, "round7-already-on-list-de");
  await tray(ben).getByRole("button", { name: "Ben" }).click();
  await trayGone(ben);
  check("picked, the button says who you'll be, and there's a way back", (await ben.getByRole("button", { name: "Als Ben beitreten" }).count()) === 1 && (await ben.getByRole("button", { name: "Nicht Ben?" }).count()) === 1 && (await ben.getByLabel("Dein Name").inputValue()) === "Ben");
  await ben.getByRole("button", { name: "Als Ben beitreten" }).click();
  check("he joins as the Ben that was there: what was split with him is his, and nobody new appears", (await balanceIs(ben, "22,50")) && (await seen(anna.locator('.members li[data-member="Ben"][data-joined="yes"]').waitFor({ timeout: 10_000 }))) && (await anna.locator(".members li[data-member]").count()) === 4);
  check("joined and not joined, side by side on the People screen", (await anna.locator('.members li[data-joined="no"]').count()) === 2 && (await anna.locator('.members li[data-joined="no"] .avatar[data-hollow]').count()) === 2 && (await anna.locator('.members li[data-joined="yes"] .avatar[data-hollow]').count()) === 0);
  await shot(anna, "round7-people");
  // D. Numbers follow the device: a German phone writes 17,50 € (here 22,50 €), sign after.
  await ben.getByRole("tab", { name: "Stand" }).click();
  const bensLine = await paidShare(ben, "Ben");
  await ben.getByRole("tab", { name: "Ausgaben" }).click();
  check("on a German phone money reads the German way, in the figure and under the balances", /^−22,50\s€$/.test((await ben.locator(".hero-figure").first().getAttribute("data-text")) ?? "") && /^0,00\s€ bezahlt · Anteil 22,50\s€$/.test(bensLine), [await ben.locator(".hero-figure").first().getAttribute("data-text"), bensLine]);
  // B. The tab is "Stand".
  check("the German tabs: Ausgaben, Stand, Verlauf", (await ben.getByRole("tab").allInnerTexts()).join() === "Ausgaben,Stand,Verlauf");
  // Dora, on a Spanish phone, the same way.
  await dora.goto(chat);
  await dora.getByRole("button", { name: "¿Ya estás en la lista?" }).click();
  check("the list no longer offers Ben (Spanish)", (await tray(dora).locator(".person").allInnerTexts()).map((o) => o.replace(/\s+/g, " ").trim()).join() === "Cl Cleo,Do Dora");
  await tray(dora).getByRole("button", { name: "Dora" }).click();
  await trayGone(dora);
  await dora.getByRole("button", { name: "Unirme como Dora" }).click();
  check("…and she's in as Dora, with the Spanish tab names", (await balanceIs(dora, "22,50")) && (await dora.getByRole("tab").allInnerTexts()).join() === "Gastos,Cuentas,Actividad", await dora.getByRole("tab").allInnerTexts());
  // The links that still let someone in, and a way to turn one off (review 2026-11-27).
  await anna.getByRole("button", { name: "Links that work" }).click();
  const chatRow = tray(anna).locator('[data-links] li[data-link="group"]');
  check("the links that work: the chat link, made by her, with the time it has left", (await seen(chatRow.waitFor({ timeout: 8000 }))) && /A group chat/.test(await chatRow.innerText()) && /By you · \d+ hours? left/.test(await chatRow.innerText()), await chatRow.innerText().catch(() => ""));
  await chatRow.getByRole("button", { name: "Turn off" }).click();
  check("turned off, it's gone from the list, and the link says so", (await seen(chatRow.waitFor({ state: "detached", timeout: 8000 }))) && (await linkStatus(chat)) === "revoked");
  await closeSheet(anna);
  await trayGone(anna);
  check("with expenses in the group, its currency is shown and can't be changed", (await anna.locator("[data-currency-fixed]").innerText()) === "EUR" && (await anna.locator("[data-currency-choice]").count()) === 0);
  // The group's usual split (issue: "predictable split defaults"): set in its settings, where a new expense starts.
  check("the group's settings say who new expenses are for: everyone, to begin with", (await anna.locator("[data-split-choice]").innerText()).replace(/\s+/g, " ").includes("New expenses are for Everyone"), await anna.locator("[data-split-choice]").innerText());
  await anna.locator("[data-split-choice]").click();
  await tray(anna).locator('.people li[data-member="Dora"] .person').click();
  check("…a tap takes someone out, as in an expense's own split", (await tray(anna).locator('.people li[data-member="Dora"] .person').getAttribute("aria-pressed")) === "false");
  await tray(anna).getByRole("button", { name: "Save" }).click();
  await trayGone(anna);
  check("…saved, the row says so", (await anna.locator("[data-split-choice]").innerText()).includes("3 of 4"), await anna.locator("[data-split-choice]").innerText());
  await backButton(anna);
  await anna.locator(".dock").getByRole("button", { name: "Add expense" }).click();
  check("a new expense starts from it: for 3 of 4, with Dora out", (await tray(anna).locator('[data-chip="split"]').innerText()) === "For 3 of 4");
  await tray(anna).locator('[data-chip="split"]').click();
  check("…the split step's title says what it asks: who it's for", (await tray(anna).getAttribute("aria-label")) === "Who's it for?" && (await tray(anna).locator('.people li[data-member="Dora"] .person').getAttribute("aria-pressed")) === "false");
  await tray(anna).locator('.people li[data-member="Dora"] .person').click();
  await tray(anna).locator('.people li[data-member="Ben"] .person').click();
  await trayBack(anna);
  check("…changed for this expense, it says so", (await tray(anna).locator('[data-chip="split"]').innerText()) === "For 3 of 4" && (await tray(anna).locator('[data-chip="payer"]').innerText()) === "Paid by you");
  await anna.keyboard.press("Escape");
  await trayGone(anna);
  await anna.locator(".dock").getByRole("button", { name: "Add expense" }).click();
  await tray(anna).locator('[data-chip="split"]').click();
  check("the next new expense starts from the group's usual split again, not the last one's", (await tray(anna).locator('.people li[data-member="Dora"] .person').getAttribute("aria-pressed")) === "false" && (await tray(anna).locator('.people li[data-member="Ben"] .person').getAttribute("aria-pressed")) === "true");
  await anna.keyboard.press("Escape");
  await anna.keyboard.press("Escape");
  await trayGone(anna);
  await tab(anna, "Activity");
  check("the activity says who changed it", await visible(anna, /You set new expenses to leave out Dora/));
  await tab(anna, "Expenses");
  // Back to everyone, for what follows.
  await people(anna);
  await anna.locator("[data-split-choice]").click();
  await tray(anna).locator('.people li[data-member="Dora"] .person').click();
  await tray(anna).getByRole("button", { name: "Save" }).click();
  await trayGone(anna);
  check("…and back to everyone", (await anna.locator("[data-split-choice]").innerText()).includes("Everyone"));
  await backButton(anna);

  // 7 and A. Settling up, with the figure: one person to pay, by name. Offline, like an expense.
  check("on a German phone too the hero has no button, and says in a line whom he pays", (await heroControls(ben)).length === 0 && (await ben.locator(".hero").getByText(/Quitt werden|zurückzahlen/i).count()) === 0 && (await withLine(ben)) === "an Anna" && (await primaries(ben)) === 1, await withLine(ben));
  await shot(ben, "round7-de-group");
  await ben.getByRole("tab", { name: "Stand" }).click();
  // Issue "tab-specific primary actions": under Stand the screen's one black button is settling up, in the dock where adding was.
  const entry = await ben.getByTestId("settle-up").evaluate((el) => {
    const r = el.getBoundingClientRect();
    const other = [...document.querySelectorAll(".panel .text-button")].map((b) => b.textContent);
    return { text: el.textContent, black: el.classList.contains("primary"), docked: Boolean(el.closest(".dock")), wide: r.width > innerWidth * 0.8, tall: r.height >= 48, other };
  });
  const dockedNow = (page: Page) => page.locator(".dock-slot:not([data-leaving]) .button").allInnerTexts();
  check("under Stand the black button at the bottom is 'Quitt werden', with the quiet line for any other payment in the list, and no two alike", entry.text === "Quitt werden" && entry.black && entry.docked && entry.wide && entry.tall && entry.other.join() === "Andere Zahlung" && (await seen(ben.locator(".dock-slot[data-leaving]").waitFor({ state: "detached", timeout: 2000 }))) && (await primaries(ben)) === 1, entry);
  await ben.getByRole("tab", { name: "Verlauf" }).click();
  check("…under Verlauf there's no black button at all", (await seen(ben.locator(".dock-slot").waitFor({ state: "detached", timeout: 2000 }))) && (await primaries(ben)) === 0, await dockedNow(ben));
  await ben.getByRole("tab", { name: "Ausgaben" }).click();
  check("…and under Ausgaben adding is back", (await dockedNow(ben)).join() === "Ausgabe hinzufügen", await dockedNow(ben));
  await ben.getByRole("tab", { name: "Stand" }).click();
  await shot(ben, "round8-de-balances");
  await ben.context().setOffline(true);
  await statusIs(ben, "offline");
  await ben.getByTestId("settle-up").click();
  check("the payment, as a moment of its own: the two of them, the words, the amount", (await seen(tray(ben).locator('.settle[data-from="Ben"][data-to="Anna"]').waitFor({ timeout: 5000 }))) && (await tray(ben).locator(".settle-pair .avatar").count()) === 2 && (await tray(ben).locator(".settle-line").innerText()) === "Du zahlst an Anna" && (await tray(ben).getByTestId("settle-amount").getAttribute("data-text")) === "22,50 €" && (await tray(ben).locator(".settle-count").innerText()) === "1 von 3");
  await onePrimary(ben, "settle tray", 1);
  await shot(ben, "round7-de-settle-step");
  await tray(ben).getByTestId("settle-amount").click();
  check("the amount can be changed, for a part of it", (await seen(ben.locator('.tray-layer:not([data-leaving]) .tray[aria-label="Wie viel?"]').waitFor({ timeout: 3000 }))) && (await figure(ben, "amount")) === "22.50", await figure(ben, "amount"));
  await keys(ben, "<<<<<<10");
  await onePrimary(ben, "settle amount", 1);
  await shot(ben, "round7-de-settle-amount");
  await tray(ben).getByRole("button", { name: /^10,00\s€ zurückgezahlt$/ }).click();
  check("his own is asked first; the next is someone else's, and he can leave it there", (await seen(tray(ben).locator('.settle:not([data-from="Ben"])').waitFor({ timeout: 5000 }))) && (await ben.waitForTimeout(400), await tray(ben).locator(".settle-count").innerText()) === "2 von 3");
  await tray(ben).getByRole("button", { name: "Schließen" }).click();
  check("offline, the payment is recorded and waits, like an expense", (await trayGone(ben)) && (await ben.getByRole("tab", { name: "Ausgaben" }).click(), await seen(ben.locator(".expenses li", { hasText: "Du hast Anna bezahlt" }).locator(".waiting").waitFor({ timeout: 5000 }))) && (await balanceIs(ben, "12,50")) && (await statusText(ben)) === "" && (await ben.locator(".expenses li", { hasText: "Du hast Anna bezahlt" }).locator(".waiting").getAttribute("aria-label")) === "Noch nicht gesendet", await statusText(ben));
  check("…and Anna doesn't have it yet", await balanceIs(anna, "€67.50"));
  await ben.context().setOffline(false);
  check("back online it reaches her", (await balanceIs(anna, "€57.50")) && (await seen(anna.locator(".expenses li", { hasText: "Ben paid you" }).waitFor({ timeout: 10_000 }))));

  // One by one, from the balances: paid, or not yet.
  await tab(anna, "Balances");
  check("the lines to settle are each a way in; the tab's black button at the bottom goes through them all; nothing black in the list", (await anna.locator(".transfers li .row-link").count()) === 3 && (await anna.getByRole("button", { name: "Settle up" }).count()) === 1 && (await anna.locator(".dock").getByRole("button", { name: "Settle up" }).count()) === 1 && (await anna.locator(".panel .button.primary, .panel .capsule").count()) === 0 && (await primaries(anna)) === 1);
  // The group's settings have the same way in, while there's something open.
  await people(anna);
  check("the group's settings have a 'Settle up' row while someone still owes someone", (await seen(anna.locator("[data-settle-row]", { hasText: "Settle up" }).waitFor({ timeout: 5000 }))) && (await primaries(anna)) === 0);
  await anna.locator("[data-settle-row]").click();
  check("…which opens the same one-by-one, over the settings, yours first", (await seen(tray(anna).locator('.settle[data-to="Anna"]').waitFor({ timeout: 5000 }))) && (await tray(anna).locator(".settle-count").innerText()) === "1 of 3" && (await anna.locator(".large-title", { hasText: "People" }).count()) === 1);
  await onePrimary(anna, "settle tray over the settings", 1);
  await shot(anna, "round8-settings-settle");
  await closeSheet(anna);
  await trayGone(anna);
  await backButton(anna);
  check("whether someone has joined isn't said here", (await anna.locator(".balances").getByText("not joined yet").count()) === 0);
  await shot(anna, "round7-balances");
  await anna.getByTestId("settle-up").click();
  await tray(anna).locator(".settle").waitFor();
  check("going through them: the first of three", (await tray(anna).locator(".settle-count").innerText()) === "1 of 3" && (await tray(anna).getByRole("button", { name: "Not yet" }).count()) === 1);
  const firstAsked = await tray(anna).locator(".settle").getAttribute("data-from");
  await shot(anna, "round7-settle-step");
  await tray(anna).getByRole("button", { name: "Not yet" }).click();
  await tray(anna).locator(`.settle:not([data-from="${firstAsked}"])`).waitFor();
  await anna.waitForTimeout(400);
  check("'Not yet' records nothing and asks the next", (await tray(anna).locator(".settle-count").innerText()) === "2 of 3");
  const secondAsked = await tray(anna).locator(".settle").getAttribute("data-from");
  await tray(anna).getByRole("button", { name: /^Paid €/ }).click();
  await tray(anna).locator(`.settle:not([data-from="${secondAsked}"])`).waitFor();
  await anna.waitForTimeout(400);
  check("'Paid' records it and asks the next", (await tray(anna).locator(".settle-count").innerText()) === "3 of 3");
  await tray(anna).getByRole("button", { name: /^Paid €/ }).click();
  check("after the last, the tray goes; what was left open is still open", (await trayGone(anna)) && (await seen(anna.locator(".transfers li").first().waitFor())) && (await anna.locator(".transfers li").count()) === 1 && (await anna.locator(`.transfers li[data-from="${firstAsked}"]`).count()) === 1);
  // The last debt in the group: the one moment.
  await anna.locator(".transfers li .row-link").click();
  await tray(anna).getByRole("button", { name: /^Paid €/ }).click();
  check("the last debt paid: the mugs, 'All settled', everyone, and one button", (await seen(tray(anna).getByTestId("settled").waitFor({ timeout: 5000 }))) && (await hasObject(tray(anna), "beer")) && (await tray(anna).locator(".settled-words").innerText()) === "All settled" && (await tray(anna).locator(".settled .avatar").count()) === 4 && (await tray(anna).getByRole("button", { name: "Done" }).count()) === 1);
  check("…with no confetti: nothing drawn but what's there", (await anna.locator("canvas, [class*=confetti], [class*=particle]").count()) === 0 && (await anna.locator(".hero[data-moment]").count()) === 0);
  await onePrimary(anna, "all settled", 1);
  await shot(anna, "round7-all-settled");
  await tray(anna).getByRole("button", { name: "Done" }).click();
  check("…and behind it the group says so, with nothing left to settle", (await trayGone(anna)) && (await balanceIs(anna, "All settled")) && (await anna.getByTestId("settle-up").count()) === 0 && (await anna.locator(".transfers").count()) === 0 && (await balanceIs(ben, "Alles quitt", 15_000)));
  await people(anna);
  check("…and the settings no longer offer it", (await anna.locator(".members").waitFor(), await anna.locator("[data-settle-row]").count()) === 0);
  await backButton(anna);
  await shot(ben, "round7-de-all-settled");

  // 3. A link for someone who has already joined: an editor can make it, and it says what it costs.
  await ben.getByRole("button", { name: "Freunde und Teilen" }).click();
  check("the People screen is called Freunde", await seen(ben.locator(".large-title", { hasText: /^Freunde$/ }).waitFor({ timeout: 5000 })));
  await shot(ben, "round7-de-people");
  await ben.locator('.members li[data-member="Cleo"]').click();
  await tray(ben).getByRole("button", { name: "Cleo den Link schicken" }).click();
  const cleoLink = await linkFromSheet(ben);
  check("an editor sends a placeholder their link (German wording)", (await tray(ben).getAttribute("aria-label")) === "Link für Cleo" && (await visible(ben, "Wer ihn öffnet, ist als Cleo dabei. Gilt einmal, 7 Tage lang.")));
  await shot(ben, "round7-de-link");
  await tray(ben).getByRole("button", { name: "Schließen" }).click();
  await trayGone(ben);
  const cleo = await device("cleo");
  await cleo.goto(cleoLink);
  await cleo.getByRole("button", { name: "Join as Cleo" }).click();
  await cleo.locator(".hero").waitFor({ timeout: 10_000 });
  await ben.locator('.members li[data-member="Cleo"][data-joined="yes"]').click();
  check("for someone who has joined, the button and its note say what a new link does", (await seen(tray(ben).getByRole("button", { name: "Neues Handy? Neuen Link schicken" }).waitFor({ timeout: 5000 }))) && (await tray(ben).getByRole("button", { name: "Neues Handy? Neuen Link schicken" }).evaluate((el) => el.getBoundingClientRect().height <= 60)) && (await visible(ben, "Das bisherige Handy wird abgemeldet.")));
  await shot(ben, "round7-de-new-phone");
  await tray(ben).getByRole("button", { name: "Neues Handy? Neuen Link schicken" }).click();
  const cleoAgain = await linkFromSheet(ben);
  check("…and so does the link's own note", await visible(ben, /ist ab dann Cleo, und das Handy, das Cleo jetzt nutzt, wird abgemeldet/));
  await tray(ben).getByRole("button", { name: "Schließen" }).click();
  await trayGone(ben);
  await ben.locator('.members li[data-member="Anna"]').click();
  check("nobody can do that for the owner", (await tray(ben).getByRole("button", { name: /Neues Handy/ }).count()) === 0);
  await tray(ben).getByRole("button", { name: "Schließen" }).click();
  await trayGone(ben);
  const cleoNew = await device("cleo-new");
  await cleoNew.goto(cleoAgain);
  await cleoNew.getByRole("button", { name: "Join as Cleo" }).click();
  check("opened on the new phone it's Cleo, and the old phone is told why it's out", (await seen(cleoNew.locator(".hero").waitFor({ timeout: 10_000 }))) && (await visible(cleo, "Someone opened your link on another device, so you’re signed out here.", 20_000)));
  await ben.locator("#root").getByRole("button", { name: "Zurück", exact: true }).click();

  // Who came in through whose link, and the new phone, are in the history: the server writes them down
  // when they happen (review 2026-11-27, 11). Ben, Dora and Cleo each took over the name added for them.
  const history = (page: Page) => page.locator(".activity .activity-line").allInnerTexts();
  await ben.getByRole("tab", { name: "Verlauf" }).click();
  check(
    "the history says who came in, with whose link, and who is on a new device (German)",
    (await visible(ben, "Cleo ist jetzt auf einem neuen Gerät, mit deinem Link")) && (await visible(ben, "Cleo ist jetzt selbst dabei, eingeladen von dir")) && (await visible(ben, "Dora ist jetzt selbst dabei, eingeladen von Anna")) && (await visible(ben, "Du bist jetzt selbst dabei, eingeladen von Anna")) && (await visible(ben, "Anna hat die Gruppe gegründet")),
    await history(ben),
  );
  await shot(ben, "round8-de-history");
  await ben.getByRole("tab", { name: "Ausgaben" }).click();
  await dora.getByRole("tab", { name: "Actividad" }).click();
  check(
    "…in Spanish",
    (await visible(dora, "Cleo ahora está en otro dispositivo, con el enlace de Ben")) && (await visible(dora, "Cleo ocupó su lugar, con el enlace de Ben")) && (await visible(dora, "Ocupaste tu lugar, con el enlace de Anna")) && (await visible(dora, "Ben ocupó su lugar, con el enlace de Anna")),
    await history(dora),
  );
  await dora.getByRole("tab", { name: "Gastos" }).click();
  await tab(anna, "Activity");
  check(
    "…and in English, once each",
    (await visible(anna, "Cleo is on a new device now, with Ben’s link")) && (await visible(anna, "Cleo claimed their spot, invited by Ben")) && (await visible(anna, "Ben claimed their spot, invited by you")) && (await history(anna)).filter((l) => /^Cleo (claimed|is on|joined)/.test(l)).length === 2,
    await history(anna),
  );
  await tab(anna, "Balances");

  // F. The day: a step of the tray, never the browser's own picker.
  await ben.locator(".dock").getByRole("button", { name: "Ausgabe hinzufügen" }).click();
  await tray(ben).getByRole("button", { name: /^Wann: Heute$/ }).click();
  await tray(ben).locator(".dates").waitFor();
  const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000);
  const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  // The calendar and nothing else: no row of quick picks above it, not even yesterday.
  check("the date step is the month alone, with no quick picks (German)", (await tray(ben).getAttribute("aria-label")) === "Wann?" && (await tray(ben).locator(".dates .chip").count()) === 0 && (await tray(ben).getByRole("button", { name: "Gestern" }).count()) === 0, await tray(ben).locator(".dates").innerText());
  // A short day on the chip: "23. Nov.", with the year only when it isn't this one.
  const shortDay = (d: Date) => d.toLocaleDateString("de-DE", { day: "numeric", month: "short", ...(d.getFullYear() !== new Date().getFullYear() ? { year: "2-digit" } : {}) });
  const month = await tray(ben).evaluate((el) => ({
    title: el.querySelector(".month-title")!.textContent,
    week: [...el.querySelectorAll(".month-days span")].map((s) => s.textContent).join(""),
    chosen: [...el.querySelectorAll('.day-cell[aria-pressed="true"]')].map((c) => c.getAttribute("data-day")).join(),
    today: [...el.querySelectorAll(".day-cell[data-today]")].map((c) => c.getAttribute("data-day")).join(),
    future: [...el.querySelectorAll<HTMLButtonElement>(".day-cell")].filter((c) => c.getAttribute("data-day")! > el.querySelector(".day-cell[data-today]")!.getAttribute("data-day")!).every((c) => c.disabled),
    round: getComputedStyle(el.querySelector(".day-cell")!).borderRadius,
    later: (el.querySelector(".month-turn[data-later]") as HTMLButtonElement).disabled,
    native: document.querySelectorAll('input[type="date"]').length,
  }));
  check("…then a month of our own: named in German, the week from Monday, today marked, nothing after today, no native picker", month.title === new Intl.DateTimeFormat("de-DE", { month: "long" }).format(new Date()) && month.week === "MDMDFSS" && month.chosen === iso(new Date()) && month.today === iso(new Date()) && month.future && month.round === "50%" && month.later && month.native === 0, month);
  await onePrimary(ben, "date step", 0);
  await shot(ben, "round7-de-date-step");
  await tray(ben).getByRole("button", { name: "Früherer Monat" }).click();
  const before = new Date(new Date().getFullYear(), new Date().getMonth() - 1, 1);
  check("the arrows change the month, and forward stops at this one", (await tray(ben).locator(".month-title").innerText()) === new Intl.DateTimeFormat("de-DE", { month: "long", ...(before.getFullYear() === new Date().getFullYear() ? {} : { year: "numeric" }) }).format(before) && !(await tray(ben).getByRole("button", { name: "Späterer Monat" }).isDisabled()));
  await tray(ben).getByRole("button", { name: "Späterer Monat" }).click();
  await tray(ben).locator('.day-cell[tabindex="0"]').focus();
  await ben.keyboard.press("ArrowLeft");
  await ben.waitForTimeout(150);
  check("with a keyboard the arrows walk the days", (await ben.evaluate(() => document.activeElement?.getAttribute("data-day"))) === iso(daysAgo(1)), await ben.evaluate(() => document.activeElement?.getAttribute("data-day")));
  await ben.keyboard.press("ArrowRight");
  await ben.waitForTimeout(150);
  await ben.keyboard.press("ArrowRight");
  await ben.waitForTimeout(150);
  check("…never past today", (await ben.evaluate(() => document.activeElement?.getAttribute("data-day"))) === iso(new Date()));
  await ben.keyboard.press("ArrowLeft");
  await ben.waitForTimeout(150);
  await ben.keyboard.press("ArrowLeft");
  await ben.waitForTimeout(150);
  await ben.keyboard.press("Enter");
  check("Enter picks the day and goes back to the expense, which says it", (await seen(tray(ben).locator(".chips").waitFor({ timeout: 3000 }))) && (await tray(ben).locator(".chips .chip").last().innerText()) === shortDay(daysAgo(2)), await tray(ben).locator(".chips .chip").last().innerText());
  await tray(ben).locator(".chips .chip").last().click();
  await tray(ben).locator(".dates").waitFor();
  await ben.keyboard.press("Escape");
  check("Esc goes back a step, not out of the tray", (await seen(tray(ben).locator(".chips").waitFor({ timeout: 3000 }))) && (await ben.locator(".tray-layer").count()) === 1);
  await tray(ben).locator(".chips .chip").last().click();
  // Yesterday is a day in the month like any other (on the 1st, it's in the month before).
  if (!(await tray(ben).locator(`.day-cell[data-day="${iso(daysAgo(1))}"]`).count())) await tray(ben).getByRole("button", { name: "Früherer Monat" }).click();
  await tray(ben).locator(`.day-cell[data-day="${iso(daysAgo(1))}"]`).click();
  check("yesterday is one tap in the month, and the chip says it short", (await seen(tray(ben).locator(".chips").waitFor({ timeout: 3000 }))) && (await tray(ben).locator(".chips .chip").last().innerText()) === shortDay(daysAgo(1)), await tray(ben).locator(".chips .chip").last().innerText());
  await keys(ben, "8");
  await tray(ben).getByLabel("Wofür?").fill("Eis");
  await tray(ben).getByLabel("Wofür?").blur();
  check("the generous picture: 'Eis' is ice cream", await hasObject(tray(ben), "ice-cream"));
  await tray(ben).getByRole("button", { name: /hinzufügen$/ }).click();
  check("the expense lands under the day that was picked", await seen(ben.locator(".day", { hasText: "Gestern" }).locator(".expenses li", { hasText: "Eis" }).waitFor({ timeout: 5000 })));
  // A payment outside the suggestions keeps its quiet place, with the same day step.
  await ben.getByRole("tab", { name: "Stand" }).click();
  check("recording any other payment is a quiet line at the bottom", (await ben.getByRole("button", { name: "Andere Zahlung", exact: true }).evaluate((el) => el.classList.contains("text-button") && !el.classList.contains("primary"))));
  await ben.getByRole("button", { name: "Andere Zahlung", exact: true }).click();
  await tray(ben).getByRole("button", { name: /^Wann: Heute$/ }).click();
  check("…and its day is the same step", (await seen(tray(ben).locator(".dates .month-grid").waitFor({ timeout: 3000 }))) && (await ben.locator('input[type="date"]').count()) === 0);
  await ben.keyboard.press("Escape");
  await tray(ben).locator(".chips").waitFor();
  await ben.keyboard.press("Escape");
  await trayGone(ben);
  await ben.getByRole("tab", { name: "Ausgaben" }).click();

  // The day step fits an iPhone SE without scrolling, and so do the three tab names.
  for (const [width, height, label] of [[320, 568, "iPhone SE (1st)"], [375, 553, "iPhone SE in Safari"]] as const) {
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: "de-DE", storageState: await ben.context().storageState({ indexedDB: true }) });
    contexts.push(context);
    await context.addInitScript("window.__name = (f) => f");
    const small = await context.newPage();
    await small.goto(ben.url());
    await small.locator(".dock").getByRole("button", { name: "Ausgabe hinzufügen" }).click();
    await tray(small).getByRole("button", { name: /^Wann: Heute$/ }).click();
    await tray(small).locator(".dates").waitFor();
    await small.waitForTimeout(500);
    const fit = await small.evaluate(() => {
      const layer = document.querySelector(".tray-layer:not([data-leaving])")!;
      const size = layer.querySelector(".tray-size")!;
      const card = layer.querySelector(".tray")!.getBoundingClientRect();
      const cells = [...layer.querySelectorAll(".day-cell")].map((c) => c.getBoundingClientRect());
      return { scrolls: size.scrollHeight > size.clientHeight + 1, top: card.top, bottom: card.bottom, height: innerHeight, cell: Math.min(...cells.map((c) => c.height)), inside: cells.every((c) => c.bottom <= card.bottom && c.right <= innerWidth) };
    });
    check(`${label}, ${width} × ${height}: the day step fits its tray, nothing to scroll, days still big enough to hit`, !fit.scrolls && fit.top >= 0 && fit.bottom <= fit.height && fit.inside && fit.cell >= 32, fit);
    if (width === 375) await shot(small, "round7-de-date-step-se");
    await small.keyboard.press("Escape");
    await small.keyboard.press("Escape");
    for (const lang of ["de", "es", "en"] as const) {
      await small.evaluate((l) => localStorage.setItem("split.language", l), lang);
      await small.reload();
      await small.locator(".segments .segment").first().waitFor();
      const tabs = await small.locator(".segments .segment").evaluateAll((els) => els.map((el) => ({ text: el.textContent, clipped: el.scrollWidth > el.clientWidth + 0.5, oneLine: el.getBoundingClientRect().height <= 44 })));
      check(`${label}: the three tabs fit in ${lang} (${tabs.map((x) => x.text).join(", ")})`, tabs.length === 3 && tabs.every((x) => !x.clipped && x.oneLine), tabs);
      // Paying back, in each language's words and at its longest: the quiet line under the balances, the tray's title beside its close button, and the button with a four-figure amount in it.
      await small.getByRole("tab", { name: { de: "Stand", es: "Cuentas", en: "Balances" }[lang], exact: true }).click();
      const line = small.getByRole("button", { name: { de: "Andere Zahlung", es: "Otro pago", en: "Another payment" }[lang], exact: true });
      const lineFits = await line.evaluate((el) => el.scrollWidth <= el.clientWidth + 0.5 && el.getBoundingClientRect().height <= 44.5);
      await line.click();
      await tray(small).locator(".keypad").waitFor();
      await keys(small, "1234.56");
      await small.waitForTimeout(700);
      const words = await small.evaluate(() => {
        const layer = document.querySelector(".tray-layer:not([data-leaving])")!;
        const title = layer.querySelector<HTMLElement>(".tray-head h2")!;
        const button = layer.querySelector<HTMLElement>(".button.primary.big")!;
        return { title: title.querySelector(".sr-only")?.textContent ?? title.textContent, titleFits: title.scrollWidth <= title.clientWidth + 0.5, button: button.querySelector(".sr-only")?.textContent ?? button.textContent, buttonFits: button.scrollWidth <= button.clientWidth + 0.5 && button.getBoundingClientRect().height <= 58.5 };
      });
      check(`${label}: paying back fits in ${lang} ("${words.title}", "${words.button}")`, lineFits && words.titleFits && words.buttonFits && /1.?234/.test(words.button ?? ""), { lineFits, ...words });
      await small.keyboard.press("Escape");
      await trayGone(small);
    }
    await context.close();
  }

  // 10. Behind a tray everything is dimmed: the backdrop is laid against the screen, well past the layer's edges.
  await ben.locator(".dock").getByRole("button", { name: "Ausgabe hinzufügen" }).click();
  await ben.waitForTimeout(500);
  const scrim = await ben.evaluate(() => {
    const el = document.querySelector(".tray-scrim")!;
    const r = el.getBoundingClientRect();
    const layer = document.querySelector(".tray-layer")!.getBoundingClientRect();
    return { position: getComputedStyle(el).position, above: r.top <= layer.top - 100, below: r.bottom >= layer.bottom + 100, wide: r.left <= 0 && r.right >= innerWidth, colour: getComputedStyle(el).backgroundColor };
  });
  check("the tray's backdrop reaches past the visible area on every side, so no strip of the page shows undimmed", scrim.position === "fixed" && scrim.above && scrim.below && scrim.wide && scrim.colour === "rgba(0, 0, 0, 0)", scrim);
  await ben.keyboard.press("Escape");
  await trayGone(ben);

  // G. One name in every group.
  await backButton(anna);
  await anna.getByRole("button", { name: "New group" }).click();
  await anna.getByLabel("What's it for?").fill("Flat share");
  await anna.getByRole("button", { name: "Create group" }).click();
  await anna.locator(".large-title", { hasText: "Flat share" }).waitFor();
  // (A group she only watches, to be left alone.)
  const zed = await device("zed");
  await zed.goto(BASE);
  await zed.getByRole("button", { name: "New group" }).click();
  await zed.getByLabel("What's it for?").fill("Watched");
  await zed.getByLabel("Your name").fill("Zed");
  await zed.getByRole("button", { name: "Create group" }).click();
  await startExpense(zed, "Tapas", "12");
  await save(zed);
  await people(zed);
  await inviteWith(zed, "View only");
  const watchLink = await linkFromSheet(zed);
  await closeSheet(zed);
  await anna.goto(watchLink);
  await anna.getByRole("button", { name: "Open (view only)" }).click();
  await anna.locator(".large-title", { hasText: "Watched" }).waitFor({ timeout: 10_000 });
  await backButton(anna);
  // Renamed in one group…
  await anna.locator(".groups li", { hasText: "Flat share" }).click();
  await people(anna);
  await anna.locator(".members li", { hasText: "(you)" }).click();
  await tray(anna).getByLabel("Name", { exact: true }).fill("Annie");
  await tray(anna).getByRole("button", { name: "Rename" }).click();
  check("renamed in one group…", await seen(anna.locator('.members li[data-member="Annie"]').waitFor({ timeout: 5000 })));
  check("…she's renamed for the others in another, after sync", await seen(ben.locator(".expenses li", { hasText: /Annie hat 90,00\s€ bezahlt/ }).waitFor({ timeout: 15_000 })));
  await backButton(anna);
  await backButton(anna);
  await anna.locator(".groups li", { hasText: "Malta" }).click();
  await people(anna);
  check("…and on her own phone in that group too", await seen(anna.locator('.members li[data-member="Annie"]', { hasText: "(you)" }).waitFor({ timeout: 5000 })));
  await backButton(anna);
  await backButton(anna);
  // …and from Settings, offline.
  await anna.context().setOffline(true);
  await anna.getByRole("button", { name: "Settings" }).click();
  await tray(anna).getByLabel("Your name").fill("Ann");
  await tray(anna).getByLabel("Your name").press("Enter");
  await closeSheet(anna);
  await anna.locator(".groups li", { hasText: "Flat share" }).click();
  await people(anna);
  check("renamed in Settings with no connection, the groups on this phone have the new name at once", await seen(anna.locator('.members li[data-member="Ann"]', { hasText: "(you)" }).waitFor({ timeout: 5000 })));
  check("…the others don't yet", (await ben.locator(".expenses li", { hasText: /Annie hat/ }).count()) === 1);
  await backButton(anna);
  await backButton(anna);
  await anna.context().setOffline(false);
  check("…and do once she's back online", await seen(ben.locator(".expenses li", { hasText: /Ann hat 90,00\s€ bezahlt/ }).waitFor({ timeout: 20_000 })));
  await anna.locator(".groups li", { hasText: "Watched" }).click();
  await anna.locator(".large-title", { hasText: "Watched" }).waitFor();
  check("a group she only watches is left alone: nothing sent, nothing refused, Zed's list as it was", (await anna.locator(".notice").count()) === 0 && (await anna.locator('.status[data-pending="0"]').count()) === 1 && (await zed.locator(".members li[data-member]").count()) === 1 && (await zed.locator('.members li[data-member="Zed"]').count()) === 1);
  await backButton(anna);
  await anna.locator(".groups li", { hasText: "Malta" }).click();
  await anna.locator(".hero").waitFor();
  // At launch: this device's name is what counts, and a group that has another (from before, or from an app
  // that set only the default) is brought in line. Nothing is asked and nothing is said.
  await anna.evaluate(() => localStorage.setItem("spaces.name", "Anka"));
  await anna.reload();
  check("at launch a group that still has an older name gets the current one, quietly", (await seen(ben.locator(".expenses li", { hasText: /Anka hat 90,00\s€ bezahlt/ }).waitFor({ timeout: 20_000 }))) && (await anna.locator(".toast, .notice").count()) === 0);
  await onePrimary(anna, "group, settled", 1);
  await backButton(anna);
  await anna.locator(".groups").waitFor();
  await onePrimary(anna, "home with groups", 0);
  check("with groups, Home has no black button: a new group is a quiet one under the list", (await anna.locator(".dock").count()) === 0 && (await anna.getByRole("button", { name: "New group" }).evaluate((el) => !el.classList.contains("primary") && el.getBoundingClientRect().bottom <= innerHeight)));
  await shot(anna, "round7-home");

  check("never more than one black button on a screen or in a tray (phone)", seenPrimaries.length === 0, seenPrimaries);
  await zed.getByRole("button", { name: "Delete group" }).click().catch(() => {});
  await zed.getByRole("button", { name: /^Yes, delete/ }).click().catch(() => {});
}

// 18g. Controls are never text: on a phone, every button, tab, chip, row and key; the fields stay selectable ------------
{
  const page = await device("words");
  await page.goto(BASE);
  await page.getByRole("button", { name: "New group" }).click();
  await page.getByLabel("What's it for?").fill("Words");
  await page.getByLabel("Your name").fill("Wanda");
  let wrong = await selectableControls(page);
  check("on a phone no control's words can be selected, and the fields can: a tray with a form", wrong.length === 0, wrong);
  await page.getByRole("button", { name: "Create group" }).click();
  await startExpense(page, "Lunch", "12");
  wrong = await selectableControls(page);
  check("…the expense tray: the pad's keys, the chips, the picture and the button", wrong.length === 0, wrong);
  await save(page);
  await page.locator(".tray-layer").waitFor({ state: "detached" });
  wrong = await selectableControls(page);
  check("…a group: its rows, its tabs, the bar and the button at the bottom", (await expenseRow(page, "Lunch").count()) === 1 && wrong.length === 0, wrong);
  check("…and a double tap doesn't zoom the page (pinching still does)", await page.evaluate(() => getComputedStyle(document.documentElement).touchAction === "manipulation"));
  await page.context().close();
}

// 18h. Headings and chips keep to one line, in the longest of the app's languages, on the narrowest phones ------------
{
  // [language, the words it uses]: German is the longest of the three, and Spanish has the longest settled words.
  const words = {
    "es-ES": { what: "¿Para qué es?", create: "Crear grupo", add: "Añadir gasto", someone: "Añadir a alguien por su nombre…", addIt: "Añadir", later: "Luego", tabs: ["Cuentas", "Actividad"], settings: "Ajustes", settled: ["Estás en paz", "Todo saldado"] },
    "de-DE": { what: "Wofür ist die Gruppe?", create: "Gruppe anlegen", add: "Ausgabe hinzufügen", someone: "Jemanden mit Namen hinzufügen …", addIt: "Hinzufügen", later: "Später", tabs: ["Stand", "Verlauf"], settings: "Einstellungen", settled: ["Du bist quitt", "Alles quitt"] },
  } as const;
  for (const [locale, w] of Object.entries(words)) {
    for (const [width, height] of [[375, 667], [360, 640]] as const) {
      const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale });
      const page = await context.newPage();
      await page.addInitScript(NAMED);
      const where = `${locale}, ${width} px`;
      const found: string[] = [];
      // (Back a step by the tray's round button: it says "Back" in the language of the phone.)
      const stepBack = async () => (await tray(page).locator(".tray-icon").click(), await page.waitForTimeout(350));
      const look = async (screen: string) => {
        await page.waitForTimeout(450);
        for (const text of await wrappedLines(page)) found.push(`${screen}: ${text}`);
      };
      await page.goto(BASE);
      await page.evaluate(() => document.fonts.ready);
      await look("the list");
      await page.locator(".empty .button").first().click();
      await look("a new group");
      await page.getByLabel(w.what).fill("Malta");
      await tray(page).locator("input").nth(1).fill("Maximiliano");
      await page.getByRole("button", { name: w.create }).click();
      await page.locator(".dock").getByRole("button", { name: w.add }).click();
      await keys(page, "12");
      await tray(page).locator("input.what").fill("Paella");
      await tray(page).locator("input.what").blur();
      await page.waitForTimeout(300);
      await tray(page).locator(".button.primary").click();
      await page.locator(".tray-layer").waitFor({ state: "detached" });
      const alone = await page.getByTestId("my-balance").getAttribute("data-text");
      await look(`a group of one ("${alone}")`);
      // Someone else, and an expense only for me: everyone is settled.
      await page.locator(".nav-actions .icon-button").click();
      await page.getByPlaceholder(w.someone).fill("Ana");
      await page.getByRole("button", { name: w.addIt, exact: true }).click();
      await tray(page).getByRole("button", { name: w.later }).click();
      await page.locator(".tray-layer").waitFor({ state: "detached" });
      await look("people");
      await page.locator(".nav-back").click();
      await page.locator(".dock").getByRole("button", { name: w.add }).click();
      await keys(page, "1234.5");
      await tray(page).locator("input.what").fill("Supermercado");
      await tray(page).locator("input.what").blur();
      await look("the expense tray, with its chips");
      await tray(page).locator(".chips .chip").nth(1).click();
      await tray(page).locator('.people li[data-member="Ana"] .person').click();
      await look("who's in");
      await stepBack();
      await tray(page).locator(".chips .chip").nth(2).click();
      await look("the day");
      await stepBack();
      await tray(page).locator(".button.primary").click();
      await page.locator(".tray-layer").waitFor({ state: "detached" });
      const settled = await page.getByTestId("my-balance").getAttribute("data-text");
      await look(`a settled group ("${settled}")`);
      for (const name of w.tabs) {
        await page.getByRole("tab", { name }).click();
        await look(name);
      }
      await page.locator(".nav-back").click();
      await page.getByRole("button", { name: w.settings }).click();
      await look("settings");
      check(`${where}: no heading, chip, tab or button takes a second line, the settled words included ("${alone}", "${settled}")`, found.length === 0 && alone === w.settled[0] && settled === w.settled[1], { found, alone, settled });
      await context.close();
    }
  }
}

// 18i. Unused groups: said where a group is made, while it's unused, more plainly in its last days, and once gone ----
// The server deletes a shared group nobody joined or added anything to after 30 days (protocol, "Unused
// spaces"). The last days are seen with the page's clock moved on; the deletion with the server's answers
// for it (a socket closed 4004, and `GET /ws` saying `deleted`, `why: unused`), since the alarm takes a month.
{
  const dana = await device("dana");
  await dana.goto(BASE + "/");
  await dana.getByRole("button", { name: "New group" }).click();
  check("where a group is made: one short line that an unused group is removed after 30 days", await visible(dana, "Once shared, a group that nobody joins or uses is removed after 30 days."));
  await dana.getByLabel("What's it for?").fill("Ski weekend");
  await dana.getByLabel("Your name").fill("Dana");
  await shot(dana, "unused-create");
  await dana.getByRole("button", { name: "Create group" }).click();
  await statusIs(dana, "local");
  check("a group only on this device says nothing about being removed", (await dana.locator("[data-unused]").count()) === 0);
  const groupId = new URL(dana.url()).pathname.split("/")[2]!;

  // Over the limit on new groups from this network: said calmly, in minutes, and the group stays here.
  await dana.route(new RegExp(`/api/spaces/${groupId}$`), (r) => (r.request().method() === "PUT" ? r.fulfill({ status: 429, headers: { "Retry-After": "1370" }, json: { error: "too many new spaces", retryAfter: 1370 } }) : r.fallback()));
  await people(dana);
  await inviteWith(dana, "One person");
  const wait = tray(dana).getByText("You can share another new group in 23 minutes. Until then, this one stays on this device.");
  check("over the limit: how long to wait, as a quiet note, not in red", (await seen(wait.waitFor({ timeout: 8000 }))) && (await wait.evaluate((el) => el.className)) === "footnote", await wait.evaluate((el) => el.className).catch(() => "none"));
  await shot(dana, "unused-limit");
  await dana.unroute(new RegExp(`/api/spaces/${groupId}$`));
  await closeSheet(dana);

  await inviteWith(dana, "One person");
  await linkFromSheet(dana);
  await closeSheet(dana);
  await backButton(dana);
  await statusIs(dana, "live");
  const quiet = dana.locator('[data-unused="quiet"]');
  check("shared and unused: a quiet line with the day it will be removed, and how to keep it", (await seen(quiet.waitFor({ timeout: 8000 }))) && /will be removed on (\w+ \d{1,2}|\d{1,2} \w+)\. Share it or add an expense to keep it\./.test(await quiet.innerText()), await quiet.innerText().catch(() => ""));
  await shot(dana, "unused-quiet");

  // Its last days: the page's clock two days before.
  const expiresAt = await dana.evaluate(
    (id) =>
      new Promise<number>((resolve) => {
        const open = indexedDB.open("spaces-kit");
        open.onsuccess = () => {
          const get = open.result.transaction("spaces").objectStore("spaces").get(id);
          get.onsuccess = () => resolve(get.result?.expiresAt ?? 0);
        };
      }),
    groupId,
  );
  check("the date is the server's, 30 days from sharing", Math.abs(expiresAt - (Date.now() + 30 * 24 * 3600 * 1000)) < 10 * 60 * 1000, expiresAt);
  await dana.clock.setFixedTime(expiresAt - 2 * 24 * 3600 * 1000 - 3600 * 1000);
  await dana.reload();
  const soon = dana.locator('[data-unused="soon"]');
  check("in its last days it's a notice: in 2 days, and how to keep it", (await seen(soon.waitFor({ timeout: 8000 }))) && /will be removed in 2 days, because nobody has joined or added anything/.test(await soon.innerText()), await soon.innerText().catch(() => ""));
  check("…with the way to share it right there", (await soon.getByRole("button", { name: "Share it" }).count()) === 1);
  await shot(dana, "unused-soon");
  await dana.clock.setFixedTime(Date.now());

  // Deleted by the server for being unused: the device says so, and lets the person let it go.
  await dana.routeWebSocket(new RegExp(`/api/spaces/${groupId}/ws`), (ws) => ws.close({ code: 4004, reason: "unused" }));
  await dana.route(new RegExp(`/api/spaces/${groupId}/ws$`), (r) => r.fulfill({ status: 404, json: { error: "this space was deleted because nobody used it", code: "deleted", why: "unused" } }));
  await dana.reload();
  check("removed for being unused: said plainly in the group, not \"No access\"", (await visible(dana, "This group was removed because nobody joined it or added anything in 30 days.", 15_000)) && (await statusText(dana)) === "");
  await shot(dana, "unused-deleted");
  await backButton(dana);
  check("the list says so too", await visible(dana, "Removed, nobody used it"));
  await dana.getByText("Ski weekend").click();
  await dana.getByRole("button", { name: "Remove it from this device" }).click();
  check("and it can be let go: gone from this device", (await gone(dana, "Ski weekend")) && (await dana.getByText("Removed, nobody used it").count()) === 0);
  await dana.context().close();
}

// 19. Clean up: the group is deleted for everyone --------------------------------------------------------------
await alice.getByText("Lisbon 2026").click();
await people(alice);
await alice.getByRole("button", { name: "Delete group for everyone" }).click();
await alice.getByRole("button", { name: "Yes, delete for everyone" }).click();
check("alice deletes the group and is back at her list", (await visible(alice, "Flat")) && (await alice.getByText("Lisbon 2026").count()) === 0);
check("bob is told it was deleted, and keeps his copy until he removes it", await visible(bob, /This group was deleted by its owner/, 15_000));

// 20. Adding the app to the Home Screen is shown, not told (packages/install-guide) ------------------------------
{
  const agents = {
    iphone: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.0 Mobile/15E148 Safari/604.1",
    android: "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Mobile Safari/537.36",
    firefox: "Mozilla/5.0 (Android 16; Mobile; rv:140.0) Gecko/140.0 Firefox/140.0",
  };
  const install = async (userAgent: string, locale: string, reducedMotion: "reduce" | "no-preference") => {
    const context = await browser.newContext({ userAgent, locale, reducedMotion, viewport: { width: 402, height: 760 }, hasTouch: true });
    const page = await context.newPage();
    await page.goto(BASE);
    await page.getByRole("button", { name: /^(Settings|Einstellungen)$/ }).click();
    await page.getByRole("button", { name: /Home Screen|Home-Bildschirm/ }).first().click();
    await page.waitForSelector("install-guide[data-state]");
    await page.waitForTimeout(700);
    const seen = await page.evaluate(() => {
      const guide = document.querySelector("install-guide")!;
      const root = guide.shadowRoot!;
      const stage = root.querySelector<HTMLElement>(".stage");
      const tray = guide.closest<HTMLElement>(".tray")!.getBoundingClientRect();
      const box = guide.getBoundingClientRect();
      return {
        state: guide.getAttribute("data-state"),
        said: stage?.getAttribute("aria-label") ?? "",
        running: root.getAnimations().filter((a) => a.playState === "running").length,
        frames: root.querySelectorAll(".frame").length,
        inside: box.left >= tray.left && box.right <= tray.right && box.bottom <= innerHeight,
        why: getComputedStyle(document.querySelector(".install-why")!).display !== "none",
        fallback: getComputedStyle(guide.querySelector(".stack")!).display !== "none" && !!(guide.querySelector(".stack") as HTMLElement).offsetParent,
      };
    });
    await context.close();
    return seen;
  };
  const iphone = await install(agents.iphone, "en-US", "no-preference");
  check("install, Safari on an iPhone: the steps play as a loop, inside the tray, with one line under it saying why", iphone.state === "guide" && iphone.running > 10 && iphone.inside && iphone.why && !iphone.fallback, iphone);
  check("install, Safari on an iPhone: and a screen reader is told them in words", /Share, then View More, then Add to Home Screen, then Add/.test(iphone.said), iphone.said);
  const german = await install(agents.android, "de-DE", "no-preference");
  check("install, Chrome on Android, in German: Chrome's own steps, in Chrome's own German", german.state === "guide" && /Zum Startbildschirm hinzufügen, dann Installieren/.test(german.said), german);
  const calm = await install(agents.iphone, "en-US", "reduce");
  check("install, less motion: six numbered still frames, and nothing moves", calm.state === "guide" && calm.frames === 6 && calm.running === 0 && calm.inside, calm);
  const other = await install(agents.firefox, "en-US", "no-preference");
  check("install, a browser there is no picture for: the line of text, and nothing else", other.state === "fallback" && other.fallback && !other.why, other);
}

// 20b. On iOS the app added to the Home Screen gets Safari's groups, and takes links in (kit handoff) ------------------
{
  /** An iPhone: a Safari tab, or the app on the Home Screen, each with storage of its own (as iOS has them). */
  const iphone = async (name: string, installed: boolean) => {
    const context = await browser.newContext({ viewport: { width: 402, height: 874 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, permissions: ["clipboard-read", "clipboard-write"] });
    contexts.push(context);
    const page = await context.newPage();
    await page.addInitScript(NAMED);
    await page.addInitScript((value) => Object.defineProperty(Navigator.prototype, "standalone", { get: () => value, configurable: true }), installed);
    if (installed) await (await context.newCDPSession(page)).send("Emulation.setEmulatedMedia", { features: [{ name: "display-mode", value: "standalone" }] });
    page.on("pageerror", (e) => console.log(`  [${name} page error] ${e.message}`));
    return page;
  };
  /** What "Add to Home Screen" would take: the manifest the page links, and the secret this tab keeps. */
  const manifestOf = (page: Page) =>
    page.evaluate(async () => {
      const href = document.querySelector<HTMLLinkElement>('link[rel="manifest"]')!.href;
      const manifest = (await (await fetch(href)).json()) as { start_url: string; id: string };
      return { href, startUrl: manifest.start_url, id: manifest.id, secret: localStorage.getItem("spaces.handoff") };
    });

  const safari = await iphone("dana-safari", false);
  await safari.goto(BASE);
  await safari.getByRole("button", { name: "New group" }).click();
  await safari.getByLabel("What's it for?").fill("Gozo");
  await safari.getByLabel("Your name").fill("Dana");
  await safari.getByRole("button", { name: "Create group" }).click();
  await safari.locator(".dock .button").waitFor();
  await people(safari);
  await inviteWith(safari, "One person");
  await linkFromSheet(safari);
  await closeSheet(safari);
  const before = await manifestOf(safari);
  check("Safari on an iPhone: Add to Home Screen takes a manifest whose start_url carries this tab's secret, after the #", before.href.startsWith("blob:") && !!before.secret && before.startUrl === `${BASE}/#handoff=${before.secret}` && before.id === `${BASE}/`, before);
  const posted = await seen(safari.waitForFunction(() => localStorage.getItem("split.handoff.posted"), undefined, { timeout: 10_000 }));
  check("Safari on an iPhone: once a group is shared, the tab leaves its groups with the server for the app", posted);

  // Added to the Home Screen: the app opens at that start_url, with storage of its own.
  const app = await iphone("dana-app", true);
  await app.goto(before.startUrl);
  check("the app added from Safari opens with Safari's group, and says where it came from", (await visible(app, "Gozo", 15_000)) && (await visible(app, "Your group from Safari is here.")));
  check("…the secret is gone from its address", !(await app.evaluate(() => location.href)).includes("handoff"));
  await app.getByText("Gozo").click();
  await people(app);
  check("…and it's Dana there, the same person (another device of hers, not a new member)", (await app.locator(".members li", { hasText: "(you)" }).innerText()).includes("Dana") && (await app.locator(".members li", { hasText: "Dana" }).count()) === 1);
  await app.goto(before.startUrl);
  check("opened from its icon again, it adds nothing twice and asks for nothing", (await visible(app, "Gozo")) && (await app.locator(".groups li").count()) === 1);

  // Safari learns the app took them: the next secret is a new one, and a link opened in Safari is offered to the app first.
  await safari.evaluate(() => localStorage.removeItem("split.handoff.posted"));
  await safari.goto(BASE);
  const learned = await seen(safari.waitForFunction(() => localStorage.getItem("split.handoff.appHere"), undefined, { timeout: 10_000 }));
  await safari.goto(BASE);
  const after = await manifestOf(safari);
  check("Safari learns the app on the Home Screen has its groups, and its next manifest carries a new secret", learned && !!after.secret && after.secret !== before.secret && after.startUrl.endsWith(after.secret!), { learned, after });
  await safari.getByRole("button", { name: "Settings" }).click();
  await safari.getByRole("button", { name: "Use on another device" }).click();
  await safari.getByRole("button", { name: "Make a link" }).click();
  const transferLink = await linkFromSheet(safari);
  await safari.goto(transferLink);
  check("a transfer link opened in Safari, with the app on the Home Screen: copying it for the app comes first, adding it here is the quiet choice", (await seen(safari.locator("button.primary", { hasText: "Copy for the app" }).waitFor({ timeout: 8000 }))) && (await visible(safari, "Add here in Safari")));
  await safari.getByRole("button", { name: "Copy for the app" }).click();
  check("…and copies the link itself, unused", (await safari.evaluate(() => navigator.clipboard.readText())) === transferLink && (await visible(safari, /Copied\. Open Open Cost Split on your Home Screen/)));

  // Added from the Safari menu with no groups to bring, or too late: the empty app shows the way, and a pasted link does it.
  const empty = await iphone("dana-app-2", true);
  await empty.goto(BASE);
  await empty.getByRole("button", { name: "Bring your groups from Safari" }).click();
  check("an empty app on the Home Screen: 'Bring your groups from Safari' opens the two steps", (await seen(tray(empty).getByRole("button", { name: "Open Safari" }).waitFor())) && (await seen(tray(empty).getByRole("button", { name: "Paste it here" }).waitFor())));
  await empty.evaluate((text) => navigator.clipboard.writeText(text), "nothing yet");
  await tray(empty).getByRole("button", { name: "Paste it here" }).click();
  check("…pasting before copying says what to do first", await visible(empty, /There's no link to paste yet/));
  await empty.evaluate((text) => navigator.clipboard.writeText(text), transferLink);
  await tray(empty).getByRole("button", { name: "Paste it here" }).click();
  check("…and with the link from Safari, the group is there", (await visible(empty, "Gozo", 15_000)) && (await visible(empty, "Added 1 group.")));
  await empty.getByRole("button", { name: "Settings" }).click();
  check("…the same two steps are in Settings", await visible(empty, "Bring your groups from Safari"));
  // The owner's case: an old link brought into an app that has nothing yet. It can't work, so it says where a new one comes from.
  const late = await iphone("dana-app-3", true);
  await late.goto(BASE);
  await late.getByRole("button", { name: "I have an invite link" }).click();
  await tray(late).getByLabel("Invite link").fill(transferLink);
  await tray(late).getByRole("button", { name: "Open" }).click();
  check("an empty app on the Home Screen given a link that was used already: it says so, and to copy a new one in Safari", (await visible(late, /already used, or is over an hour old\. Copy a new one in Safari\./)) && (await late.getByRole("button", { name: "Bring your groups from Safari" }).count()) === 1);

  // Elsewhere nothing changes: Chrome (Android, a computer) shares its storage with the installed app.
  const chrome = await device("dana-chrome");
  await chrome.goto(BASE);
  const plain = await chrome.evaluate(() => document.querySelector<HTMLLinkElement>('link[rel="manifest"]')!.getAttribute("href"));
  check("in Chrome the manifest is the plain one, with no secret", plain === "/manifest.webmanifest", plain);
  const android = await device("dana-android");
  await (await android.context().newCDPSession(android)).send("Emulation.setEmulatedMedia", { features: [{ name: "display-mode", value: "standalone" }] });
  await android.goto(BASE);
  check("installed on Android, the empty app doesn't offer Safari", (await visible(android, "Split the bill")) && (await android.getByRole("button", { name: "Bring your groups from Safari" }).count()) === 0);
}

await browser.close();
console.log(`\n${failures ? `❌ ${failures} of ${checks} failed` : `✅ all ${checks} passed`}`);
process.exit(failures ? 1 : 0);
