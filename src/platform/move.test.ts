import assert from "node:assert/strict";
import { test } from "node:test";
import { OLD_HOSTS, SITE_URL } from "../../app.config.ts";
import { moveHeadScript, moveLink, parseMove, sameOn, MOVED_KEY } from "./move-link.ts";

const TO = "https://app.example";
const A = "0123456789abcdef0123456789abcdef";
const B = "fedcba9876543210fedcba9876543210";

test("the app lives at its own domain, and the old address is one it moves from", () => {
  assert.equal(SITE_URL, "https://app.opencostsplit.app");
  assert.ok(OLD_HOSTS.includes("costsplit.phil-czek.workers.dev"));
  assert.ok(!OLD_HOSTS.includes(new URL(SITE_URL).host), "never moves away from where it lives");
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
