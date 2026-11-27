import assert from "node:assert/strict";
import { test } from "node:test";
import { pictureOf } from "./objects.ts";
import { createTaught, groupPicks, keyFor, learn, merge, ruleFor, rulesFromLink, rulesToLink, type Backend, type Rule, type Saved } from "./taught.ts";

/** IndexedDB as the tests see it: a record that outlives the app that wrote it. */
function disk(initial?: unknown) {
  let kept = initial as Saved | undefined;
  const backend: Backend = { read: async () => (kept ? structuredClone(kept) : undefined), write: async (s) => void (kept = structuredClone(s)) };
  return { backend, peek: () => kept };
}
const shown = (taught: ReturnType<typeof createTaught>, description: string, extra: { icon?: string; group?: Map<string, string> } = {}) =>
  pictureOf({ id: `e-${description}`, icon: extra.icon, description }, { taught: taught.conceptFor, group: extra.group });

test("Kolo: pick the coffee once, and every way of writing it is coffee from then on", async () => {
  const { backend } = disk();
  const taught = createTaught(backend);
  await taught.ready;
  // Before: nothing the tables know, so the neutral picture.
  assert.equal(shown(taught, "Kolo").concept, "receipt");
  await taught.pick("Kolo", "coffee");
  for (const d of ["Kolo", "kolo", "KOLO", "kolo coffee", "Kolo Kaffee", "Kolo, Sonntag", "Café Kolo", "Kollo", "Kolo 12.50", "kolo with Anna"]) assert.equal(shown(taught, d).concept, "coffee", d);
  assert.equal(shown(taught, "Kolo").why, "taught");
  // Only Kolo: words near it aren't.
  for (const d of ["Kola", "Polo", "Kilo", "Koloss"]) assert.notEqual(shown(taught, d).why, "taught", d);
  // Settings shows it as it was written.
  assert.deepEqual(
    taught.get().rules.map(({ key, label, concept }) => ({ key, label, concept })),
    [{ key: "kolo", label: "Kolo", concept: "coffee" }],
  );
});

test("a rule is the distinctive words, not the whole description", () => {
  assert.deepEqual(keyFor("Kolo coffee"), { key: "kolo", label: "Kolo" });
  assert.deepEqual(keyFor("Café Kolo"), { key: "kolo", label: "Kolo" });
  assert.deepEqual(keyFor("Kolo, Sonntag"), { key: "kolo", label: "Kolo" });
  assert.deepEqual(keyFor("Zur Linde"), { key: "zur linde", label: "Zur Linde" });
  assert.deepEqual(keyFor("Bar Pinocho with Anna"), { key: "pinocho", label: "Pinocho" });
  // A brand is a name too.
  assert.deepEqual(keyFor("Edeka Einkauf"), { key: "edeka", label: "Edeka" });
  // No name: a pizza picked for one dinner isn't every dinner from now on. Nor anything to go on.
  for (const d of ["Dinner", "Pizza", "Kaffee und Kuchen", "", "–", "12.50", "Anna", "Montag"]) assert.equal(keyFor(d), undefined, d);
});

test("forgiving like the rest: case, accents, one slip in a word of five letters or more", () => {
  const rules: Rule[] = [{ key: "muhle", label: "Mühle", concept: "bakery", at: 1 }];
  for (const d of ["Mühle", "MUHLE", "Muehle", "die muhle", "Mühel"]) assert.equal(ruleFor(d, rules)?.concept, "bakery", d);
  const short: Rule[] = [{ key: "kolo", label: "Kolo", concept: "coffee", at: 1 }];
  // Four letters: as written, or a letter doubled ("Kollo"); not any slip ("Kola").
  assert.equal(ruleFor("Kollo", short)?.concept, "coffee");
  assert.equal(ruleFor("Kola", short), undefined);
});

test("precedence: your rules, then the group's picks, then brands, words and the receipt", async () => {
  const taught = createTaught(disk().backend);
  await taught.ready;
  await taught.pick("Edeka", "bakery");
  const group = new Map([["edeka", "fruit"], ["luigi", "pizza"]]);
  // Your rule beats the group, which beats the brand table.
  assert.deepEqual([shown(taught, "Edeka", { group }).concept, shown(taught, "Edeka", { group }).why], ["bakery", "taught"]);
  assert.deepEqual([shown(taught, "Luigi", { group }).concept, shown(taught, "Luigi", { group }).why], ["pizza", "group"]);
  assert.equal(shown(taught, "Lidl").why, "brand");
  // A picture picked on the expense itself beats them all.
  assert.equal(shown(taught, "Edeka", { group, icon: "wine" }).concept, "wine");
  // The longer rule wins: "kolo westend" over "kolo".
  await taught.pick("Kolo", "coffee");
  await taught.pick("Kolo Westend", "bakery");
  assert.equal(shown(taught, "Kolo").concept, "coffee");
  assert.equal(shown(taught, "kolo westend, Sunday").concept, "bakery");
  // ("Kolo Bakery" is still Kolo: a word the tables know isn't what makes the name.)
  assert.equal(keyFor("Kolo Bakery")?.key, "kolo");
});

test("a new pick for the same name replaces the rule; picking what the words say forgets it", async () => {
  const taught = createTaught(disk().backend);
  await taught.ready;
  await taught.pick("Kolo", "coffee");
  await taught.pick("kolo", "bakery");
  assert.deepEqual(taught.get().rules.map((r) => `${r.key} ${r.concept}`), ["kolo bakery"]);
  assert.equal(shown(taught, "Kolo coffee").concept, "bakery");
  // "Lidl" taught as bakery (its bakery counter), then groceries again: the rule is gone, not a rule to groceries.
  await taught.pick("Lidl", "bakery");
  assert.equal(shown(taught, "Lidl").concept, "bakery");
  await taught.pick("lidl", "groceries");
  assert.deepEqual(taught.get().rules.map((r) => r.key), ["kolo"]);
  assert.equal(shown(taught, "Lidl").why, "brand");
  // A pick for a plain word teaches nothing on the device; it's still among the recent ones.
  await taught.pick("Dinner", "pizza");
  assert.equal(shown(taught, "Dinner").concept, "restaurant-meal");
  // Recently picked, newest first, once each.
  assert.deepEqual(taught.get().recent, ["pizza", "groceries", "bakery", "coffee"]);
  assert.deepEqual(learn([], "–", "coffee"), []);
});

test("a rule removed (Settings → Your pictures) is gone, and the name goes back to the receipt", async () => {
  const { backend, peek } = disk();
  const taught = createTaught(backend);
  await taught.ready;
  await taught.pick("Kolo", "coffee");
  await taught.remove("kolo");
  assert.equal(shown(taught, "Kolo").concept, "receipt");
  assert.deepEqual(peek()?.rules, []);
});

test("survives a reload, and an update: what's on disk is read by the next version", async () => {
  const { backend, peek } = disk();
  const first = createTaught(backend);
  await first.ready;
  await first.pick("Kolo", "coffee");
  // The page is closed and opened again: a new app, the same storage.
  const again = createTaught(backend);
  await again.ready;
  assert.equal(shown(again, "kolo coffee").concept, "coffee");
  // A record written by this version, as a later one finds it, with a concept a later set may not have.
  const older = { v: 1, rules: [{ key: "kolo", label: "Kolo", concept: "coffee", at: 5 }, { key: "x", label: "X", concept: "gone-since", at: 6 }], recent: ["coffee"] };
  const updated = createTaught(disk(older).backend);
  await updated.ready;
  assert.deepEqual(updated.get().rules.map((r) => r.key), ["kolo"]);
  // A pick made in the moment before the disk was read isn't lost.
  const slow: Backend = { read: () => new Promise((r) => setTimeout(() => r(structuredClone(peek())), 20)), write: backend.write };
  const racing = createTaught(slow);
  await racing.pick("Zur Linde", "beer");
  await racing.ready;
  assert.deepEqual(racing.get().rules.map((r) => r.key).sort(), ["kolo", "zur linde"]);
});

test("works with no network at all: nothing here asks for one", async () => {
  const fetched: string[] = [];
  const real = globalThis.fetch;
  globalThis.fetch = (async (url: string) => (fetched.push(String(url)), Promise.reject(new Error("offline")))) as typeof fetch;
  try {
    const taught = createTaught(disk().backend);
    await taught.ready;
    await taught.pick("Kolo", "coffee");
    assert.equal(shown(taught, "Kollo").concept, "coffee");
    assert.deepEqual(fetched, []);
  } finally {
    globalThis.fetch = real;
  }
});

test("the group learns from its own log: the latest hand pick for a name", () => {
  const picks = groupPicks([
    { description: "Kolo", icon: "coffee", createdAt: 1 },
    { description: "kolo ", icon: "hot-beverage", createdAt: 2 },
    { description: "Zur Linde", icon: "beer", createdAt: 3 },
    { description: "Zur Linde", icon: "wine", createdAt: 1, editedAt: 4 },
    { description: "Kolo", createdAt: 9 },
    { description: "Luigi", icon: "not-a-concept", createdAt: 5 },
  ]);
  assert.deepEqual([...picks], [["kolo", "coffee"], ["zur linde", "wine"]]);
  // The next expense of that name in the group gets it, on every member's device.
  assert.equal(pictureOf({ id: "n1", description: "KOLO" }, { group: picks }).concept, "coffee");
});

test("moving to another device: the rules go along in the transfer link, and the kit ignores them", () => {
  const rules: Rule[] = [
    { key: "kolo", label: "Kolo", concept: "coffee", at: 10 },
    { key: "muhle", label: "Mühle", concept: "bakery", at: 20 },
  ];
  const part = rulesToLink(rules)!;
  assert.match(part, /^pics\.[A-Za-z0-9_-]+$/);
  // The kit takes passes of an 8+ character id and a token; this part is neither.
  assert.doesNotMatch(part, /^[A-Za-z0-9_-]{8,64}\.[A-Za-z0-9_-]+$/);
  const back = rulesFromLink(`#abcdefgh12.token1,${part}`);
  assert.deepEqual(back.map((r) => `${r.key} ${r.label} ${r.concept} ${r.at}`).sort(), ["kolo Kolo coffee 10", "muhle Mühle bakery 20"]);
  assert.deepEqual(rulesFromLink("#abcdefgh12.token1"), []);
  assert.deepEqual(rulesFromLink("#pics.%%%"), []);
  // On the other device, the newer pick for the same words wins.
  const there: Rule[] = [{ key: "kolo", label: "kolo", concept: "tea", at: 15 }];
  assert.deepEqual(merge(there, back).map((r) => `${r.key} ${r.concept}`).sort(), ["kolo tea", "muhle bakery"]);
});
