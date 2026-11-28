// Fold, balances, settle and the picture matcher in Node. Run: pnpm perf bench
import { performance } from "node:perf_hooks";
const core = await import("../../src/core/index.ts");
const t0 = performance.now();
const objects = await import("../../src/pictures/objects.ts");
const tImport = performance.now() - t0;
const taught = await import("../../src/pictures/taught.ts");
const { groupReducer, balances, settle, totals, draftExpense, activityFeed } = core;

const hex = (n: number) => n.toString(16).padStart(32, "0");
const members = Array.from({ length: 8 }, (_, i) => hex(i + 1));
const WORDS = ["Coffee", "Kaffee", "Edeka", "Pizza abend", "Taxi", "Supermakt", "Dinner at Luigi's", "Bahn tickets", "cerveza", "Kolo coffee", "Miete", "gasolina", "Museum", "ice cream", "Kartoffelsalat", "random thing nobody knows", "piza", "restuarant", "Rewe", "Hotel"];
function ops(n: number, pending = false) {
  const out: any[] = [];
  let seq = 0;
  for (let i = 0; i < n; i++) {
    const id = hex(1000 + i);
    const r = i % 10;
    if (r === 7 && i > 10) {
      // an edit of an earlier expense
      const target = hex(1000 + i - 7 - ((i - 7) % 10 === 7 || (i - 7) % 10 === 9 ? 1 : 0));
      const body = draftExpense({ description: WORDS[i % WORDS.length]! + " edited", amount: 1234 + i, payer: members[i % 8]!, date: "2026-11-" + String(1 + (i % 28)).padStart(2, "0"), split: { mode: "equal", among: members } }, target);
      out.push({ id, kind: "expense.edit", body: { id: target, ...(body as object) }, at: 1e12 + i * 60000, author: members[i % 8], ...(pending ? {} : { seq: ++seq }) });
    } else if (r === 9) {
      out.push({ id, kind: "payment.add", body: { from: members[i % 8], to: members[(i + 3) % 8], amount: 500 + i, date: "2026-11-" + String(1 + (i % 28)).padStart(2, "0") }, at: 1e12 + i * 60000, author: members[i % 8], ...(pending ? {} : { seq: ++seq }) });
    } else {
      const body = draftExpense({ description: WORDS[i % WORDS.length]!, amount: 1000 + i * 7, payer: members[i % 8]!, date: "2026-" + String(1 + (i % 12)).padStart(2, "0") + "-" + String(1 + (i % 28)).padStart(2, "0"), split: { mode: "equal", among: members.slice(0, 2 + (i % 7)) } }, id);
      if (typeof body === "string") throw new Error(body);
      out.push({ id, kind: "expense.add", body, at: 1e12 + i * 60000, author: members[i % 8], ...(pending ? {} : { seq: ++seq }) });
    }
  }
  return out;
}
const time = (fn: () => unknown, runs = 5) => {
  const ts: number[] = [];
  let out: unknown;
  for (let i = 0; i < runs; i++) { const s = performance.now(); out = fn(); ts.push(performance.now() - s); }
  ts.sort((a, b) => a - b);
  return { ms: ts[Math.floor(runs / 2)]!, out };
};
console.log("objects.ts import (builds the word index):", tImport.toFixed(1), "ms");
for (const n of [100, 500, 1000, 2000, 5000, 10000]) {
  const log = ops(n);
  const fold = time(() => log.reduce(groupReducer.apply, groupReducer.initial), n > 2000 ? 3 : 5);
  const state = fold.out as any;
  const one = time(() => groupReducer.apply(state, { id: hex(999999), kind: "expense.add", body: log[0].body, at: 1, author: members[0], seq: n + 1 }), 20);
  const bal = time(() => balances(state), 20);
  const net = bal.out as Map<string, number>;
  const set = time(() => settle(net), 20);
  const tot = time(() => totals(state), 20);
  const feed = time(() => activityFeed(state, []), 10);
  const pics = time(() => state.expenses.map((e: any) => objects.pictureOf(e, {})), 5);
  const picks = time(() => taught.groupPicks(state.expenses), 5);
  const sort = time(() => [...state.expenses].sort((a: any, b: any) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.createdAt - a.createdAt)), 10);
  console.log(`n=${n} ops (${state.expenses.length} expenses, ${state.payments.length} payments): fold ${fold.ms.toFixed(1)} ms | +1 op ${one.ms.toFixed(3)} ms | balances ${bal.ms.toFixed(2)} | settle ${set.ms.toFixed(2)} | totals ${tot.ms.toFixed(2)} | feed ${feed.ms.toFixed(2)} | pictureOf×all ${pics.ms.toFixed(1)} | groupPicks ${picks.ms.toFixed(2)} | sort ${sort.ms.toFixed(2)}`);
}
// matcher per keystroke
const typed = ["p", "pi", "piz", "pizz", "pizza", "pizza ", "pizza a", "pizza ab", "pizza abe", "pizza aben", "pizza abend", "restuarant", "Supermakt", "zzzzqqq unknown words here", "Abendessen bei Freunden mit allen zusammen"];
for (const s of typed.slice(-5)) console.log(`match(${JSON.stringify(s)}):`, time(() => objects.match(s), 200).ms.toFixed(4), "ms");
console.log("match avg over a typed word:", (typed.reduce((a, s) => a + time(() => objects.match(s), 100).ms, 0) / typed.length).toFixed(4), "ms");
console.log("searchObjects('caf'):", time(() => objects.searchObjects("caf"), 50).ms.toFixed(3), "ms; guessesFor('Kolo coffee beans'):", time(() => objects.guessesFor("Kolo coffee beans"), 50).ms.toFixed(3), "ms");
// settle worst case: 12 people with balances (exact search), and 13 (greedy)
for (const k of [8, 10, 12, 13, 16]) {
  const m = new Map<string, number>();
  let s = 0;
  for (let i = 0; i < k - 1; i++) { const v = (i % 2 ? -1 : 1) * (1000 + i * 137); m.set(hex(i + 1), v); s += v; }
  m.set(hex(k), -s);
  console.log(`settle with ${k} people:`, time(() => settle(m), 10).ms.toFixed(2), "ms");
}
console.log("heap MB", (process.memoryUsage().heapUsed / 1e6).toFixed(0));
