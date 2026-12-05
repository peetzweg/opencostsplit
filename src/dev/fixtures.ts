// Development only (never in a production build: main.tsx imports it behind `import.meta.env.DEV`).
//
// Groups made of worst-case data, to look at the screens with what real people type instead of the kind data
// they were designed with ("break-ui", 2026-12-05). Each one is an ordinary group on this device, made with
// the same ops the app sends (member.add, expense.add, payment.add), so the data enters where real data does
// and nothing in a component is special-cased. Values are realistic, or the protocol's own limits: names 40
// code points (the kit's `cleanName`), group titles 120, descriptions 140 (`MAX_DESCRIPTION`), amounts up to
// 100 000 000 000 minor units (`MAX_AMOUNT`).
import { createLocalSpace, openSpace } from "@peetzweg/spaces-kit/client";
import { draftExpense, groupReducer, today } from "../core/index.ts";

export const FIXTURES = ["demo", "worst", "empty", "one", "huge"] as const;
export type Fixture = (typeof FIXTURES)[number];

type Plan = {
  title: string;
  me: string;
  currency: string;
  people: string[];
  /** [description, amount in minor units, payer (index into me + people, 0 is me), days ago, who's in (indexes; all if left out)] */
  expenses: [string, number, number, number, number[]?][];
  payments?: [number, number, number][];
};

const daysAgo = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const PLANS: Record<Fixture, () => Plan> = {
  demo: () => ({
    title: "Lisbon trip",
    me: "Anna",
    currency: "EUR",
    people: ["Ben", "Cleo"],
    expenses: [
      ["Dinner", 9000, 0, 0],
      ["Taxi", 2400, 1, 1],
      ["Groceries", 4650, 2, 2],
    ],
  }),
  worst: () => ({
    // 120 code points: the title field's limit.
    title: "Wiśniewska-Kowalczyk family reunion in Kraków, Zakopane & the Tatra mountains, summer 2026 🏔️ (with all the cousins too)",
    // 40 code points: a name's limit, as cleaned by the kit.
    me: "Aleksandra Wiśniewska-Kowalczyk-Zielińsk",
    currency: "EUR",
    people: [
      "Bartholomew Fitzgerald-Montgomery III",
      "Jo",
      "J",
      "黄晓明",
      "محمد عبد الله",
      "🌸 Mia",
      "Nguyễn Thị Ánh Tuyết",
      "Maximiliano",
      "Aleksandra Nowak",
      "Ng",
      "Bartholomew Fitzgerald",
    ],
    expenses: [
      // 140 code points: a description's limit.
      ["Airbnb deposit for the mountain cabin near Zakopane: refundable, minus the cleaning fee, split per night stayed, see the WhatsApp thread!!!!", 1234567, 0, 0],
      ["Bergbahnfahrkartenvorverkaufsgebühr", 100000000000, 1, 0],
      ["🍕🍺", 1, 2, 1, [2]],
      ["x", 999999, 3, 2, [0, 3]],
      ["Taxi to the airport (Kraków Balice → Zakopane, 2 cars)", 10000, 4, 3],
      ["Pierogi", 333, 5, 4, [0, 5, 6]],
      ["Ski passes", 4815162342, 6, 9],
      ["Groceries", 4650, 7, 31],
      ["Dinner", 9001, 8, 400],
    ],
    payments: [
      [1, 0, 50000],
      [3, 2, 1],
    ],
  }),
  empty: () => ({ title: "Flat", me: "Anna", currency: "EUR", people: [], expenses: [] }),
  one: () => ({ title: "Lunch", me: "Anna", currency: "EUR", people: ["Ben"], expenses: [["Lunch", 2400, 0, 0]] }),
  huge: () => {
    const people = Array.from({ length: 39 }, (_, i) => `Person ${i + 2}`);
    const words = ["Dinner", "Taxi", "Groceries", "Coffee", "Train tickets", "Museum", "Pizza", "Beer", "Hotel", "Petrol"];
    return {
      title: "Year in the shared flat",
      me: "Anna",
      currency: "EUR",
      people,
      expenses: Array.from({ length: 1000 }, (_, i) => [`${words[i % words.length]} ${Math.floor(i / words.length) + 1}`, 500 + ((i * 7919) % 20000), i % 40, Math.floor(i / 3)] as Plan["expenses"][number]),
    };
  },
};

const KEY = "dev.fixtures";
const made = (): Partial<Record<Fixture, string>> => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "{}");
  } catch {
    return {};
  }
};

/** The group for this fixture on this device: made the first time it's asked for. */
export async function fixtureGroup(name: Fixture): Promise<string> {
  const known = made()[name];
  if (known) {
    const client = openSpace(known, groupReducer);
    if (await client.opened(2000)) return known;
  }
  const plan = PLANS[name]();
  const space = await createLocalSpace(plan.title, { info: { currency: plan.currency }, name: plan.me });
  const client = openSpace(space.id, groupReducer);
  await client.opened(5000);
  const ids = [space.me!];
  for (const person of plan.people) ids.push(await client.dispatch("member.add", { name: person }));
  for (const [i, [description, amount, payer, ago, among]] of plan.expenses.entries()) {
    const id = `fixture-${name}-${i}-${Math.random().toString(36).slice(2, 10)}`;
    const body = draftExpense({ description, amount, payer: ids[payer % ids.length]!, date: ago === 0 ? today() : daysAgo(ago), split: { mode: "equal", among: (among ?? ids.map((_, k) => k)).map((k) => ids[k]!) } }, id);
    if (typeof body !== "string") await client.dispatch("expense.add", body, { id });
  }
  for (const [from, to, amount] of plan.payments ?? []) await client.dispatch("payment.add", { from: ids[from], to: ids[to], amount, date: today() });
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...made(), [name]: space.id }));
  } catch {
    // Made again next time.
  }
  return space.id;
}
