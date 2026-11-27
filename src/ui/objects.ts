import { ART } from "./objects.art";
import { BRANDS } from "./objects.brands";
import { CONCEPTS } from "./objects.concepts";
import { NOT_THESE, NOT_THESE_AS_WRITTEN, WORDS } from "./objects.words";

/**
 * The objects that stand for expenses: our own 3D set (notes/objects-v1, `pnpm objects`), the one place
 * the app has colour. An expense shows the concept its description points to ("coffee"), unless someone
 * chose another, in one of that concept's variants (two espressos, two cappuccinos, …).
 *
 * A concept with no art of its own yet shows the Fluent emoji it had before (objects.art.ts lists them).
 */
export interface Concept {
  id: string;
  /** English, German, Spanish. */
  names: readonly [string, string, string];
  /** Our art's variants; empty while it's still on Fluent. */
  variants: readonly number[];
  /** The Fluent picture it shows until then. */
  fluent?: string;
}

/** The concepts that have a picture, in the table's order: what the picker offers. */
export const CONCEPT_LIST: Concept[] = CONCEPTS.flatMap(([id, legacy, fluent, en, de, es]) => {
  const variants = ART[id] ?? [];
  const old = fluent || legacy.split(" ")[0] || undefined;
  return variants.length || old ? [{ id, names: [en, de, es] as const, variants, ...(variants.length ? {} : { fluent: old }) }] : [];
});
const byId = new Map(CONCEPT_LIST.map((c) => [c.id, c]));
/** Fluent ids stored by expenses made before our own set: each is one concept now. */
const LEGACY = new Map(CONCEPTS.flatMap(([id, legacy]) => legacy.split(" ").filter(Boolean).map((old) => [old, id] as const)));
// (A 🎫 picked by hand was a ticket to something, not a train.)
LEGACY.set("ticket", "event-tickets");

/** Unknown, or not clear: the neutral picture. Its variants (a receipt, a till slip, a stack of notes, …) tell different places apart. */
export const DEFAULT_OBJECT = "receipt";
export const PAYMENT_OBJECT = "cash";

/** The concept an id stands for: a concept, or an old Fluent id. Undefined if this build has no picture for it. */
export function conceptOf(id: string | undefined): string | undefined {
  if (!id) return;
  const concept = byId.has(id) ? id : LEGACY.get(id);
  return concept && byId.has(concept) ? concept : undefined;
}
export const conceptName = (id: string, language: 0 | 1 | 2 = 0) => byId.get(id)?.names[language] ?? id;

/** One picture: a concept in one of its variants. `variant` is 0 for a concept still on Fluent. */
export interface Picture {
  concept: string;
  variant: number;
}

/** Same seed, same variant: an expense id (generic words), or a normalised description (names). */
export function variantOf(concept: string, seed: string): number {
  const variants = byId.get(concept)?.variants ?? [];
  if (!variants.length) return 0;
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return variants[(h >>> 0) % variants.length]!;
}

/** The file for a picture: 128 px for lists and the picker, 256 px for the big one. */
export function objectUrl({ concept, variant }: Picture, px: 128 | 256 = 128) {
  const c = byId.get(concept) ?? byId.get(DEFAULT_OBJECT)!;
  if (!c.variants.length) return `/objects/${c.fluent}.webp`;
  const n = c.variants.includes(variant) ? variant : c.variants[0]!;
  return `/objects/v1/${c.id}--${n}.${px}.webp`;
}

/**
 * Matching a description to a concept. People type fast, in three languages, with typos, and stop
 * half-way through a word; the picture should turn up anyway. And when it isn't clear what they mean,
 * the receipt stays: a wrong picture is worse than the neutral one.
 *
 * All of it happens here, on the device, from the tables in `objects.brands.ts` and `objects.words.ts`:
 *
 * 1. Fold: lower case, accents and umlauts away ("Döner", "Doener" and "Doner" are one word), ß as ss.
 * 2. A brand or shop anywhere, as written ("Edeka", "Burger King"): the shop says more than the words.
 * 3. Word by word, left to right, the first that is known wins: as it stands or in a phrase ("ice
 *    cream"), in the plural or with an ending (-s, -es, -en, -n, -e), or as the head or the start of a
 *    German compound ("Kartoffelsalat", "Pizzaabend").
 * 4. Nothing known: the word still being typed, if what's there can only become one picture ("piz").
 * 5. Still nothing: a word that is one slip away from a known one of five letters or more, two for
 *    nine or more ("piza", "restuarant", "Supermakt"), if only one picture is that close.
 *
 * What you taught it, and what the group picked by hand, come before all of this (`pictureOf`).
 */
export const fold = (text: string) =>
  text
    .toLowerCase()
    .replace(/ß/g, "ss")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
export const tokens = (text: string) => text.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
/** A description as a name: case, accents, spaces and punctuation don't count. "Kolo " is "kolo". */
export const normalize = (description: string) => tokens(fold(description)).join(" ");
/** A table word as people may write it: "döner" is typed "doner" or "doener". */
function spellings(word: string): string[] {
  const plain = fold(word);
  const digraphs = fold(word.toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue"));
  return plain === digraphs ? [plain] : [plain, digraphs];
}

type Source = "brand" | "word";
interface Index {
  /** A word or phrase, folded, to its concept. */
  known: Map<string, string>;
  /** Words that also start, or end, a compound. */
  heads: [string, string][];
  tails: [string, string][];
  /** Words that only count in capitals: "ICE", the train; "BP", the petrol station. */
  shouted: Map<string, string>;
}
/** Single words by first letter, for the half-typed and the misspelt: brands and words together. */
const byLetter = new Map<string, [word: string, id: string, from: Source][]>();
/** Every way of writing each concept's words and names, for the picker's search. */
const said = new Map<string, string[]>();

function index(rows: readonly (readonly [string, ...string[]])[], from: Source): Index {
  const ix: Index = { known: new Map(), heads: [], tails: [], shouted: new Map() };
  for (const [id, ...languages] of rows) {
    if (!byId.has(id)) continue;
    for (const entry of languages.join(",").split(",")) {
      const raw = entry.trim();
      if (!raw) continue;
      const word = raw.replace(/^~/, "").replace(/^\*|\*$/g, "");
      if (/^[A-Z0-9]+$/.test(word) && word.length > 1) {
        ix.shouted.set(word, id);
        continue;
      }
      for (const spelling of spellings(word)) {
        const key = tokens(spelling).join(" ");
        (said.get(id) ?? said.set(id, []).get(id)!).push(key);
        if (raw.endsWith("*")) ix.heads.push([key, id]);
        if (raw.startsWith("*")) ix.tails.push([key, id]);
        if (raw.startsWith("~") || ix.known.has(key)) continue;
        ix.known.set(key, id);
        if (!key.includes(" ")) (byLetter.get(key[0]!) ?? byLetter.set(key[0]!, []).get(key[0]!)!).push([key, id, from]);
      }
    }
  }
  // The longest first: "haushalt" before "haus".
  ix.heads.sort((a, b) => b[0].length - a[0].length);
  ix.tails.sort((a, b) => b[0].length - a[0].length);
  return ix;
}
const brands = index(BRANDS, "brand");
const words = index(WORDS, "word");
for (const c of CONCEPT_LIST) (said.get(c.id) ?? said.set(c.id, []).get(c.id)!).push(...c.names.map(normalize));

const list = (text: string) => new Set(text.split(",").map((w) => w.trim()));
const ignored = new Set([...list(NOT_THESE)].map(fold));
const ignoredAsWritten = list(NOT_THESE_AS_WRITTEN);

/** Endings a word may carry: plurals and cases in the three languages. A bare -s may leave three letters ("pubs"); the others four ("care" is not a car). */
const ENDINGS: [string, number][] = [["s", 3], ["e", 4], ["n", 4], ["es", 4], ["en", 4]];
/** A compound is a known word and at least this much more: "Eistee" is listed, "Eisen" is not ice cream. */
const REST = 4;

function wordAt(word: string): string | undefined {
  const exact = words.known.get(word);
  if (exact) return exact;
  for (const [ending, least] of ENDINGS) {
    if (!word.endsWith(ending) || word.length - ending.length < least) continue;
    const stem = words.known.get(word.slice(0, -ending.length));
    if (stem) return stem;
  }
  // In German the last part says what a thing is ("Kartoffelsalat" is a salad), the first what it's about ("Pizzaabend").
  for (const [tail, id] of words.tails) if (word.length - tail.length >= 3 && word.endsWith(tail)) return id;
  for (const [head, id] of words.heads) if (word.length - head.length >= REST && word.startsWith(head)) return id;
}

/** How many slips apart two words are (a letter missing, extra, wrong, or two swapped), if no more than `most`. */
export function slips(a: string, b: string, most: number): number {
  if (Math.abs(a.length - b.length) > most) return most + 1;
  let before: number[] = [];
  let row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    let least = i;
    for (let j = 1; j <= b.length; j++) {
      let d = Math.min(row[j]! + 1, next[j - 1]! + 1, row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d = Math.min(d, before[j - 2]! + 1);
      next[j] = d;
      if (d < least) least = d;
    }
    if (least > most) return most + 1;
    before = row;
    row = next;
  }
  return row[b.length]!;
}

type Found = [id: string, from: Source];
/** The one concept every candidate agrees on, or none. A name if every candidate was one. */
function agreed(found: Found[]): Found | undefined {
  const ids = new Set(found.map(([id]) => id));
  if (ids.size !== 1) return;
  return [found[0]![0], found.every(([, from]) => from === "brand") ? "brand" : "word"];
}

/**
 * Half a word: what it can still become, if every way of finishing it is the same picture. Three
 * letters are enough when a short word is among them ("piz"), four for any. `null`: it could become
 * several things, so it's unfinished, not misspelt.
 */
function halfTyped(word: string): Found | null | undefined {
  if (word.length < 3) return;
  const could = (byLetter.get(word[0]!) ?? []).filter(([w]) => w.length > word.length && w.startsWith(word));
  if (!could.length || (word.length < 4 && !could.some(([w]) => w.length <= 5))) return;
  return agreed(could.map(([, id, from]) => [id, from])) ?? null;
}

/** `word` is `full` with one of its double letters typed once. */
export const doubled = (word: string, full: string) => full.length === word.length + 1 && [...full].some((c, i) => c === full[i + 1] && full.slice(0, i) + full.slice(i + 1) === word);

/** A slip of the finger: the closest known word, if it's close and only one picture is that close. */
function misspelt(word: string): Found | undefined {
  if (word.length < 4) return;
  let best = 3;
  let found: Found[] = [];
  for (const [w, id, from] of byLetter.get(word[0]!) ?? []) {
    if (w.length < 5) continue;
    const most = Math.min(w.length >= 9 ? 2 : 1, best);
    const d = slips(word, w, most);
    if (d > most || d === 0) continue;
    // Four letters are too few to guess from, except the commonest slip of all: a double letter typed once ("piza").
    if (word.length < 5 && !doubled(word, w)) continue;
    if (d < best) [best, found] = [d, []];
    found.push([id, from]);
  }
  return agreed(found);
}

/** How a description was matched: a brand or shop, an ordinary word, or nothing (the receipt). */
export interface Match {
  concept: string;
  from: Source | "none";
}

/** The concept a description points to by the tables alone, and how. */
export function match(description: string): Match {
  const written = tokens(description.replace(/ß/g, "ss"));
  if (!written.length) return { concept: DEFAULT_OBJECT, from: "none" };
  const folded = written.map(fold);
  // "Über" at the start is the taxi, with the umlaut the phone put there; anywhere else it's the German word.
  const skip = folded.map((w, i) => ignored.has(w) || (written[i]!.toLowerCase() === "über" ? i > 0 : ignoredAsWritten.has(written[i]!.toLowerCase())));
  const phrase = (ix: Index, i: number) => {
    for (const n of [3, 2]) {
      const id = i + n <= folded.length ? ix.known.get(folded.slice(i, i + n).join(" ")) : undefined;
      if (id) return id;
    }
  };
  const shouted = (ix: Index, i: number) => (/^[A-Z0-9]+$/.test(written[i]!) ? ix.shouted.get(written[i]!) : undefined);
  for (let i = 0; i < folded.length; i++) {
    const id = phrase(brands, i) ?? (skip[i] ? undefined : (shouted(brands, i) ?? brands.known.get(folded[i]!)));
    if (id) return { concept: id, from: "brand" };
  }
  for (let i = 0; i < folded.length; i++) {
    const id = phrase(words, i) ?? (skip[i] ? undefined : (shouted(words, i) ?? wordAt(folded[i]!)));
    if (id) return { concept: id, from: "word" };
  }
  const last = folded.length - 1;
  const half = skip[last] || /\s$/.test(description) ? undefined : halfTyped(folded[last]!);
  if (half) return { concept: half[0], from: half[1] };
  for (let i = 0; i < folded.length; i++) {
    const close = skip[i] || (i === last && half === null) ? undefined : misspelt(folded[i]!);
    if (close) return { concept: close[0], from: close[1] };
  }
  return { concept: DEFAULT_OBJECT, from: "none" };
}

/** The concept a description points to, or the receipt. */
export const objectFor = (description: string) => match(description).concept;

/** Ordinary words the tables know ("coffee", "Kaffee", "Kartoffelsalat"), as opposed to names: a brand, a place, a café. */
export const isOrdinaryWord = (word: string) => Boolean(wordAt(word));
/** Words never worth matching on: "the", "mit", "con", first names, "misc". */
export const isIgnored = (word: string) => ignored.has(word);

/**
 * Why an expense shows what it shows, in the order that decides it:
 * - `picked`: someone chose it by hand for this expense (the `icon` everyone in the group sees);
 * - `taught`: a picture you once picked for this name, on this device (`taught.ts`);
 * - `group`: what was picked by hand for an expense of the same name in this group;
 * - `brand`, `word`: the tables; `none`: the receipt.
 */
export type Why = "picked" | "taught" | "group" | Match["from"];
export interface Shown extends Picture {
  why: Why;
}
export interface Learned {
  /** This device's own rules: the concept for a description, if one applies. */
  taught?: (description: string) => string | undefined;
  /** This group's hand picks, by normalised description. */
  group?: ReadonlyMap<string, string>;
}

/**
 * The picture an expense shows. The variant: an ordinary word ("coffee") takes it from the expense id,
 * so a list of coffees isn't one coffee over and over; anything that is a name (a brand, a place, what
 * someone picked for it) takes it from the name, so every "Edeka" looks the same.
 */
export function pictureOf(expense: { id: string; icon?: string; description: string }, learned: Learned = {}): Shown {
  const name = normalize(expense.description);
  const as = (concept: string, why: Why): Shown => ({ concept, variant: variantOf(concept, why === "word" ? expense.id : name || expense.id), why });
  const picked = conceptOf(expense.icon);
  if (picked) return as(picked, "picked");
  const taught = conceptOf(learned.taught?.(expense.description));
  if (taught) return as(taught, "taught");
  const group = conceptOf(name ? learned.group?.get(name) : undefined);
  if (group) return as(group, "group");
  const { concept, from } = match(expense.description);
  return as(concept, from);
}

/**
 * The whole set as the picker shows it: our own art first, what people split most (eating, drinking,
 * shopping, getting around) leading and money last; the few still on Fluent after all of it.
 */
const MONEY = new Set(CONCEPTS.slice(0, CONCEPTS.findIndex(([id]) => id === "restaurant-meal")).map(([id]) => id));
const rank = (c: Concept) => (c.fluent ? 2 : MONEY.has(c.id) ? 1 : 0);
export const PICKER_ORDER: Concept[] = [...CONCEPT_LIST].sort((a, b) => rank(a) - rank(b));

/** For the picker: everything, or what a few typed letters point to, in any of the three languages and as forgiving as the match above. */
export function searchObjects(query: string): Concept[] {
  const q = normalize(query);
  if (!q) return PICKER_ORDER;
  const meant = objectFor(query);
  const hit = (c: Concept) => c.id === meant && meant !== DEFAULT_OBJECT;
  const named = (c: Concept) => c.names.some((n) => normalize(n).startsWith(q));
  const score = (c: Concept) => (hit(c) ? 2 : named(c) ? 1 : 0);
  return PICKER_ORDER.filter((c) => hit(c) || c.names.some((n) => normalize(n).includes(q)) || (said.get(c.id) ?? []).some((w) => w.startsWith(q))).sort((a, b) => score(b) - score(a));
}

/**
 * The picker's first row for a description: what it points to now, then what any of its words could
 * become, so "Kolo coffee" offers coffee and coffee beans before the whole set.
 */
export function guessesFor(description: string): string[] {
  const out = new Set<string>();
  const { concept } = match(description);
  if (concept !== DEFAULT_OBJECT) out.add(concept);
  for (const word of tokens(fold(description))) {
    if (word.length < 3 || ignored.has(word)) continue;
    for (const c of searchObjects(word).slice(0, 3)) out.add(c.id);
  }
  return [...out].slice(0, 5);
}
