// Links for another member, and links the group won't make (spaces-kit 1.1.0), on the app's own screens in
// headless Chrome. Until 1.1.0 a device link from any member made the device that opened it that member and
// dropped the key it had, an owner's too. Olivia runs a group in the browser; Bob, a second member, is the
// kit's client in this process (it makes his links); Caro joined as a second person in a browser of her own.
//   BASE=http://localhost:5181 pnpm links
// Checks: Bob's device link on Olivia's join screen, his transfer link opened and pasted, and left for her
// installed app as a handoff: each refused, saying so, and Olivia still runs the group. A claim link offers
// the switch to Caro, never to Olivia. A refused invite shows its own sentence, not "new group in N minutes".
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, type BrowserContext, type Page } from "playwright-core";
import { configure, createInvite, createTransferLink, joinSpace, newHandoffSecret, postHandoff } from "spaces-kit/client";
import { fileStorage } from "spaces-kit/node";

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

// Bob: the kit's client here, with storage of his own.
const bobDir = mkdtempSync(join(tmpdir(), "ocs-links-ui-"));
configure({ baseUrl: BASE, storage: fileStorage(bobDir) });

const browser = await chromium.launch({ channel: "chrome", headless: true });
const contexts: BrowserContext[] = [];
/** A phone with storage of its own; `app`: the app on an iPhone's Home Screen. */
async function phone(name: string, app = false) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: "en-US", permissions: ["clipboard-read", "clipboard-write"] });
  contexts.push(context);
  await context.addInitScript("window.__name = (f) => f");
  const page = await context.newPage();
  if (app) {
    await page.addInitScript(() => Object.defineProperty(Navigator.prototype, "standalone", { get: () => true, configurable: true }));
    await (await context.newCDPSession(page)).send("Emulation.setEmulatedMedia", { features: [{ name: "display-mode", value: "standalone" }] });
  }
  page.on("pageerror", (e) => console.log(`  [${name} page error] ${e.message}`));
  return page;
}
const tray = (page: Page) => page.locator(".tray-layer:not([data-leaving]) .tray");

async function newGroup(page: Page, title: string, name: string) {
  await page.getByRole("button", { name: "New group" }).first().click();
  await page.getByLabel("What's it for?").fill(title);
  const field = page.getByLabel("Your name");
  if (await field.isVisible()) await field.fill(name);
  await page.getByRole("button", { name: "Create group" }).click();
  await page.locator(".dock .button").waitFor();
}
async function invite(page: Page, kind: "One person" | "A group chat") {
  if (!(await page.getByRole("button", { name: "Invite with a link" }).isVisible())) await page.getByRole("button", { name: "People and sharing" }).click();
  await page.getByRole("button", { name: "Invite with a link" }).click();
  await page.getByRole("button", { name: kind }).click();
  await page.locator(".link-url").waitFor();
  const url = await page.locator(".link-url").inputValue();
  await tray(page).getByRole("button", { name: "Close" }).click();
  return url;
}
/** This browser's membership of a group, as the kit keeps it in IndexedDB. */
const membership = (page: Page, id: string) =>
  page.evaluate(
    (id) =>
      new Promise<{ me?: string; key?: string; role?: string }>((resolve, reject) => {
        const open = indexedDB.open("spaces-kit");
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const get = open.result.transaction("spaces").objectStore("spaces").get(id);
          get.onsuccess = () => (resolve({ me: get.result?.me, key: get.result?.key, role: get.result?.role }), open.result.close());
        };
      }),
    id,
  );
/** The group's members as the server has them (its export: admins and the owner only). */
const membersOf = (id: string, auth: { me?: string; key?: string }) =>
  fetch(`${BASE}/api/spaces/${id}/export`, { headers: { authorization: `Bearer ${auth.me}.${auth.key}` } }).then(
    (r) => (r.ok ? (r.json() as Promise<{ members: { id: string; name: string; role: string }[] }>).then((d) => d.members) : []),
    () => [],
  );
/** Olivia runs the group from this browser: the member and key she had, and the server says she's its owner. */
async function stillOwner(page: Page, id: string, before: { me?: string; key?: string }) {
  const now = await membership(page, id);
  const role = (await membersOf(id, now)).find((m) => m.id === now.me)?.role;
  return now.me === before.me && now.key === before.key && now.role === "owner" && role === "owner";
}

// Olivia's group, Bob in it -------------------------------------------------------------------------------
const olivia = await phone("olivia");
await olivia.goto(BASE);
await newGroup(olivia, "Trip", "Olivia");
const id = new URL(olivia.url()).pathname.split("/")[2]!;
await joinSpace(await invite(olivia, "One person"), "Bob");
const before = await membership(olivia, id);
check("Olivia runs the group from her browser, and Bob is in it", before.role === "owner" && before.key, before);

// 1. Bob's device link, opened on Olivia's phone --------------------------------------------------------------
const made = await createTransferLink({ spaceId: id });
const token = made.url.split("#")[1]!.split(".")[1]!;
await olivia.goto(`${BASE}/join/${id}#${token}`);
check("Bob's device link on Olivia's join screen: it says it's for another member, and she's in as Olivia", await visible(olivia, "This link is for another member of this group. You're already in it as Olivia."));
check("…that only Bob should open it, and nothing changed", await visible(olivia, /only they should open it\. Nothing has changed here/));
check("…with nothing to press but Open the group", (await olivia.getByRole("button", { name: "Open the group" }).count()) === 1 && (await olivia.getByRole("button", { name: /Add to this device|Join|Go on as/ }).count()) === 0);
check("…and she still runs the group", await stillOwner(olivia, id, before));

// 2. The same, as a transfer link: opened, then pasted --------------------------------------------------------
await olivia.goto(made.url);
await olivia.getByRole("button", { name: /Add it|Add \d+ groups/ }).click();
check("Bob's transfer link, opened: refused, naming the group", await visible(olivia, "This link is for another member of “Trip”. You're already in it, and nothing changed there. A link like this only works for the person who made it."));
check("…not that it came from her other device", (await olivia.getByText(/from your other device/).count()) === 0);
check("…and she still runs the group", await stillOwner(olivia, id, before));
const pasteMade = await createTransferLink({ spaceId: id });
await olivia.goto(BASE);
await olivia.getByRole("button", { name: "Settings" }).click();
await tray(olivia).getByRole("button", { name: "Open an invite link" }).click();
await tray(olivia).getByLabel("Invite link").fill(pasteMade.url);
await tray(olivia).getByRole("button", { name: "Open", exact: true }).click();
check("Bob's transfer link, pasted: refused, naming the group", await visible(olivia, /This link is for another member of “Trip”/));
check("…and she still runs the group", await stillOwner(olivia, id, before));

// 3. Left for Olivia's installed app as a handoff (the app takes it at launch, with no press) ------------------
const oliviaApp = await phone("olivia-app", true);
await oliviaApp.goto(BASE);
await newGroup(oliviaApp, "Flat", "Olivia");
const flat = new URL(oliviaApp.url()).pathname.split("/")[2]!;
const appInvite = await invite(oliviaApp, "One person");
await joinSpace(appInvite, "Bob");
const appBefore = await membership(oliviaApp, flat);
const secret = newHandoffSecret();
await postHandoff(secret);
await oliviaApp.goto(`${BASE}/#handoff=${secret}`);
check("a handoff of Bob's, taken by Olivia's installed app: it says the link is for another member", await visible(oliviaApp, /This link is for another member of “Flat”/, 12_000));
check("…and she still runs that group", await stillOwner(oliviaApp, flat, appBefore));

// 4. A claim link: the switch is offered to Caro, never to Olivia ----------------------------------------------
const caro = await phone("caro");
await olivia.goto(`${BASE}/g/${id}`);
await caro.goto(await invite(olivia, "A group chat"));
await caro.getByLabel("Your name").fill("Caro");
await caro.getByRole("button", { name: "Join group" }).click();
await caro.locator(".dock .button").waitFor();
await olivia.goto(`${BASE}/g/${id}`);
await olivia.getByRole("button", { name: "People and sharing" }).click();
await olivia.getByPlaceholder("Add someone by name…").fill("Carol");
await olivia.keyboard.press("Enter");
await olivia.waitForTimeout(1500);
const members = await membersOf(id, before);
const carol = members.find((m) => m.name === "Carol");
check("Olivia added Carol by name", carol, members);
const claim = carol ? (await createInvite(id, { role: "editor", kind: "personal", memberId: carol.id })).url : "";
await caro.goto(claim);
check("Carol's link on Caro's phone: it's for Carol, and she's in as Caro", await visible(caro, "This link is for Carol, another member of this group. You're already in it as Caro."));
check("…offers to go on as Carol, saying what that means", (await caro.getByRole("button", { name: "Go on as Carol instead" }).count()) === 1 && (await caro.getByRole("button", { name: "Stay Caro" }).count()) === 1 && (await visible(caro, /You then stop being Caro here/)));
await olivia.goto(claim);
check("the same link on Olivia's phone: no switch for whoever runs the group, and why", (await visible(olivia, /You run this group, and whoever runs it can't go on as someone else/)) && (await olivia.getByRole("button", { name: /Go on as/ }).count()) === 0);
check("…and she still runs the group", await stillOwner(olivia, id, before));
await caro.getByRole("button", { name: "Go on as Carol instead" }).click();
await caro.locator(".dock .button").waitFor({ timeout: 10_000 }).catch(() => {});
check("Caro, asking: she's Carol on her phone now", (await membership(caro, id)).me === carol?.id);

// 5. A refused invite: its own sentence, not "a new group in N minutes" --------------------------------------
for (let i = 0; i < 20; i++) await fetch(`${BASE}/api/spaces/${id}/invites`, { method: "POST", headers: { authorization: `Bearer ${before.me}.${before.key}`, "content-type": "application/json" }, body: JSON.stringify({ role: "editor", kind: "personal" }) });
await olivia.goto(`${BASE}/g/${id}`);
await olivia.getByRole("button", { name: "People and sharing" }).click();
await olivia.getByRole("button", { name: "Invite with a link" }).click();
await olivia.getByRole("button", { name: "One person" }).click();
check("a 21st working link: it says she has 20 and how to free one", await visible(olivia, /You have 20 links that work, the most one person can have/));
check("…and not that she can share a new group in a few minutes", (await olivia.getByText(/another new group in/).count()) === 0);

// Done ---------------------------------------------------------------------------------------------------------
await fetch(`${BASE}/api/spaces/${id}`, { method: "DELETE", headers: { authorization: `Bearer ${before.me}.${before.key}` } }).catch(() => {});
await fetch(`${BASE}/api/spaces/${flat}`, { method: "DELETE", headers: { authorization: `Bearer ${appBefore.me}.${appBefore.key}` } }).catch(() => {});
for (const c of contexts) await c.close();
await browser.close();
rmSync(bobDir, { recursive: true, force: true });
console.log(failures ? `\n❌ ${failures} of ${checks} failed` : `\n✅ all ${checks} passed`);
process.exit(failures ? 1 : 0);
