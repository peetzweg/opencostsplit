/**
 * Finding a currency by what people type: its code ("chf"), its name in the app's language or in
 * English ("Franken", "dollar", "yen"), its sign ("€", "kr") or a country that uses it ("Schweiz",
 * "Japan"). Accents and case don't matter ("dolar" finds "dólar"). Pure, given a language.
 */
import { CURRENCIES, regionsOf } from "./currencies.ts";

export type CurrencyEntry = {
  code: string;
  /** In the app's language: "US-Dollar". */
  name: string;
  /** The short sign, if it isn't just the code: "$", "€", "kr". */
  symbol?: string;
  /** Everything it can be found by, folded (`fold`). */
  words: string[];
  /** Its signs as written, for a search that is a sign. */
  signs: string[];
  /** Names it goes by, folded: its own and its countries'. */
  names: string;
  places: string;
};

/** Lower case, no accents, punctuation as spaces: "US-Dollar" → "us dollar", "Dólar" → "dolar". */
export const fold = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    // Letters that are their own, not a letter with a mark: "złoty", "Øre", "Straße".
    .replace(/[łøđßæœı]/g, (c) => ({ ł: "l", ø: "o", đ: "d", ß: "ss", æ: "ae", œ: "oe", ı: "i" })[c]!)
    .replace(/[^\p{L}\p{N}\p{Sc}]+/gu, " ")
    .trim();

const sign = (locale: string, currency: string, display: "symbol" | "narrowSymbol") => {
  try {
    return new Intl.NumberFormat(locale, { style: "currency", currency, currencyDisplay: display }).formatToParts(0).find((p) => p.type === "currency")?.value;
  } catch {
    return undefined;
  }
};
const namer = (locale: string, type: "currency" | "region") => {
  try {
    const names = new Intl.DisplayNames(locale, { type, fallback: "code" });
    return (code: string) => {
      try {
        return names.of(code) ?? code;
      } catch {
        return code;
      }
    };
  } catch {
    return (code: string) => code;
  }
};

/** "dólar estadounidense" → "Dólar estadounidense". */
export const capital = (text: string, locale: string) => text.charAt(0).toLocaleUpperCase(locale) + text.slice(1);

const entries = new Map<string, Map<string, CurrencyEntry>>();

/** Every currency on offer (and `extra`, a group's own that isn't, if it's real) with how it's named and found in this language. */
export function currencyEntries(locale: string, extra: readonly string[] = []): Map<string, CurrencyEntry> {
  let known = entries.get(locale);
  if (!known) {
    known = new Map();
    entries.set(locale, known);
  }
  const name = namer(locale, "currency");
  const english = namer("en", "currency");
  const place = namer(locale, "region");
  const placeEn = namer("en", "region");
  for (const code of [...CURRENCIES, ...extra]) {
    if (known.has(code)) continue;
    const regions = regionsOf(code);
    // As a label, a name starts with a capital, as Spanish doesn't in a sentence ("dólar estadounidense").
    const own = capital(name(code), locale);
    const narrow = sign(locale, code, "narrowSymbol");
    const signs = [...new Set([narrow, sign(locale, code, "symbol"), sign("en", code, "symbol")].filter((s): s is string => !!s && s !== code))];
    const names = fold(`${own} ${english(code)}`);
    const places = fold(regions.flatMap((r) => [place(r), placeEn(r)]).join(" "));
    known.set(code, { code, name: own, symbol: narrow && narrow !== code ? narrow : undefined, signs: signs.map((s) => s.toLowerCase()), words: [...new Set(`${names} ${places}`.split(" "))], names, places });
  }
  return known;
}

/**
 * The order with nothing typed: what's chosen now, then the one around here, then the ones used lately
 * on this device (`suggested`); then everything else by its name in the app's language (`rest`).
 */
export function orderCurrencies(all: Map<string, CurrencyEntry>, { current, local, recent = [], locale }: { current?: string; local?: string; recent?: readonly string[]; locale: string }) {
  const suggested = [current, local, ...recent].filter((c, i, list): c is string => !!c && all.has(c) && list.indexOf(c) === i).slice(0, 6);
  const collator = new Intl.Collator(locale, { sensitivity: "base" });
  const rest = [...all.keys()].filter((c) => !suggested.includes(c)).sort((a, b) => collator.compare(all.get(a)!.name, all.get(b)!.name) || a.localeCompare(b));
  return { suggested, rest };
}

/**
 * How well a currency answers a search, best first; `undefined` when it doesn't. Its code (exactly, then
 * its start), its sign, every word typed starting a word of its name, of its name or its countries, and
 * from three letters on, anywhere in its name.
 */
export function scoreCurrency(entry: CurrencyEntry, query: string): number | undefined {
  const raw = query.trim().toLowerCase();
  const q = fold(query);
  if (!raw) return 0;
  const code = entry.code.toLowerCase();
  if (q === code) return 0;
  if (q && code.startsWith(q)) return 1;
  if (entry.signs.includes(raw)) return 2;
  if (!q) return undefined;
  const tokens = q.split(" ");
  const starts = (words: string[]) => tokens.every((t) => words.some((w) => w.startsWith(t)));
  if (starts(entry.names.split(" "))) return 3;
  if (starts(entry.words)) return 4;
  // (Not inside a country's name: "yen" isn't Norway's for being in "Jan Mayen".)
  if (q.length >= 3 && entry.names.includes(q)) return 5;
  return undefined;
}

/** The currencies that answer a search, best first; equally good ones in the order with nothing typed. */
export function searchCurrencies(all: Map<string, CurrencyEntry>, order: readonly string[], query: string): string[] {
  return order
    .map((code, i) => ({ code, i, score: scoreCurrency(all.get(code)!, query) }))
    .filter((r): r is { code: string; i: number; score: number } => r.score !== undefined)
    .sort((a, b) => a.score - b.score || a.i - b.i)
    .map((r) => r.code);
}
