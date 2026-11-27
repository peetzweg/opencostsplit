// Drives the real UI in headless Chrome at phone size (390 px), one browser context per device:
// a group made offline-first on one phone, shared, joined by link, expenses with each kind of split,
// balances that agree everywhere, an offline edit that syncs later, a refused change that's shown,
// settling up, a view-only link, another device, export. Against a built app it also checks the PWA:
// manifest, service worker, and loading with no network.
//   BASE=http://localhost:5175 pnpm ui            SHOTS=1 also saves screenshots to docs/screens/
import { mkdirSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { chromium, firefox, webkit, type Browser, type BrowserContext, type Page } from "playwright-core";

const BASE = (process.env.BASE ?? "http://localhost:5175").replace(/\/$/, "");
const SHOTS = process.env.SHOTS ? join(import.meta.dirname, "../docs/screens") : undefined;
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
const shot = async (page: Page, name: string) => {
  if (!SHOTS) return;
  // Let a sheet finish sliding in, and a toast leave.
  await page.waitForTimeout(700);
  await page.screenshot({ path: join(SHOTS, `${name}.png`) });
};

const browser = await chromium.launch({ channel: "chrome", headless: true });
const contexts: BrowserContext[] = [];
/** A phone: 390 px wide, touch, its own storage. */
async function device(name: string, colorScheme: "light" | "dark" = "light", locale = "en-US") {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale, colorScheme, acceptDownloads: true });
  contexts.push(context);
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
 * Every caret on screen: the app's own (the green bar after an amount) that can be seen, and whether a
 * real text field has the focus, which draws the system's. Together there must never be more than one.
 */
const carets = (page: Page) =>
  page.evaluate(() => {
    const own = [...document.querySelectorAll<HTMLElement>(".caret")].filter((el) => getComputedStyle(el).visibility === "visible" && el.getClientRects().length > 0);
    const active = document.activeElement;
    const field = active instanceof HTMLInputElement && !active.readOnly && active.type !== "date" ? 1 : 0;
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
const backButton = (page: Page) => page.locator("#root").getByRole("button", { name: "Back", exact: true }).click();

const alice = await device("alice");
const bob = await device("bob");
const carol = await device("carol");

// 1. First launch: no account, an empty list -------------------------------------------------------
await alice.addInitScript(() => {
  navigator.storage.persist = () => (((window as any).persistAsked = ((window as any).persistAsked ?? 0) + 1), Promise.resolve(true));
});
await alice.goto(BASE);
check("first launch needs no account: an empty list and what the app is for", await visible(alice, /see who owes whom/));
await shot(alice, "home-empty");
check("nothing scrolls sideways at 390 px", (await alice.evaluate(() => document.documentElement.scrollWidth)) <= 390);

// 2. A group made on this device only ----------------------------------------------------------------
await alice.getByRole("button", { name: "New group" }).click();
await alice.getByLabel("What's it for?").fill("Lisbon trip");
await alice.getByLabel("Currency").selectOption("EUR");
await alice.getByLabel("Your name").fill("Alice");
check("inputs are 16 px, so iOS doesn't zoom the page on focus", await alice.evaluate(() => [...document.querySelectorAll("input, select")].every((el) => parseFloat(getComputedStyle(el).fontSize) >= 16)));
await alice.getByRole("button", { name: "Create group" }).click();
check("a new group opens on this device only, and has nothing to say about syncing", (await visible(alice, "Nothing yet")) && (await statusIs(alice, "local")) && (await statusText(alice)) === "");
await alice.getByRole("button", { name: "Add people" }).click();
await alice.getByPlaceholder("Add someone by name…").fill("Carol");
await alice.getByRole("button", { name: "Add", exact: true }).click();
check("avatars carry two letters", (await alice.locator('.members li[data-member="Alice"] .avatar').innerText()) === "Al" && (await alice.locator('.members li[data-member="Carol"] .avatar').innerText()) === "Ca");
check("before sharing, alice adds Carol by name", await seen(alice.locator(".members li", { hasText: /Carol.*not joined yet/ }).waitFor({ timeout: 5000 })));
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
check("an expense gets a picture from what it's called", await hasObject(tray(alice), "fork-and-knife-with-plate"));
await tray(alice).getByRole("button", { name: "Split equally" }).click();
check("the split tray shows each person's share", (await share(alice, "Carol")) === "€45.00" && (await share(alice, "Alice")) === "€45.00");
await tray(alice).getByRole("button", { name: "Carol", exact: true }).click();
check("…tap someone out and the rest is shared again; tap them back in", (await share(alice, "Alice")) === "€90.00" && (await tray(alice).getByRole("button", { name: "Carol", exact: true }).click(), await share(alice, "Carol")) === "€45.00");
await trayBack(alice);
await save(alice);
check("an expense split equally lands in the list", await seen(expenseRow(alice, "Dinner").waitFor()));
check("…with what it means for you", (await expenseRow(alice, "Dinner").innerText()).includes("+€45.00") && (await balanceIs(alice, "€45.00")));
check("what the group has spent is at the top too, quietly, under your own figure", (await alice.getByTestId("total-spent").innerText()) === "€90.00 spent in total" && (await alice.evaluate(() => { const [hero, total] = [document.querySelector(".hero-figure")!, document.querySelector(".hero-total")!]; return total.getBoundingClientRect().top >= hero.getBoundingClientRect().bottom - 12 && parseFloat(getComputedStyle(total).fontSize) <= 15 && total.getBoundingClientRect().top < 300; })), await alice.getByTestId("total-spent").innerText());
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
await tray(bob).getByRole("button", { name: "Split equally" }).click();
await tray(bob).getByRole("radio", { name: "By amount" }).click();
check("by amount starts at nothing", (await figure(bob, "total")) === "€0.00");
await amountFor(bob, "Alice", "10");
check("one amount in, and the total is that amount", (await figure(bob, "total")) === "€10.00");
await amountFor(bob, "Bob", "14");
check("a second, and the total is their sum", (await figure(bob, "total")) === "€24.00" && (await tray(bob).getByRole("button", { name: "Add €24.00" }).count()) === 1);
await amountFor(bob, "Bob", "15");
check("change one, and the total follows", (await figure(bob, "total")) === "€25.00");
check("by amount, the one caret is in the row being typed into", JSON.stringify(await carets(bob)) === JSON.stringify({ own: 1, field: 0, where: "person" }), await carets(bob));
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
await tray(alice).getByLabel("Search pictures").fill("pizza");
check("searching for a picture, the search field has the only caret", (await tray(alice).getByLabel("Search pictures").focus(), JSON.stringify(await carets(alice))) === JSON.stringify({ own: 0, field: 1, where: "" }), await carets(alice));
await tray(alice).getByRole("button", { name: "pizza", exact: true }).click();
check("a picture can be chosen by hand", await hasObject(tray(alice), "pizza"));
await tray(alice).getByRole("button", { name: "Split equally" }).click();
await tray(alice).getByRole("radio", { name: "By amount" }).click();
check("switching to amounts keeps the total and starts everyone at their equal share", (await figure(alice, "total")) === "€10.00" && [await share(alice, "Alice"), await share(alice, "Bob"), await share(alice, "Carol")].sort().join() === "3.33,3.33,3.34");
await amountFor(alice, "Carol", "");
await amountFor(alice, "Alice", "3.33");
await amountFor(alice, "Bob", "6.67");
check("the amounts add up to the cent", (await figure(alice, "total")) === "€10.00");
await save(alice);
check("alice's wine appears on bob's phone with his part of it", (await seen(expenseRow(bob, "Wine").waitFor({ timeout: 10_000 }))) && (await expenseRow(bob, "Wine").innerText()).includes("€6.67"));
check("…and the picture she chose, not the one the word would give", await hasObject(expenseRow(bob, "Wine"), "pizza"));

// 6. Carol claims the name alice added for her -------------------------------------------------------
await people(alice);
await alice.locator(".members li", { hasText: "Carol" }).click();
await alice.getByRole("button", { name: "Invite Carol with a link" }).click();
const carolLink = await linkFromSheet(alice);
await closeSheet(alice);
await backButton(alice);
await carol.goto(carolLink);
check("carol's link knows who she is", (await visible(carol, /already added you as Carol/)) && (await carol.getByLabel("Your name").inputValue()) === "Carol");
await carol.getByRole("button", { name: "Join as Carol" }).click();
check("she joins as that person and already owes her half of dinner", await balanceIs(carol, "€45.00"));
check("…and alice sees her as joined", (await people(alice), await seen(alice.locator(".members li", { hasText: "Carol" }).filter({ hasNotText: "not joined yet" }).waitFor({ timeout: 8000 }))));
await backButton(alice);

// 7. Everyone agrees on the balances -----------------------------------------------------------------
const [ba, bb, bc] = [await balancesOf(alice), await balancesOf(bob), await balancesOf(carol)];
check("the balances are the same on all three phones", ba === bb && bb === bc, [ba, bb, bc]);
check("…and right: alice +41.67, bob +3.33, carol −45.00", ba === "Alice: +€41.67 | Bob: +€3.33 | Carol: -€45.00", ba);

await shot(alice, "group");

// 7b. Everyone else's balance, a swipe to the side each -------------------------------------------------
check("the group's screen is still about one figure: yours", (await balanceIs(alice, "€41.67")) && (await alice.locator(".hero-page").first().evaluate((el) => Math.abs(el.getBoundingClientRect().left - 24) < 1)));
check("…with a dot for each person under it", (await alice.locator(".hero-dots button").count()) === 3 && (await alice.locator('.hero-dots button[aria-current]').getAttribute("aria-label")) === "Alice");
await alice.locator(".hero-pages").evaluate((el) => el.scrollTo({ left: el.scrollWidth, behavior: "instant" }));
const inView = (page: Page) => page.locator(".hero-page").evaluateAll((els) => els.filter((el) => Math.abs(el.getBoundingClientRect().left - 24) < 2).map((el) => `${el.querySelector(".hero-label")?.textContent}: ${el.querySelector(".hero-figure")?.getAttribute("data-text")}`).join());
check("swiped to the end, it's the last person's: what Bob is owed", (await seen(alice.locator('.hero-dots button[aria-current][aria-label="Bob"]').waitFor({ timeout: 3000 }))) && (await inView(alice)) === "Bob is owed: €3.33", await inView(alice));
await alice.locator('.hero-dots button[aria-label="Carol"]').click();
check("a dot goes straight to its person: what Carol owes", (await seen(alice.locator('.hero-dots button[aria-current][aria-label="Carol"]').waitFor({ timeout: 3000 }))) && (await alice.waitForTimeout(500), await inView(alice)) === "Carol owes: €45.00", await inView(alice));
await shot(alice, "hero-others");
await alice.locator('.hero-dots button[aria-label="Alice"]').click();
await alice.locator('.hero-dots button[aria-current][aria-label="Alice"]').waitFor({ timeout: 3000 });
check("the total stays put under whoever is showing", (await alice.getByTestId("total-spent").innerText()) === "€125.00 spent in total");

// 8. Offline: an edit that syncs later ---------------------------------------------------------------
await bob.context().setOffline(true);
check("the phone knows at once that it's offline, and with nothing waiting says nothing", (await statusIs(bob, "offline")) && (await statusText(bob)) === "");
await startExpense(bob, "Coffee", "6");
await save(bob);
check("offline, bob still adds an expense, marked as waiting", (await seen(expenseRow(bob, "Coffee").waitFor())) && (await expenseRow(bob, "Coffee").locator(".waiting").count()) === 1);
check("now it says what's waiting", (await statusIs(bob, "offline", 1)) && (await statusText(bob)) === "1 change waiting to sync");
check("alice doesn't have it yet", (await expenseRow(alice, "Coffee").count()) === 0);
await shot(bob, "offline");
await bob.context().setOffline(false);
check("back online, it reaches alice", await seen(expenseRow(alice, "Coffee").waitFor({ timeout: 20_000 })));
check("…and nothing is waiting on bob's phone any more", (await statusIs(bob, "live", 0)) && (await seen(waiting(bob).first().waitFor({ state: "detached", timeout: 8000 }))) && (await statusText(bob)) === "");

// 9. A change the server refuses is shown, not dropped -----------------------------------------------
await bob.context().setOffline(true);
await statusIs(bob, "offline");
await expenseRow(bob, "Taxi").click();
await tray(bob).getByLabel("What for?").fill("Taxi home");
await save(bob, "Save");
await expenseRow(alice, "Taxi").click();
await tray(alice).getByRole("button", { name: "Delete", exact: true }).click();
await tray(alice).getByRole("button", { name: "Delete expense" }).click();
check("alice deletes the taxi while bob, offline, edits it", (await gone(alice, "Taxi")) && (await seen(expenseRow(bob, "Taxi home").waitFor())));
// The delete shows on alice's phone before the server has it: wait for the server, or bob's edit may get there first and win.
await statusIs(alice, "live", 0);
await bob.context().setOffline(false);
check("bob is told his edit didn't go through, and why", await visible(bob, /Changing "Taxi home" didn't go through/, 20_000) && (await visible(bob, /deleted in the meantime/)));
check("…and the taxi is gone for him too", await seen(expenseRow(bob, "Taxi").waitFor({ state: "detached", timeout: 8000 })));
await bob.reload();
check("the notice survives a reload", await visible(bob, /didn't go through/));
await bob.getByRole("button", { name: "Dismiss" }).click();
check("…until it's dismissed", await gone(bob, /didn't go through/));

// 10. Settle up ----------------------------------------------------------------------------------------
// Dinner 90 (alice, for alice and carol), wine 10 (alice; alice 1 share, bob 2), coffee 6 (bob, three ways).
const after = await balancesOf(alice);
check("balances after the offline round: alice +49.67, bob −2.67, carol −47.00", after === "Alice: +€49.67 | Bob: -€2.67 | Carol: -€47.00" && after === (await balancesOf(carol)), after);
await tab(alice, "Balances");
check("who owes whom, in the fewest payments", (await seen(alice.locator(".transfers li").nth(1).waitFor())) && (await alice.locator(".transfers li").count()) === 2 && (await seen(alice.locator(".transfers li", { hasText: /Carol pays you.*€47\.00/ }).waitFor())) && (await seen(alice.locator(".transfers li", { hasText: /Bob pays you.*€2\.67/ }).waitFor())));
await shot(alice, "group-balances");
await tab(bob, "Balances");
await bob.locator(".transfers li", { hasText: "You pay Alice" }).getByRole("button", { name: "Mark as paid" }).click();
check("'mark as paid' fills in the payment", (await figure(bob, "amount")) === "2.67" && (await tray(bob).getByRole("button", { name: "To whom" }).innerText()) === "Alice" && (await tray(bob).getByRole("button", { name: "Record €2.67" }).count()) === 1);
await shot(bob, "settle-up");
await save(bob, "Record");
await shot(bob, "settled");
check("someone who's square says so in the same place", (await bob.locator(".hero-page").first().locator(".hero-figure").getAttribute("data-text")) === "You're settled" && (await alice.locator('.hero-page[data-member="Bob"] .hero-figure').getAttribute("data-text")) === "Settled" || (await seen(alice.locator('.hero-page[data-member="Bob"] .hero-figure[data-text="Settled"]').waitFor({ state: "attached", timeout: 8000 }))));
check("bob is settled up, on his phone and on alice's", (await balanceIs(bob, "You're settled")) && (await seen(alice.locator('.balances li[data-member="Bob"]', { hasText: "settled" }).waitFor({ timeout: 10_000 }))));
check("one payment is left to make", (await alice.locator(".transfers li").count()) === 1);
await tab(alice, "Activity");
check("the activity list says who did what", (await visible(alice, /Bob paid you/)) && (await visible(alice, /You deleted/)) && (await visible(alice, /Bob joined/)) && (await visible(alice, /You added Carol/)));
await shot(alice, "activity");
await tab(alice, "Expenses");
check("the payment is in the list too", await seen(alice.locator(".expenses li", { hasText: "Bob paid you" }).waitFor()));

// 11. Editing ---------------------------------------------------------------------------------------------
await expenseRow(alice, "Dinner").click();
check("editing an expense: one caret, at the amount", JSON.stringify(await carets(alice)) === JSON.stringify({ own: 1, field: 0, where: "amount" }), await carets(alice));
await tray(alice).getByLabel("What for?").focus();
check("…and in its description, only the field's", JSON.stringify(await carets(alice)) === JSON.stringify({ own: 0, field: 1, where: "" }), await carets(alice));
await tray(alice).getByLabel("What for?").blur();
await alice.waitForTimeout(250);
await keys(alice, "<<100");
await save(alice, "Save");
check("…and the total at the top follows an edit", await seen(alice.locator('[data-testid="total-spent"]', { hasText: "€116.00 spent in total" }).waitFor({ timeout: 5000 })), await alice.getByTestId("total-spent").innerText());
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
check("a watcher's headline already is the total, so it isn't said twice", (await dave.getByTestId("total-spent").count()) === 0 && (await dave.getByTestId("my-balance").getAttribute("data-text")) === "€116.00");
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
check("the second device lists the group with alice's balance", (await visible(phone2, "Lisbon trip")) && (await seen(phone2.locator(".groups li", { hasText: "You're owed" }).filter({ hasText: "€52.00" }).waitFor({ timeout: 10_000 }))));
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
await people(carol);
await carol.getByRole("button", { name: "Leave group" }).click();
check("leaving says what you still owe", await visible(carol, /you still owe €52\.00/));
await carol.getByRole("button", { name: "Yes, leave" }).click();
check("carol is back at an empty list", await visible(carol, /see who owes whom/));
check("alice still sees what carol owes", (await tab(alice, "Balances"), await seen(alice.locator('.balances li[data-member="Carol"]', { hasText: /left/ }).filter({ hasText: "€52.00" }).waitFor({ timeout: 10_000 }))));

// 17. The list of groups, and the app's own screen ---------------------------------------------------------
await backButton(alice);
await alice.getByRole("button", { name: "New group" }).click();
await alice.getByLabel("What's it for?").fill("Flat");
await alice.getByLabel("Currency").selectOption("CHF");
await alice.getByRole("button", { name: "Create group" }).click();
await startExpense(alice, "Internet", "49.90");
await save(alice);
await seen(expenseRow(alice, "Internet").waitFor());
await backButton(alice);
check("the list shows each group with your balance in it", (await seen(alice.locator(".groups li", { hasText: "Lisbon 2026" }).filter({ hasText: "You're owed" }).filter({ hasText: "€52.00" }).waitFor())) && (await seen(alice.locator(".groups li", { hasText: "Flat" }).filter({ hasText: "All settled" }).waitFor())));
check("still nothing scrolls sideways", (await alice.evaluate(() => document.documentElement.scrollWidth)) <= 390);
await shot(alice, "group-list");
await alice.getByRole("button", { name: "Settings" }).click();
check("settings are a tray over the list, and offer the move to another device", (await tray(alice).count()) === 1 && (await visible(alice, "Use on another device")));
await shot(alice, "settings");
await tray(alice).getByRole("button", { name: /^About/ }).click();
check("about says where the pictures are from, and keeps which build this is out of sight", (await visible(alice, /Fluent Emoji/)) && (await alice.getByTestId("build").count()) === 0);
// A long press on the app's icon.
await tray(alice).getByRole("button", { name: /hold for the build/ }).dispatchEvent("pointerdown");
check("…until the icon is held down", (await seen(alice.getByTestId("build").waitFor({ timeout: 3000 }))) && /build \w+/.test(await alice.getByTestId("build").innerText()));
await trayBack(alice);
await closeSheet(alice);

// 17b. Languages, and numbers the way the device writes them ---------------------------------------------------
{
  const hans = await device("hans", "light", "de-DE");
  await hans.goto(BASE);
  check("a German phone gets German, without being asked", (await visible(hans, "Rechnung teilen")) && (await hans.evaluate(() => document.documentElement.lang)) === "de");
  await hans.getByRole("button", { name: "Neue Gruppe" }).click();
  await hans.getByLabel("Wofür ist die Gruppe?").fill("Berlin");
  await hans.getByLabel("Währung").selectOption("USD");
  await hans.getByLabel("Dein Name").fill("Hans");
  await hans.getByRole("button", { name: "Gruppe anlegen" }).click();
  await hans.locator(".dock").getByRole("button", { name: "Ausgabe hinzufügen" }).click();
  check("the pad's decimal key is a comma there", (await tray(hans).locator('.keypad:not([data-gone]) [data-key="."]').innerText()) === "," && (await tray(hans).getByRole("button", { name: "Komma" }).count()) === 1);
  await keys(hans, "1234.5");
  check("…the amount is grouped and marked the German way as it's typed", (await tray(hans).locator(".typed").getAttribute("data-shown")) === "1.234,5", await tray(hans).locator(".typed").getAttribute("data-shown"));
  check("…and the currency's sign stands after it, where Germans write it", (await tray(hans).locator(".typed-sign[data-after]").innerText()) === "$" && (await tray(hans).locator(".typed > *").last().evaluate((el) => el.className)) === "typed-sign");
  await keys(hans, "<<<<<<<");
  await hans.keyboard.type("25,5");
  check("a comma from a real keyboard is the decimal mark too", (await figure(hans, "amount")) === "25.5");
  await tray(hans).getByLabel("Wofür?").fill("Bier");
  await tray(hans).getByLabel("Wofür?").blur();
  // The currency is the group's (dollars); how it's written is the phone's (German).
  check("money is written the device's way, whatever the group's currency: 25,50 $", await seen(tray(hans).getByRole("button", { name: "25,50 $ hinzufügen" }).waitFor({ timeout: 3000 })));
  check("…and the chips are German: who paid, how it's split, when", (await tray(hans).locator(".chips").innerText()).replace(/\s+/g, " ") === "Du zahlst Gleich geteilt Heute", await tray(hans).locator(".chips").innerText());
  check("…on one row, with the tray's button on the screen", (await tray(hans).locator(".chips").evaluate((el) => el.getBoundingClientRect().height)) < 56 && (await tray(hans).getByRole("button", { name: "25,50 $ hinzufügen" }).evaluate((el) => el.getBoundingClientRect().bottom <= innerHeight)));
  await shot(hans, "de-add-expense");
  await tray(hans).getByRole("button", { name: "25,50 $ hinzufügen" }).click();
  check("the list says it in German, with the day and the total", (await seen(expenseRow(hans, "Bier").waitFor())) && /Du hast 25,50\s\$ bezahlt/.test(await expenseRow(hans, "Bier").innerText()) && (await visible(hans, "Heute")) && (await visible(hans, /25,50\s\$ insgesamt ausgegeben/)), await expenseRow(hans, "Bier").innerText());
  check("…with the tabs and the headline", (await hans.getByRole("tab", { name: "Salden" }).count()) === 1 && (await balanceIs(hans, "Du bist quitt")));
  await shot(hans, "de-group");
  await hans.locator("#root").getByRole("button", { name: "Zurück", exact: true }).click();
  await hans.getByRole("button", { name: "Einstellungen" }).click();
  await shot(hans, "de-settings");
  // The override: English words at once, with no reload; numbers stay with the region.
  await tray(hans).getByLabel("Sprache").selectOption("en");
  check("Settings can override the language, and the app changes at once", (await seen(tray(hans).getByRole("button", { name: "Check for updates" }).waitFor({ timeout: 3000 }))) && (await hans.evaluate(() => document.documentElement.lang)) === "en" && (await visible(hans, "New group")));
  await hans.reload();
  check("…the choice is kept", (await seen(tray(hans).getByLabel("Language").waitFor())) && (await tray(hans).getByLabel("Language").inputValue()) === "en");
  await tray(hans).getByLabel("Language").selectOption("auto");
  check("…and Automatic goes back to the phone's own", await seen(tray(hans).getByLabel("Sprache").waitFor({ timeout: 3000 })));

  const lucia = await device("lucia", "light", "es-ES");
  await lucia.goto(BASE);
  check("a Spanish phone gets Spanish", (await visible(lucia, "Divide la cuenta")) && (await lucia.getByRole("button", { name: "Nuevo grupo" }).count()) === 1 && (await lucia.evaluate(() => document.documentElement.lang)) === "es");
  await lucia.getByRole("button", { name: "Nuevo grupo" }).click();
  await lucia.getByLabel("¿Para qué es?").fill("Madrid");
  await lucia.getByLabel("Moneda").selectOption("EUR");
  await lucia.getByLabel("Tu nombre").fill("Lucía");
  await lucia.getByRole("button", { name: "Crear grupo" }).click();
  await lucia.locator(".dock").getByRole("button", { name: "Añadir gasto" }).click();
  await keys(lucia, "9.5");
  await tray(lucia).getByLabel("¿En qué?").fill("Cena");
  await tray(lucia).getByLabel("¿En qué?").blur();
  await tray(lucia).getByRole("button", { name: /^Añadir 9,50\s€$/ }).click();
  check("…down to the sentences: \"Pagaste 9,50 €\"", (await seen(expenseRow(lucia, "Cena").waitFor())) && /Pagaste 9,50\s€/.test(await expenseRow(lucia, "Cena").innerText()), await expenseRow(lucia, "Cena").innerText());
  check("…and its own words for what things are: a dinner gets a plate", await hasObject(expenseRow(lucia, "Cena"), "fork-and-knife-with-plate"));
  await shot(lucia, "es-group");

  const fleur = await device("fleur", "light", "fr-FR");
  await fleur.goto(BASE);
  check("a language the app doesn't speak falls back to English", (await visible(fleur, "Split the bill")) && (await fleur.evaluate(() => document.documentElement.lang)) === "en");
  await fleur.getByRole("button", { name: "New group" }).click();
  await fleur.getByLabel("What's it for?").fill("Paris");
  await fleur.getByLabel("Currency").selectOption("EUR");
  await fleur.getByLabel("Your name").fill("Fleur");
  await fleur.getByRole("button", { name: "Create group" }).click();
  await startExpense(fleur, "Vin", "7.5");
  check("…while numbers stay the device's own: a comma on the pad, \"7,50 €\" on the button", (await tray(fleur).locator('.keypad:not([data-gone]) [data-key="."]').innerText()) === "," && (await seen(tray(fleur).getByRole("button", { name: /^Add 7,50\s€$/ }).waitFor({ timeout: 3000 }))));
}

// 17c. A wide window, a mouse and a keyboard: Chrome, Firefox and Safari's engine ------------------------------
async function desktop(engine: "Chrome" | "Firefox" | "WebKit", shots = false) {
  let own: Browser | undefined;
  try {
    own = engine === "Chrome" ? undefined : await (engine === "Firefox" ? firefox : webkit).launch();
  } catch {
    return console.log(`– ${engine} isn't installed here (pnpm exec playwright-core install firefox webkit): its desktop checks are skipped.`);
  }
  const context = await (own ?? browser).newContext({ viewport: { width: 1440, height: 900 }, locale: "en-US" });
  if (!own) contexts.push(context);
  const page = await context.newPage();
  page.on("pageerror", (e) => console.log(`  [${engine} page error] ${e.message}`));
  const say = (name: string, ok: unknown, detail?: unknown) => check(`${engine}, 1440 px: ${name}`, ok, detail);
  const focused = () => page.evaluate(() => (document.activeElement as HTMLElement | null)?.getAttribute("aria-label") ?? document.activeElement?.textContent?.trim() ?? "");
  await page.goto(BASE);
  // The whole first minute without the mouse, bar the two buttons that start things.
  await page.getByRole("button", { name: "New group" }).click();
  await page.keyboard.type("Lisbon trip");
  await page.getByLabel("Your name").fill("Alice");
  await page.keyboard.press("Enter");
  say("with a group, the list and the group are side by side", (await seen(page.locator(".panes .pane-list .group-row[aria-current]", { hasText: "Lisbon trip" }).waitFor({ timeout: 8000 }))) && (await seen(page.locator(".pane-main .large-title", { hasText: "Lisbon trip" }).waitFor())) && (await page.locator(".pane-main .nav-back").isHidden()));
  await page.getByRole("button", { name: "Add people" }).click();
  for (const name of ["Bob", "Carol"]) {
    await page.getByPlaceholder("Add someone by name…").fill(name);
    await page.keyboard.press("Enter");
  }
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
  say("the pad stays while typing: with a real keyboard there's nothing to make room for", (await tray(page).locator(".keypad").count()) === 1 && (await carets(page)).own === 0 && (await carets(page)).field === 1);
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
  say("Escape closes it at once", leaving === "gone, 0 frames leaving", leaving);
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
  say("…and a click in the list brings the other one back", (await seen(page.locator(".pane-main .large-title", { hasText: "Lisbon trip" }).waitFor({ timeout: 5000 }))) && (await seen(expenseRow(page, "Dinner").waitFor())) && (await page.locator(".pane-list[data-same]").count()) === 1);
  if (shots) await shot(page, "desktop-group");
  await page.locator(".pane-list").getByRole("button", { name: "Settings" }).click();
  say("Settings is a dialog over the group that was open, which stays where it was", (await tray(page).count()) === 1 && (await page.locator(".pane-main .large-title", { hasText: "Lisbon trip" }).count()) === 1 && (await tray(page).getByRole("button", { name: /^Install Open Cost Split|^Check for updates/ }).first().count()) === 1);
  if (shots) await shot(page, "desktop-settings");
  await page.keyboard.press("Escape");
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
    const dark = await (own ?? browser).newContext({ viewport: { width: 1440, height: 900 }, locale: "de-DE", colorScheme: "dark", storageState: await context.storageState({ indexedDB: true }) });
    contexts.push(dark);
    const night = await dark.newPage();
    await night.goto(BASE);
    await night.locator(".pane-list .group-row", { hasText: "Lisbon trip" }).click();
    await night.getByRole("tab", { name: "Salden" }).click();
    await shot(night, "desktop-dark-de");
  }
  await own?.close();
}
await desktop("Chrome", Boolean(SHOTS));
await desktop("Firefox");
await desktop("WebKit");

// 18. The PWA, where there is one (a built app; `vite dev` serves no service worker) -------------------------
const sw = await fetch(`${BASE}/sw.js`).then((r) => r.ok && (r.headers.get("content-type") ?? "").includes("javascript"), () => false);
if (sw) {
  const manifest = await fetch(`${BASE}/manifest.webmanifest`).then((r) => r.json() as Promise<Record<string, any>>, () => undefined);
  check("the manifest names the app, starts standalone and has icons from 64 to 512 px, one maskable", manifest?.display === "standalone" && manifest.short_name?.length > 0 && manifest.id === "/" && manifest.icons?.some((i: any) => i.sizes === "512x512" && i.purpose === "maskable") && manifest.icons.some((i: any) => i.sizes === "192x192"), manifest);
  const icon = await fetch(`${BASE}/apple-touch-icon-180x180.png`);
  check("the icons exist", icon.ok && icon.headers.get("content-type") === "image/png");
  const html = await (await fetch(BASE)).text();
  check("the page links the manifest, the touch icon and the launch screens, and allows zooming", /rel="manifest"/.test(html) && /apple-touch-icon/.test(html) && /apple-touch-startup-image/.test(html) && /viewport-fit=cover/.test(html) && !/maximum-scale|user-scalable/.test(html));
  const pwa = await device("pwa");
  await pwa.goto(BASE);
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
  await pwa.goto(`${BASE}/join/${"0".repeat(32)}#${"x".repeat(32)}`).catch(() => {});
  check("an invite link opened offline says it needs a connection, instead of a browser error page", await visible(pwa, "You're offline", 10_000));
  await pwa.context().setOffline(false);
} else {
  console.log("– no service worker at this address (vite dev): the PWA checks are skipped. Run against a build or the deployed app.");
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
    await page.getByLabel("What's it for?").blur();
    await page.setViewportSize({ width, height });
    await page.getByRole("button", { name: "Create group" }).click();
    await page.getByRole("button", { name: "Add people" }).click();
    for (const person of ["Anna", "Ben", "Carla", "Dev"]) {
      await page.getByPlaceholder("Add someone by name…").fill(person);
      await page.getByRole("button", { name: "Add", exact: true }).click();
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
    if (above <= 290) check(`${name}: …the object has gone and the figure is a line, still bold`, f.thing === false && f.figure < 40 && Number(await tray(page).locator(".figure").evaluate((el) => getComputedStyle(el).fontWeight)) >= 700, f);
    if (above >= 360) check(`${name}: …and the object is still there, smaller, with the figure at full size`, typeof f.thing === "number" && f.thing >= 40 && f.figure === 64, f);
    await page.keyboard.type("Taxi");
    check(`${name}: …the button says what it adds`, await seen(tray(page).getByRole("button", { name: /^Add \$49\.80/ }).waitFor({ timeout: 3000 })));

    // The keyboard goes: everything comes back.
    await tray(page).getByLabel("What for?").blur();
    await page.setViewportSize({ width, height });
    await settle(page);
    const back = await fits(page);
    check(`${name}: when the keyboard goes the pad is back and the tray is as it was`, ok(back) && (await tray(page).locator(".keypad").count()) === 1 && !(await page.evaluate(() => document.documentElement.classList.contains("keyboard-up"))), back);

    // Who's in, by amount: a list of people and the pad at once.
    await tray(page).getByRole("button", { name: "Split equally" }).click();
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
      return { focused: document.activeElement instanceof HTMLSelectElement, drawn, outline: getComputedStyle(row).outlineStyle, left: r.left + parseFloat(after.left), right: r.right - parseFloat(after.right), cell: [cell.left, cell.right] };
    });
  await tray(page).locator("select").first().tap();
  let r = await ring();
  check("tapping the language row opens its menu and draws no ring around the row", r.focused && !r.drawn && r.outline === "none", r);
  // (Headless Chrome opens no menu. A key says there's a keyboard in use.)
  await page.keyboard.press("Tab");
  await tray(page).locator("select").first().focus();
  r = await ring();
  check("reached by keyboard, the row's ring is the row itself: the full width of its grey cell", r.drawn && Math.abs(r.left - r.cell[0]!) < 1 && Math.abs(r.right - r.cell[1]!) < 1, r);
  await tray(page).getByRole("button", { name: /Über Open Cost Split/ }).tap();
  check("a tapped button or row draws no ring either", await page.evaluate(() => [...document.querySelectorAll("#overlays *")].every((el) => getComputedStyle(el).outlineStyle === "none")));
}

// 19. Clean up: the group is deleted for everyone --------------------------------------------------------------
await alice.getByText("Lisbon 2026").click();
await people(alice);
await alice.getByRole("button", { name: "Delete group for everyone" }).click();
await alice.getByRole("button", { name: "Yes, delete for everyone" }).click();
check("alice deletes the group and is back at her list", (await visible(alice, "Flat")) && (await alice.getByText("Lisbon 2026").count()) === 0);
check("bob is told it was deleted, and keeps his copy until he removes it", await visible(bob, /This group was deleted by its owner/, 15_000));

await browser.close();
console.log(`\n${failures ? `❌ ${failures} of ${checks} failed` : `✅ all ${checks} passed`}`);
process.exit(failures ? 1 : 0);
