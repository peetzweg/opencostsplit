import { OBJECT_DATA } from "./objects.data";
import { NOT_THESE, NOT_THESE_AS_WRITTEN, WORDS } from "./objects.words";

/**
 * The objects that stand for expenses: 3D emoji from Microsoft's Fluent set, the one place the app
 * has colour. An expense gets the one its description points to, unless someone chose another.
 */
export interface Thing {
  id: string;
  name: string;
  words: string[];
}

export const OBJECTS: Thing[] = OBJECT_DATA.map(([id, name, words]) => ({ id, name, words: words.split(" ") }));
const byId = new Map(OBJECTS.map((o) => [o.id, o]));
export const DEFAULT_OBJECT = "receipt";
export const PAYMENT_OBJECT = "coin";
export const objectUrl = (id: string) => `/objects/${byId.has(id) ? id : DEFAULT_OBJECT}.webp`;

/**
 * Matching a description to a picture. People type fast, in three languages, with typos, and stop
 * half-way through a word; the picture should turn up anyway. And when it isn't clear what they mean,
 * the receipt stays: a wrong picture is worse than the neutral one.
 *
 * All of it happens here, on the device, from the word table in `objects.words.ts`:
 *
 * 1. Fold: lower case, accents and umlauts away ("Döner", "Doener" and "Doner" are one word), ß as ss.
 * 2. Word by word, left to right, the first that is known wins: as it stands or in a phrase ("ice
 *    cream"), in the plural or with an ending (-s, -es, -en, -n, -e), or as the head or the start of a
 *    German compound ("Kartoffelsalat", "Pizzaabend").
 * 3. Nothing known: the word still being typed, if what's there can only become one picture ("piz").
 * 4. Still nothing: a word that is one slip away from a known one of five letters or more, two for
 *    nine or more ("piza", "restuarant", "Supermakt"), if only one picture is that close.
 */
const fold = (text: string) =>
  text
    .toLowerCase()
    .replace(/ß/g, "ss")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
const tokens = (text: string) => text.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
/** A table word as people may write it: "döner" is typed "doner" or "doener". */
function spellings(word: string): string[] {
  const plain = fold(word);
  const digraphs = fold(word.toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue"));
  return plain === digraphs ? [plain] : [plain, digraphs];
}

/** A word or phrase, folded, to its picture. */
const known = new Map<string, string>();
/** Words that also start, or end, a compound. */
const heads: [string, string][] = [];
const tails: [string, string][] = [];
/** Words that only count in capitals: "ICE", the train. */
const shouted = new Map<string, string>();
/** Single words by first letter, for the half-typed and the misspelt. */
const byLetter = new Map<string, [string, string][]>();
/** Every way of writing each picture's words, for the picker's search. */
const said = new Map<string, string[]>();

for (const [id, ...languages] of WORDS) {
  if (!byId.has(id)) continue;
  for (const entry of languages.join(",").split(",")) {
    const raw = entry.trim();
    if (!raw) continue;
    const word = raw.replace(/^~/, "").replace(/^\*|\*$/g, "");
    if (/^[A-Z0-9]+$/.test(word) && word.length > 1) {
      shouted.set(word, id);
      continue;
    }
    for (const spelling of spellings(word)) {
      const key = tokens(spelling).join(" ");
      (said.get(id) ?? said.set(id, []).get(id)!).push(key);
      if (raw.endsWith("*")) heads.push([key, id]);
      if (raw.startsWith("*")) tails.push([key, id]);
      if (raw.startsWith("~") || known.has(key)) continue;
      known.set(key, id);
      if (!key.includes(" ")) (byLetter.get(key[0]!) ?? byLetter.set(key[0]!, []).get(key[0]!)!).push([key, id]);
    }
  }
}
// The longest first: "haushalt" before "haus".
heads.sort((a, b) => b[0].length - a[0].length);
tails.sort((a, b) => b[0].length - a[0].length);

const list = (words: string) => new Set(words.split(",").map((w) => w.trim()));
const ignored = new Set([...list(NOT_THESE)].map(fold));
const ignoredAsWritten = list(NOT_THESE_AS_WRITTEN);

/** Endings a word may carry: plurals and cases in the three languages. A bare -s may leave three letters ("pubs"); the others four ("care" is not a car). */
const ENDINGS: [string, number][] = [["s", 3], ["e", 4], ["n", 4], ["es", 4], ["en", 4]];
/** A compound is a known word and at least this much more: "Eistee" is listed, "Eisen" is not ice cream. */
const REST = 4;

function wordAt(word: string): string | undefined {
  const exact = known.get(word);
  if (exact) return exact;
  for (const [ending, least] of ENDINGS) {
    if (!word.endsWith(ending) || word.length - ending.length < least) continue;
    const stem = known.get(word.slice(0, -ending.length));
    if (stem) return stem;
  }
  // In German the last part says what a thing is ("Kartoffelsalat" is a salad), the first what it's about ("Pizzaabend").
  for (const [tail, id] of tails) if (word.length - tail.length >= 3 && word.endsWith(tail)) return id;
  for (const [head, id] of heads) if (word.length - head.length >= REST && word.startsWith(head)) return id;
}

/** How many slips apart two words are (a letter missing, extra, wrong, or two swapped), if no more than `most`. */
function slips(a: string, b: string, most: number): number {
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

/** The one picture every candidate agrees on, or none. */
const agreed = (ids: Iterable<string>) => {
  const all = new Set(ids);
  return all.size === 1 ? [...all][0] : undefined;
};

/**
 * Half a word: what it can still become, if every way of finishing it is the same picture. Three
 * letters are enough when a short word is among them ("piz"), four for any. `null`: it could become
 * several things, so it's unfinished, not misspelt.
 */
function halfTyped(word: string): string | null | undefined {
  if (word.length < 3) return;
  const could = (byLetter.get(word[0]!) ?? []).filter(([w]) => w.length > word.length && w.startsWith(word));
  if (!could.length || (word.length < 4 && !could.some(([w]) => w.length <= 5))) return;
  return agreed(could.map(([, id]) => id)) ?? null;
}

/** `word` is `full` with one of its double letters typed once. */
const doubled = (word: string, full: string) => full.length === word.length + 1 && [...full].some((c, i) => c === full[i + 1] && full.slice(0, i) + full.slice(i + 1) === word);

/** A slip of the finger: the closest known word, if it's close and only one picture is that close. */
function misspelt(word: string): string | undefined {
  if (word.length < 4) return;
  let best = 3;
  let ids: string[] = [];
  for (const [w, id] of byLetter.get(word[0]!) ?? []) {
    if (w.length < 5) continue;
    const most = Math.min(w.length >= 9 ? 2 : 1, best);
    const d = slips(word, w, most);
    if (d > most || d === 0) continue;
    // Four letters are too few to guess from, except the commonest slip of all: a double letter typed once ("piza").
    if (word.length < 5 && !doubled(word, w)) continue;
    if (d < best) [best, ids] = [d, []];
    ids.push(id);
  }
  return agreed(ids);
}

/** The picture a description points to, or the receipt. */
export function objectFor(description: string): string {
  const written = tokens(description.replace(/ß/g, "ss"));
  if (!written.length) return DEFAULT_OBJECT;
  const words = written.map(fold);
  // "Über" at the start is the taxi, with the umlaut the phone put there; anywhere else it's the German word.
  const skip = words.map((w, i) => ignored.has(w) || (written[i]!.toLowerCase() === "über" ? i > 0 : ignoredAsWritten.has(written[i]!.toLowerCase())));
  for (let i = 0; i < words.length; i++) {
    for (const n of [3, 2]) {
      const phrase = i + n <= words.length ? known.get(words.slice(i, i + n).join(" ")) : undefined;
      if (phrase) return phrase;
    }
    if (skip[i]) continue;
    const found = (/^[A-Z0-9]+$/.test(written[i]!) ? shouted.get(written[i]!) : undefined) ?? wordAt(words[i]!);
    if (found) return found;
  }
  const last = words.length - 1;
  const half = skip[last] || /\s$/.test(description) ? undefined : halfTyped(words[last]!);
  if (half) return half;
  for (let i = 0; i < words.length; i++) {
    const close = skip[i] || (i === last && half === null) ? undefined : misspelt(words[i]!);
    if (close) return close;
  }
  return DEFAULT_OBJECT;
}

/** The object an expense shows: the one chosen for it if this build knows it, else the one its description points to. */
export const objectOf = (expense: { icon?: string; description: string }) => (expense.icon && byId.has(expense.icon) ? expense.icon : objectFor(expense.description));

/** For the picker: everything, or what a few typed letters point to, in any of the three languages and as forgiving as the match above. */
export function searchObjects(query: string): Thing[] {
  const q = tokens(fold(query)).join(" ");
  if (!q) return OBJECTS;
  const meant = objectFor(query);
  const hit = (o: Thing) => o.id === meant && meant !== DEFAULT_OBJECT;
  return OBJECTS.filter((o) => hit(o) || fold(o.name).includes(q) || o.words.some((w) => w.startsWith(q)) || (said.get(o.id) ?? []).some((w) => w.startsWith(q))).sort((a, b) => Number(hit(b)) - Number(hit(a)));
}
