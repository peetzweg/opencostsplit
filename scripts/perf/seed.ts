// Writes $TMPDIR/costsplit-perf/seed.json (the review's four groups) and seed-sizes.json (one group each of 200, 1,000,
// 3,000 and 5,000 entries): spaces and ops in the kit's IndexedDB shape, for measure.mjs to put in the page.
import { mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const OUT = join(tmpdir(), "costsplit-perf");
const core = await import("../../src/core/index.ts");
const { draftExpense } = core;
const hex = (n: number) => n.toString(16).padStart(32, "0");
const NAMES = ["Phil", "Anna Maria", "Bob", "Carla", "Dana", "Emil", "Frieda", "Gustavo"];
const WORDS = ["Coffee", "Kaffee", "Edeka", "Pizza Abend", "Taxi", "Supermarkt", "Dinner at Luigi's", "Bahn Tickets", "Cerveza", "Kolo coffee", "Miete", "Gasolina", "Museum", "Ice cream", "Kartoffelsalat", "Stuff for the flat", "Rewe", "Hotel", "Bäckerei", "Wine", "Frühstück", "Parking", "Ferry", "Sushi", "Pharmacy", "Geschenk für Oma", "Kino", "Burger King", "Tapas", "Camping"];
let spaceN = 0;
function make(title: string, n: number, { shared, people }: { shared: boolean; people: number }) {
  const sid = hex(0xabc000 + ++spaceN);
  const base = sid.slice(0, 8);
  const mid = (i: number) => (base + hex(i + 1)).slice(0, 32);
  const members = Array.from({ length: people }, (_, i) => mid(i));
  const ops: any[] = [];
  let seq = 0, nn = spaceN * 1_000_000;
  const start = Date.UTC(2026, 3, 1);
  const stamp = (i: number) => (shared ? { seq: ++seq, pending: 0 } : { pending: 1, n: ++nn });
  const day = (i: number) => new Date(start + Math.floor((i / n) * 240) * 86400000).toISOString().slice(0, 10);
  if (!shared) for (let i = 1; i < people; i++) ops.push({ spaceId: sid, id: members[i], kind: "member.add", body: { name: NAMES[i] }, at: start, author: members[0], pending: 1, n: ++nn });
  const expenseIds: string[] = [];
  for (let i = 0; i < n; i++) {
    const id = (base + "e" + hex(i)).slice(-32).replace(/^./, "e");
    const at = start + Math.floor((i / n) * 240 * 86400000) + (i % 50) * 60000;
    const author = members[i % people]!;
    if (i % 10 === 9) ops.push({ spaceId: sid, id, kind: "payment.add", body: { from: members[i % people], to: members[(i + 3) % people], amount: 500 + (i % 97) * 10, date: day(i) }, at, author, ...stamp(i) });
    else if (i % 10 === 7 && expenseIds.length > 5) {
      const target = expenseIds[expenseIds.length - 3]!;
      const body = draftExpense({ description: WORDS[(i * 7) % WORDS.length]! + " (2)", amount: 1500 + (i % 211) * 13, payer: members[i % people]!, date: day(i), split: { mode: "equal", among: members } }, target);
      ops.push({ spaceId: sid, id, kind: "expense.edit", body: { id: target, ...(body as object) }, at, author, ...stamp(i) });
    } else {
      const among = members.filter((_, k) => k === i % people || (i + k) % 3 !== 0);
      const body = draftExpense({ description: WORDS[(i * 7 + (i % 3)) % WORDS.length]!, amount: 300 + (i % 400) * 17, payer: members[i % people]!, date: day(i), split: { mode: "equal", among } }, id);
      if (typeof body === "string") throw new Error(body);
      ops.push({ spaceId: sid, id, kind: "expense.add", body, at, author, ...stamp(i) });
      expenseIds.push(id);
    }
  }
  const space = { id: sid, title, info: { currency: "EUR" }, shared, role: "owner", me: members[0], key: "k".repeat(43), name: NAMES[0], createdAt: start + spaceN,
    ...(shared ? { members: members.map((id, i) => ({ id, name: NAMES[i], role: i ? "editor" : "owner", status: "active", joinedAt: start + i })) } : {}) };
  return { space, ops };
}
const groups = [make("Small trip", 20, { shared: true, people: 4 }), make("Shared 1000", 1000, { shared: true, people: 8 }), make("Local 1000", 1000, { shared: false, people: 4 }), make("Shared 3000", 3000, { shared: true, people: 8 })];
mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, "seed.json"), JSON.stringify(groups));
for (const g of groups) console.log(g.space.title, g.space.id, g.ops.length, "ops");
// One shared group per size, for measure.mjs sizes and churn <size>: each opened in a page of its own.
const SIZES = [200, 1000, 3000, 5000];
const sized = SIZES.map((n) => make(`Size ${n}`, n, { shared: true, people: 8 }));
writeFileSync(join(OUT, "seed-sizes.json"), JSON.stringify(sized));
for (const g of sized) console.log(g.space.title, g.space.id, g.ops.length, "ops");
