import assert from "node:assert/strict";
import { test } from "node:test";
import { completion, remember, suggest, withAdded, type Used } from "./suggest.ts";

const NOW = Date.UTC(2026, 11, 11);
const DAY = 86_400_000;
const used = (label: string, n: number, daysAgo: number, concept?: string): Used => ({ label, n, at: NOW - daysAgo * DAY, ...(concept ? { concept } : {}) });

test("the usual ones: often and lately, three at most", () => {
  const all = [used("Groceries", 12, 2), used("Dinner", 6, 1), used("Taxi", 3, 3), used("Rossmann", 1, 120), used("Cinema", 1, 40)];
  assert.deepEqual(
    suggest(all, "", NOW).usual.map((u) => u.label),
    ["Groceries", "Dinner", "Taxi"],
  );
});

test("typing: the one you're typing first, even used once long ago, then two usual ones", () => {
  const all = [used("Groceries", 12, 2), used("Dinner", 6, 1), used("Taxi", 3, 3), used("Rossmann", 1, 120)];
  const s = suggest(all, "ros", NOW);
  assert.equal(s.complete?.label, "Rossmann");
  assert.deepEqual(
    s.usual.map((u) => u.label),
    ["Groceries", "Dinner"],
  );
});

test("a word inside the title, and one slip once there's enough typed", () => {
  const all = [used("Rewe Markt", 2, 5), used("Rossmann", 1, 10)];
  assert.equal(suggest(all, "mark", NOW).complete?.label, "Rewe Markt");
  assert.equal(suggest(all, "rosm", NOW).complete?.label, "Rossmann");
  assert.equal(suggest(all, "xyz", NOW).complete, undefined);
});

test("the title that's already there isn't offered again", () => {
  const all = [used("Dinner", 6, 1), used("Taxi", 3, 3)];
  const s = suggest(all, "dinner ", NOW);
  assert.equal(s.complete, undefined);
  assert.deepEqual(
    s.usual.map((u) => u.label),
    ["Taxi"],
  );
});

test("accents and case don't matter for matching, and the typed part is split off for the chip", () => {
  assert.equal(suggest([used("Café Kolo", 1, 1)], "cafe", NOW).complete?.label, "Café Kolo");
  assert.deepEqual(completion("Rossmann", "Ros"), ["Ros", "smann"]);
  assert.equal(completion("Rewe Markt", "mark"), undefined);
});

test("remembering: once more, newest spelling, no duplicates, a hand-picked picture kept until another is chosen", () => {
  let all = remember([], "rossmann", "soap", NOW - DAY);
  all = remember(all, " Rossmann ", undefined, NOW);
  assert.equal(all.length, 1);
  assert.deepEqual(all[0], { label: "Rossmann", n: 2, at: NOW, concept: "soap" });
  all = remember(all, "Rossmann", "shopping-bag", NOW);
  assert.equal(all[0]!.concept, "shopping-bag");
  assert.deepEqual(remember(all, "–", undefined, NOW), all);
  assert.deepEqual(remember(all, "12.50", undefined, NOW), all);
});

test("what you added in the group counts from the first time; what's remembered wins", () => {
  const all = withAdded([used("Dinner", 1, 0, "pizza")], [
    { description: "Dinner", createdAt: NOW - DAY },
    { description: "Taxi", createdAt: NOW - 2 * DAY },
    { description: "taxi", createdAt: NOW - DAY },
    { description: "–", createdAt: NOW },
  ]);
  assert.deepEqual(all, [used("Dinner", 1, 0, "pizza"), { label: "taxi", n: 2, at: NOW - DAY }]);
});
