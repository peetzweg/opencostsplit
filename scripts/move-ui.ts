// The app moved to its own domain (src/platform/move.ts): drives the old address and the new one in headless
// Chrome, each a browser with storage of its own, as two origins are. Locally the old address is the same server
// under another name (127.0.0.1 or [::1] for localhost), named to the app with `window.__ocsMove`, as a real
// move names OLD_HOSTS in app.config.ts. Against a built app (a service worker, the head script):
//   BASE=http://localhost:5181 pnpm move
// Checks: a link from before lands on the new address with its #; a browser with groups moves them in one tap,
// the never-shared ones too, as the same person; one that moved is sent on from then on; a link opened before
// moving is opened after; the app on a Home Screen moves through Safari, which then hands the groups to the new
// app as it's added, and says where the app is now; on Android it says so too.
import { chromium, type BrowserContext, type Page } from "playwright-core";

process.env.TZ = "UTC";
const BASE = (process.env.BASE ?? "http://localhost:5181").replace(/\/$/, "");
let failures = 0;
let checks = 0;
const check = (name: string, ok: unknown, detail?: unknown) => {
  checks++;
  console.log(`${ok ? "✅" : "❌"} ${name}${!ok && detail !== undefined ? `  → ${JSON.stringify(detail)}` : ""}`);
  if (!ok) failures++;
};
const seen = (p: Promise<unknown>) => p.then(() => true, () => false);
const visible = (page: Page, text: string | RegExp, timeout = 8000) => seen(page.getByText(text, typeof text === "string" ? { exact: true } : undefined).first().waitFor({ timeout }));

/** The same server under another name: the "old" address. */
async function otherName() {
  const port = new URL(BASE).port;
  for (const host of [`127.0.0.1:${port}`, `[::1]:${port}`])
    if (await fetch(`http://${host}/`).then((r) => r.ok, () => false)) return host;
  throw new Error(`the server at ${BASE} answers under no other name`);
}
const OLD_HOST = await otherName();
const OLD = `http://${OLD_HOST}`;
const MOVE = { from: [OLD_HOST], to: BASE };
const NEW_HOST = new URL(BASE).host;

const browser = await chromium.launch({ channel: "chrome", headless: true });
const contexts: BrowserContext[] = [];
type Kind = "tab" | "iphone" | "iphone-app" | "android-app";
/** A phone: a browser tab, Safari on an iPhone, or an app on a Home Screen. Its own storage. */
async function phone(name: string, kind: Kind = "tab") {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: "en-US", permissions: ["clipboard-read", "clipboard-write"] });
  contexts.push(context);
  await context.addInitScript("window.__name = (f) => f");
  await context.addInitScript((move) => Object.assign(window, { __ocsMove: move }), MOVE);
  const page = await context.newPage();
  if (kind === "iphone" || kind === "iphone-app") await page.addInitScript((value) => Object.defineProperty(Navigator.prototype, "standalone", { get: () => value, configurable: true }), kind === "iphone-app");
  if (kind.endsWith("-app")) {
    await (await context.newCDPSession(page)).send("Emulation.setEmulatedMedia", { features: [{ name: "display-mode", value: "standalone" }] });
    // (The emulation doesn't always reach the first page of another site: the page is told as well.)
    await page.addInitScript(() => {
      const real = window.matchMedia.bind(window);
      window.matchMedia = (query: string) => {
        const list = real(query);
        if (!/display-mode:\s*standalone/.test(query)) return list;
        return new Proxy(list, { get: (target, key) => (key === "matches" ? true : typeof Reflect.get(target, key) === "function" ? Reflect.get(target, key).bind(target) : Reflect.get(target, key)) });
      };
    });
  }
  page.on("pageerror", (e) => console.log(`  [${name} page error] ${e.message}`));
  return page;
}
const tray = (page: Page) => page.locator(".tray-layer:not([data-leaving]) .tray");
/** Where the page is, once it has stopped going anywhere. */
async function where(page: Page): Promise<string> {
  for (let i = 0; ; i++)
    try {
      await page.waitForLoadState();
      return await page.evaluate(() => location.href);
    } catch (e) {
      if (i > 5) throw e;
      await page.waitForTimeout(300);
    }
}

async function newGroup(page: Page, title: string, name: string) {
  await page.getByRole("button", { name: "New group" }).first().click();
  await page.getByLabel("What's it for?").fill(title);
  const field = page.getByLabel("Your name");
  if (await field.isVisible()) await field.fill(name);
  await page.getByRole("button", { name: "Create group" }).click();
  await page.locator(".dock .button").waitFor();
}
async function addExpense(page: Page, what: string, amount: string) {
  await page.locator(".dock").getByRole("button", { name: "Add expense" }).click();
  for (const c of amount) await tray(page).locator(`.keypad:not([data-gone]) [data-key="${c}"]`).click();
  await tray(page).getByLabel("What for?").fill(what);
  await tray(page).getByLabel("What for?").blur();
  await tray(page).getByRole("button", { name: /^Add\b/ }).click();
  await page.locator(".expenses li", { hasText: what }).waitFor();
}
async function invite(page: Page, kind: "One person" | "View only") {
  if (!(await page.getByRole("button", { name: "Invite with a link" }).isVisible())) await page.getByRole("button", { name: "People and sharing" }).click();
  await page.getByRole("button", { name: "Invite with a link" }).click();
  await page.getByRole("button", { name: kind }).click();
  await page.locator(".link-url").waitFor();
  const url = await page.locator(".link-url").inputValue();
  await tray(page).getByRole("button", { name: "Close" }).click();
  return url;
}
const home = (page: Page) => page.getByRole("button", { name: "Back", exact: true }).first().click();
/** Who "(you)" is in a group, on its People screen. */
async function youIn(page: Page, group: string) {
  await page.getByText(group, { exact: true }).click();
  await page.getByRole("button", { name: "People and sharing" }).click();
  await page.locator(".members li", { hasText: "(you)" }).waitFor({ timeout: 10_000 });
  const you = await page.locator(".members li", { hasText: "(you)" }).innerText();
  await page.goto(BASE);
  return you;
}

// 1. A link from before, opened where nothing was ever kept: the same link on the new address -----------------------
const someone = await phone("someone");
await someone.goto(BASE);
await newGroup(someone, "Porto", "Sam");
const inviteLink = (await invite(someone, "One person")).replace(BASE, OLD);
const viewLink = (await invite(someone, "View only")).replace(BASE, OLD);
check("an invite link made before the move points at the old address", inviteLink.startsWith(`${OLD}/join/`) && inviteLink.includes("#"), inviteLink);

const newcomer = await phone("newcomer");
await newcomer.goto(inviteLink);
await newcomer.waitForURL((url) => url.host === NEW_HOST, { timeout: 10_000 }).catch(() => {});
check("a first visit to an old invite link lands on the new address, the part after the # included", (await where(newcomer)) === inviteLink.replace(OLD, BASE), await where(newcomer));
check("…and is the invite there", await visible(newcomer, "Porto"));
const fresh = await phone("fresh");
await fresh.goto(`${OLD}/?new=1`);
await fresh.waitForURL((url) => url.host === NEW_HOST, { timeout: 10_000 }).catch(() => {});
check("the old address itself, with nothing kept there: the new one, query and all", (await where(fresh)) === `${BASE}/?new=1`, await where(fresh));

// 2. A browser with groups: one tap, the never-shared one too, the same person -------------------------------------
const kim = await phone("kim");
await kim.goto(OLD);
check("…while on the old address with nothing kept, the app isn't drawn there", (await where(kim)).startsWith(BASE));
// Groups made before the move, on the old address (the stand-in turned off for a moment, as before the move).
await kim.context().addInitScript(() => Object.assign(window, { __ocsMove: { from: [], to: location.origin } }));
await kim.goto(OLD);
await newGroup(kim, "Lisbon", "Kim");
await addExpense(kim, "Dinner", "60");
await invite(kim, "One person");
await kim.goto(OLD);
await newGroup(kim, "Groceries", "Kim");
await addExpense(kim, "Bread", "4");
await kim.goto(viewLink);
await kim.getByRole("button", { name: "Open (view only)" }).click();
await kim.locator(".expenses, .empty").first().waitFor();
await kim.goto(OLD);
check("before the move: three groups on the old address, one shared, one only here, one watched", (await kim.locator(".groups li").count()) === 3);

// Now the old address knows it moved.
await kim.context().addInitScript((move) => Object.assign(window, { __ocsMove: move }), MOVE);
await kim.goto(OLD);
check("with groups here, the old address offers the move at launch", (await seen(tray(kim).getByRole("button", { name: "Move my groups" }).waitFor({ timeout: 10_000 }))) && (await visible(kim, "Open Cost Split has moved")));
check("…and says where, and that the group only on this device is put on the server first, seen by nobody else", (await visible(kim, new RegExp(`It lives at ${NEW_HOST.replace(/[.[\]]/g, "\\$&")} now`))) && (await visible(kim, /One group is only on this device\. It's put on the server first/)));
await tray(kim).getByRole("button", { name: "Not now" }).click();
check("'Not now' leaves the app as it was, with the move in the list", (await visible(kim, "Lisbon")) && (await visible(kim, /Open Cost Split has moved\. Move your groups/)));
check("…and nothing offers to install the old address", (await kim.getByText(/Add Open Cost Split to your Home Screen/).count()) === 0);
await kim.getByText(/Move your groups/).click();
await tray(kim).getByRole("button", { name: "Move my groups" }).click();
await kim.waitForURL((url) => url.host === NEW_HOST && url.pathname === "/", { timeout: 20_000 }).catch(() => {});
check("one tap: on the new address, saying the groups are here and where the app lives", (await where(kim)) === `${BASE}/` && (await visible(kim, new RegExp(`Your 3 groups are here\\. Open Cost Split lives at`), 10_000)), await where(kim));
check("…the shared one, the one that was only on the old address, and the watched one", (await visible(kim, "Lisbon")) && (await visible(kim, "Groceries")) && (await visible(kim, "Porto")));
check("…nothing left on the address bar", !(await where(kim)).includes("#"));
check("…Kim is Kim in the shared group (another device of hers, not a new member)", (await youIn(kim, "Lisbon")).includes("Kim"));
await kim.getByText("Groceries", { exact: true }).click();
check("…and the never-shared group came with its expense, as Kim's", await seen(kim.locator(".expenses li", { hasText: "Bread" }).waitFor({ timeout: 10_000 })));
await kim.goto(BASE);

// 3. Moved: from then on the old address sends every address on ----------------------------------------------------
await kim.goto(`${OLD}/g/whatever`);
await kim.waitForURL((url) => url.host === NEW_HOST, { timeout: 10_000 }).catch(() => {});
check("moved already: the old address goes to the same place on the new one", (await where(kim)) === `${BASE}/g/whatever`, await where(kim));
await kim.goto(inviteLink);
await kim.waitForURL((url) => url.host === NEW_HOST, { timeout: 10_000 }).catch(() => {});
check("…links too, the part after the # included", (await where(kim)) === inviteLink.replace(OLD, BASE) && (await visible(kim, "Porto")), await where(kim));
await kim.goto(`${OLD}/?move-again`);
check("…except when the new address asks it to move again: then it's offered once more", (await seen(tray(kim).getByRole("button", { name: "Move my groups" }).waitFor({ timeout: 10_000 }))) && (await where(kim)) === `${OLD}/`);
await tray(kim).getByRole("button", { name: "Move my groups" }).click();
await kim.waitForURL((url) => url.host === NEW_HOST && url.pathname === "/", { timeout: 20_000 }).catch(() => {});
check("…moving again adds nothing twice", (await visible(kim, /Your 3 groups are here/)) && (await visible(kim, "Lisbon")) && (await kim.waitForTimeout(500), await kim.locator(".groups li").count()) === 3, { at: await where(kim), text: await kim.locator("body").innerText() });

// 4. A link opened on the old address before moving: opened on the new one after -------------------------------------
const lee = await phone("lee");
await lee.context().addInitScript(() => Object.assign(window, { __ocsMove: { from: [], to: location.origin } }));
await lee.goto(OLD);
await newGroup(lee, "Rome", "Lee");
await lee.context().addInitScript((move) => Object.assign(window, { __ocsMove: move }), MOVE);
await lee.goto(inviteLink);
await tray(lee).getByRole("button", { name: "Move my groups" }).click();
await lee.waitForURL((url) => url.host === NEW_HOST && url.pathname.startsWith("/join/"), { timeout: 20_000 }).catch(() => {});
check("an invite opened on the old address, with groups there: after the move, the invite on the new one", (await where(lee)) === inviteLink.replace(OLD, BASE) && (await visible(lee, "Porto")), await where(lee));
await lee.goto(BASE);
check("…with the group from before", await visible(lee, "Rome"));

// 5. The app on an iPhone's Home Screen: through Safari, then added again with the groups -----------------------------
const app = await phone("ana-app", "iphone-app");
await app.context().addInitScript(() => Object.assign(window, { __ocsMove: { from: [], to: location.origin } }));
await app.goto(OLD);
await newGroup(app, "Berlin", "Ana");
await addExpense(app, "Tickets", "30");
await app.context().addInitScript((move) => Object.assign(window, { __ocsMove: move }), MOVE);
await app.goto(OLD);
check("the app on the Home Screen at the old address isn't sent anywhere: it offers the move", (await where(app)) === `${OLD}/` && (await seen(tray(app).getByRole("button", { name: "Move my groups" }).waitFor({ timeout: 10_000 }))));
check("…and says it opens Safari, where it's added again, and this icon can go", await visible(app, /This opens Safari\. Add Open Cost Split to your Home Screen from there, then remove this icon\./));
// On an iPhone it opens Safari itself (x-safari-https:…), which a test can't follow: the link is caught and opened in a Safari tab.
// (`open` in the stand-in is where the app would hand the browser the address; a request never shows what's after the #.)
let handed = "";
await app.exposeFunction("__handed", (url: string) => (handed = url));
await app.addInitScript(() => Object.assign((window as unknown as { __ocsMove: object }).__ocsMove, { open: (url: string) => (window as unknown as { __handed: (u: string) => void }).__handed(url) }));
await app.goto(OLD);
await tray(app).getByRole("button", { name: "Move my groups" }).click();
for (let t = 0; !handed && t < 200; t++) await app.waitForTimeout(100);
check("…one tap makes a link for the new address that says it came from the app", handed.startsWith(`${BASE}/moved?app#`), { handed, at: await where(app), text: await app.locator("body").innerText().catch(() => "") });
const safari = await phone("ana-safari", "iphone");
await safari.goto(handed);
check("in Safari: the groups are here, and how to add the app again (the groups go along), and remove the old icon", (await visible(safari, "Berlin", 15_000)) && (await visible(safari, /Now add Open Cost Split to your Home Screen from here: your groups go along\. Then remove the old icon/)));
const manifest = await safari.evaluate(async () => {
  const href = document.querySelector<HTMLLinkElement>('link[rel="manifest"]')!.href;
  return { href, startUrl: ((await (await fetch(href)).json()) as { start_url: string }).start_url };
});
check("…Add to Home Screen there takes the new address, with Safari's secret", manifest.href.startsWith("blob:") && manifest.startUrl.startsWith(`${BASE}/#handoff=`), manifest);
const posted = await seen(safari.waitForFunction(() => localStorage.getItem("split.handoff.posted"), undefined, { timeout: 15_000 }));
const newApp = await phone("ana-new-app", "iphone-app");
await newApp.goto(manifest.startUrl);
check("…and the new app added from Safari opens with the group, as Ana", posted && (await visible(newApp, "Berlin", 15_000)) && (await youIn(newApp, "Berlin")).includes("Ana"));
await app.goto(OLD);
check("the old app on the Home Screen, once moved: still there, saying where the app lives now", (await where(app)) === `${OLD}/` && (await visible(app, `Open Cost Split lives at ${NEW_HOST} now`)) && (await visible(app, "Berlin")));
await app.getByText(`Open Cost Split lives at ${NEW_HOST} now`).click();
check("…opening it says how: Safari, the Home Screen, and removing this icon", (await visible(app, /Open it in Safari and add it to your Home Screen, then remove this icon: touch and hold it, then Remove App\./)) && (await tray(app).getByRole("button", { name: "Open in Safari" }).count()) === 1);

// 6. Installed on Android: through the browser too --------------------------------------------------------------------
const android = await phone("ben-android", "android-app");
await android.context().addInitScript(() => Object.assign(window, { __ocsMove: { from: [], to: location.origin } }));
await android.goto(OLD);
await newGroup(android, "Oslo", "Ben");
await android.context().addInitScript((move) => Object.assign(window, { __ocsMove: move }), MOVE);
await android.goto(OLD);
check("installed on Android: the move says it opens the new address in the browser, to install it there", (await seen(tray(android).getByRole("button", { name: "Move my groups" }).waitFor({ timeout: 10_000 }))) && (await visible(android, new RegExp(`This opens ${NEW_HOST.replace(/[.[\]]/g, "\\$&")} in your browser\\. Install it from there, then remove this icon\\.`))), await android.locator("body").innerText());
const emptyApp = await phone("empty-app", "android-app");
await emptyApp.goto(OLD);
check("an installed app with no groups on the old address isn't sent anywhere, and says where the app is", (await where(emptyApp)).startsWith(OLD) && (await visible(emptyApp, `Open Cost Split lives at ${NEW_HOST} now`)), { at: await where(emptyApp), text: await emptyApp.locator("body").innerText() });

// 7. Both addresses are one server ------------------------------------------------------------------------------------
const [a, b] = await Promise.all([fetch(`${BASE}/`).then((r) => r.text()), fetch(`${OLD}/`).then((r) => r.text())]);
check("both addresses serve the same app", a === b && a.includes("Open Cost Split"));

await browser.close();
console.log(`\n${failures ? `❌ ${failures} of ${checks} failed` : `✅ all ${checks} passed`}`);
process.exit(failures ? 1 : 0);
