// The update rules with fake time: `pnpm test`.
import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { createUpdatePolicy, freshPath, type Moment } from "./updates.ts";

const MIN = 60_000;
const AWAY = 10 * MIN;

/** A tab: visible or not, with or without an open form, sharing the other tabs' holds like the Web Lock does. */
function tab(holds: Set<object>, { visible = true } = {}) {
  const me = {};
  const page = { visible, busy: false, swapped: [] as Moment[], checks: 0 };
  const policy = createUpdatePolicy(
    {
      now: () => Date.now(),
      visible: () => page.visible,
      busy: () => page.busy,
      othersHold: async () => [...holds].some((h) => h !== me),
      hold: (on) => void (on ? holds.add(me) : holds.delete(me)),
      swap: (m) => void page.swapped.push(m),
      check: () => void page.checks++,
    },
    { awayMs: AWAY, settleMs: 15_000 },
  );
  return Object.assign(page, {
    policy,
    hide() {
      page.visible = false;
      policy.hidden();
    },
    show() {
      page.visible = true;
      policy.shown();
    },
  });
}

/** Let the promise of `othersHold` settle. */
const settle = () => new Promise<void>((resolve) => setImmediate(resolve));

function clock() {
  mock.timers.enable({ apis: ["setTimeout", "Date"], now: 1_000_000 });
  return {
    async pass(ms: number) {
      mock.timers.tick(ms);
      await settle();
    },
    async tickEvery(ms: number, step: number, fn: () => void) {
      for (let t = 0; t < ms; t += step) {
        mock.timers.tick(step);
        fn();
        await settle();
      }
    },
  };
}

test.afterEach(() => mock.timers.reset());

test("a cold start swaps an update found before the first touch", async () => {
  const time = clock();
  const a = tab(new Set());
  await time.pass(3000);
  a.policy.ready();
  await settle();
  assert.deepEqual(a.swapped, ["cold"]);
});

test("a cold start doesn't swap once someone has touched the app, or after SETTLE_MS", async () => {
  const time = clock();
  const touchedFirst = tab(new Set());
  touchedFirst.policy.touch();
  touchedFirst.policy.ready();
  await settle();
  assert.deepEqual(touchedFirst.swapped, []);

  const late = tab(new Set());
  await time.pass(20_000);
  late.policy.ready();
  await settle();
  assert.deepEqual(late.swapped, []);
});

test("a quick switch to another app and back never swaps", async () => {
  const time = clock();
  const a = tab(new Set());
  a.policy.touch();
  a.policy.ready();
  await time.pass(9 * MIN); // used for a while: the last touch long ago
  a.hide();
  await time.pass(3 * MIN); // checking the bank app
  assert.deepEqual(a.swapped, [], "not while it's hidden");
  a.show();
  await settle();
  assert.deepEqual(a.swapped, [], "not on the way back: it's exactly as it was left");
  await time.pass(MIN);
  a.policy.tick();
  await settle();
  assert.deepEqual(a.swapped, [], "and not because the last touch before leaving was long ago");
});

test("ten minutes away swaps, while hidden where timers run and on the way back where they don't", async () => {
  const time = clock();
  // A desktop tab: its timer fires while it's hidden.
  const desktop = tab(new Set());
  desktop.policy.touch();
  desktop.policy.ready();
  desktop.hide();
  await time.pass(AWAY + 1000);
  assert.deepEqual(desktop.swapped, ["away"]);

  // A phone: frozen in the background, so nothing runs until it's back.
  const phone = tab(new Set());
  phone.policy.touch();
  phone.policy.ready();
  phone.hide();
  mock.timers.setTime(Date.now() + 11 * MIN);
  phone.show();
  await settle();
  assert.deepEqual(phone.swapped, ["back"], "back after the cooldown counts as a fresh start");
});

test("back after the cooldown with nothing waiting: look for one, and swap it if it comes before the first touch", async () => {
  const time = clock();
  const a = tab(new Set());
  a.policy.touch();
  a.hide();
  mock.timers.setTime(Date.now() + 30 * MIN);
  a.show();
  assert.equal(a.checks, 1);
  await time.pass(2000);
  a.policy.ready();
  await settle();
  assert.deepEqual(a.swapped, ["back"]);
});

test("data-busy blocks every moment", async () => {
  const time = clock();
  const a = tab(new Set());
  a.busy = true; // the join screen, opened from a link
  await time.pass(1000);
  a.policy.ready();
  await settle();
  assert.deepEqual(a.swapped, [], "not at a cold start");
  a.hide();
  await time.pass(AWAY + 1000);
  assert.deepEqual(a.swapped, [], "not hidden for the cooldown");
  a.show();
  await settle();
  assert.deepEqual(a.swapped, [], "not on the way back");
  await time.tickEvery(AWAY + MIN, 5000, () => a.policy.tick());
  assert.deepEqual(a.swapped, [], "not idle on screen");
  a.busy = false; // the form is closed (with a touch)
  a.policy.touch();
  await time.tickEvery(AWAY + MIN, 5000, () => a.policy.tick());
  assert.deepEqual(a.swapped, ["idle"], "then at the next safe moment");
});

test("a second tab with an open form blocks the swap", async () => {
  const time = clock();
  const holds = new Set<object>();
  const a = tab(holds);
  const b = tab(holds);
  b.busy = true; // the expense form is open in the other window
  b.policy.tick();
  a.policy.ready();
  b.policy.ready();
  await settle();
  assert.deepEqual([a.swapped, b.swapped], [[], []], "a cold start in one tab doesn't reload the other's form");
  a.hide();
  await time.pass(AWAY + 1000);
  assert.deepEqual(a.swapped, [], "nor does an hour in the background");
  b.busy = false;
  b.policy.touch(); // Save
  b.hide();
  await time.pass(AWAY + 1000);
  assert.equal(a.swapped.length + b.swapped.length, 1, "once both are safe, one of them swaps");
});

test("a second tab someone is using blocks the swap too", async () => {
  const time = clock();
  const holds = new Set<object>();
  const a = tab(holds);
  const b = tab(holds);
  a.policy.touch();
  b.policy.touch();
  a.policy.ready();
  b.policy.ready();
  a.hide();
  // b is on screen and used every few minutes; a sits in the background for an hour.
  for (let i = 0; i < 12; i++) {
    await time.pass(5 * MIN);
    b.policy.touch();
    b.policy.tick();
  }
  assert.deepEqual([a.swapped, b.swapped], [[], []]);
});

test("the desktop tab that stays open for days: swapped once it has sat untouched for the cooldown", async () => {
  const time = clock();
  const a = tab(new Set());
  a.policy.touch();
  a.policy.ready();
  // Glanced at and clicked every few minutes all day: never.
  for (let i = 0; i < 100; i++) {
    await time.pass(4 * MIN);
    a.policy.touch();
    a.policy.tick();
  }
  assert.deepEqual(a.swapped, []);
  // Then left alone (lunch, a meeting, the night): swapped behind the handover.
  await time.tickEvery(AWAY + 5000, 5000, () => a.policy.tick());
  assert.deepEqual(a.swapped, ["idle"]);
});

test("a refused swap waits for the next safe moment", async () => {
  const time = clock();
  const a = tab(new Set());
  a.policy.ready();
  await settle();
  assert.deepEqual(a.swapped, ["cold"]);
  a.policy.reset();
  a.policy.touch();
  await time.pass(MIN);
  a.policy.tick();
  await settle();
  assert.deepEqual(a.swapped, ["cold"], "not straight away");
  await time.tickEvery(AWAY, 5000, () => a.policy.tick());
  assert.deepEqual(a.swapped, ["cold", "idle"]);
});

test("the fresh app opens on the same group, on its first tab", () => {
  const at = (pathname: string, search = "", hash = "") => freshPath({ pathname, search, hash });
  assert.equal(at("/g/abc123def/balances"), "/g/abc123def");
  assert.equal(at("/g/abc123def/people"), "/g/abc123def");
  assert.equal(at("/g/abc123def/pay", "?from=a&to=b"), "/g/abc123def");
  assert.equal(at("/settings"), "/");
  assert.equal(at("/", "?new=1"), "/");
  assert.equal(at("/transfer", "", "#x.y"), "/transfer#x.y");
});
