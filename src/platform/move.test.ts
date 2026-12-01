import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { OLD_HOSTS, SITE_URL } from "../../app.config.ts";
import { ICONS } from "../../icons.config.ts";
import { webManifest } from "../../manifest.config.ts";
import { moveHeadScript, moveLink, parseMove, sameOn, MOVED_KEY } from "./move-link.ts";

const TO = "https://app.example";
const A = "0123456789abcdef0123456789abcdef";
const B = "fedcba9876543210fedcba9876543210";

/**
 * Every origin the app has lived at, oldest first. A local-first PWA's origin is part of its data (handbook
 * pwa/origin.md): the browser keeps each person's keys and groups under it. Changing SITE_URL is a move, and
 * this list is where it's admitted: add the new origin here, the old one to OLD_HOSTS, and keep the old one served.
 */
const LIVED_AT = ["https://costsplit.phil-czek.workers.dev", "https://app.opencostsplit.app"];

test("the app lives where it last moved to, and every address it lived at before hands over to it", () => {
  assert.equal(SITE_URL, LIVED_AT.at(-1), "SITE_URL changed: that is a move (handbook pwa/origin.md). Add it to LIVED_AT, and the old host to OLD_HOSTS");
  for (const before of LIVED_AT.slice(0, -1)) assert.ok(OLD_HOSTS.includes(new URL(before).host), `${before} isn't in OLD_HOSTS: its people's groups would be left there`);
  assert.ok(!OLD_HOSTS.includes(new URL(SITE_URL).host), "never moves away from where it lives");
});

test("the app's own domain, not a platform's: the final origin before launch", () => {
  assert.doesNotMatch(new URL(SITE_URL).host, /\.(workers\.dev|pages\.dev|vercel\.app|netlify\.app|github\.io|fly\.dev|onrender\.com)$/);
  assert.equal(new URL(SITE_URL).protocol, "https:");
});

test("one Worker answers at both: the new origin is its Custom Domain, the old workers.dev address stays on", () => {
  const config = JSON.parse(readFileSync(new URL("../../wrangler.jsonc", import.meta.url), "utf8").replace(/^\s*\/\/.*$/gm, "")) as { routes?: { pattern: string; custom_domain?: boolean }[]; workers_dev?: boolean };
  assert.ok(config.routes?.some((r) => r.pattern === new URL(SITE_URL).host && r.custom_domain), "SITE_URL's host is a Custom Domain of this Worker");
  if (OLD_HOSTS.some((h) => h.endsWith(".workers.dev"))) assert.equal(config.workers_dev, true, "the old workers.dev address must keep answering");
});

test("the manifest's id, start_url and scope are paths, resolved against wherever the app lives", () => {
  for (const id of ICONS) {
    const m = webManifest(id);
    for (const key of ["id", "start_url", "scope"] as const) assert.ok(m[key].startsWith("/") && !m[key].startsWith("//"), `${id}: ${key}`);
  }
});

test("a move link carries passes, view links, pictures, settings and where the person was, all after the #", () => {
  const url = moveLink(`${TO}/`, { passes: [`${A}.tok_1`, `${B}.tok-2`], views: [`${B}.view_tok`], pics: "pics.abc", prefs: { lang: "de", icon: "matcha" }, then: "/join/x1234567#secret,with,commas", fromApp: true });
  const parsed = new URL(url);
  assert.equal(parsed.origin, TO);
  assert.equal(parsed.pathname, "/moved");
  assert.equal(parsed.search, "?app");
  assert.ok(!parsed.search.includes("tok"), "nothing secret before the #");
  assert.deepEqual(parseMove(url), { passes: [`${A}.tok_1`, `${B}.tok-2`], views: [`${B}.view_tok`], pics: "pics.abc", prefs: { lang: "de", icon: "matcha" }, then: "/join/x1234567#secret,with,commas", fromApp: true });
});

test("a move link with only the essentials", () => {
  const url = moveLink(TO, { passes: [`${A}.t`], views: [] });
  assert.equal(url, `${TO}/moved#${A}.t`);
  assert.deepEqual(parseMove(url), { passes: [`${A}.t`], views: [], fromApp: false });
});

test("reading a move link leaves out what isn't one of ours", () => {
  assert.equal(parseMove(`${TO}/transfer#${A}.t`), undefined);
  assert.equal(parseMove("not a url at all ::"), undefined);
  const odd = parseMove(`/moved#${A}.t,short.t,view.nope,prefs.%%%,then.${btoa("//evil.example/x")},then.${btoa("https://evil.example")},junk`);
  assert.deepEqual(odd, { passes: [`${A}.t`], views: [], fromApp: false });
  const prefs = parseMove(`/moved#prefs.${btoa(JSON.stringify({ lang: "es", icon: "<script>", other: "x" })).replace(/=+$/, "")}`);
  assert.deepEqual(prefs?.prefs, { lang: "es" });
});

test("the same place on the new origin keeps the path, the query and the part after the #", () => {
  assert.equal(sameOn(TO, { pathname: "/join/abcdefgh", search: "", hash: "#token" }), `${TO}/join/abcdefgh#token`);
  assert.equal(sameOn(TO, { pathname: "/transfer", search: "", hash: `#${A}.t,${B}.u` }), `${TO}/transfer#${A}.t,${B}.u`);
  assert.equal(sameOn(`${TO}/`, { pathname: "/", search: "?new=1&move-again", hash: "" }), `${TO}/?new=1`);
  assert.equal(sameOn(TO, { pathname: "/g/abc/balances", search: "", hash: "" }), `${TO}/g/abc/balances`);
});

/** Runs the head script in a stand-in page and says where it went, if anywhere. */
async function head({ host = "old.example", storage = {} as Record<string, string>, standalone = false, databases = [] as string[] | null, search = "", hash = "" } = {}) {
  let went: string | undefined;
  const store = new Map(Object.entries(storage));
  const window: Record<string, unknown> = {};
  const location = { host, pathname: "/join/abcdefgh", search, hash, replace: (url: string) => (went = url) };
  const localStorage = { getItem: (k: string) => store.get(k) ?? null, get length() { return store.size; } };
  const indexedDB = databases ? { databases: async () => databases.map((name) => ({ name })) } : {};
  const fn = new Function("window", "location", "localStorage", "indexedDB", "matchMedia", "navigator", "URLSearchParams", moveHeadScript(["old.example"], TO));
  fn(window, location, localStorage, indexedDB, () => ({ matches: standalone }), {}, URLSearchParams);
  await new Promise((r) => setTimeout(r, 0));
  return went;
}

test("the head script sends a browser on when it has nothing here, or moved already", async () => {
  assert.equal(await head({ hash: "#tok" }), `${TO}/join/abcdefgh#tok`, "a first visit, an invite link from before");
  assert.equal(await head({ storage: { [MOVED_KEY]: "{}", other: "1" }, databases: ["spaces-kit"], hash: "#tok" }), `${TO}/join/abcdefgh#tok`, "moved already");
});

test("the head script leaves the rest to the app", async () => {
  assert.equal(await head({ host: "app.example" }), undefined, "the new origin itself");
  assert.equal(await head({ databases: ["spaces-kit"] }), undefined, "the kit's database: maybe groups, the app reads them");
  assert.equal(await head({ storage: { "split.language": "de" } }), undefined, "something kept here");
  assert.equal(await head({ databases: null }), undefined, "a browser that can't list databases");
  assert.equal(await head({ standalone: true, storage: { [MOVED_KEY]: "{}" } }), undefined, "the app on a Home Screen can't be sent anywhere");
  assert.equal(await head({ storage: { [MOVED_KEY]: "{}" }, search: "?move-again" }), undefined, "asked to move again");
});
