import { IntlMessageFormat } from "intl-messageformat";
import { Fragment, type ReactNode } from "react";
import { currencyDigits, formatMoney } from "../core/money.ts";
import { readLocal, writeLocal } from "../platform/local";
import { createStore, useStore } from "../platform/store";
import { de } from "./de";
import { en, type MessageKey, type Messages } from "./en";

export type { MessageKey } from "./en";
import { es } from "./es";

/**
 * Words and formats.
 *
 * - **Language** is English, German or Spanish: the first of the browser's languages that the app
 *   speaks, English when it speaks none of them, or whatever was picked in Settings.
 * - **Numbers, money and the decimal key** follow the app's language, not the device and not the group:
 *   in German a euro group reads `25,00 €` and a dollar group `25,00 $`; in English `€25.00`; in Spanish
 *   `25,00 €`. Exactly as `Intl.NumberFormat` writes them for "en", "de" or "es": the marks, the
 *   grouping, and where the sign goes and what stands between it and the number. One formatter for all
 *   of it (`money` below); nothing writes an amount by hand.
 * - **Dates and anything else with words in it** are written in the app's language.
 *
 * Messages are ICU MessageFormat (`intl-messageformat`), in one typed dictionary per language; all
 * three are in the bundle, so they're there offline. English is the source, and the fallback.
 */
export const LANGUAGES = { en: "English", de: "Deutsch", es: "Español" } as const;
export type Lang = keyof typeof LANGUAGES;
export type LanguageChoice = Lang | "auto";

const DICTIONARIES: Record<Lang, Messages> = { en, de, es };
const STORED = "split.language";

const spoken = (tag: string | undefined): Lang | undefined => {
  const language = tag?.toLowerCase().split(/[-_]/)[0];
  return language && language in LANGUAGES ? (language as Lang) : undefined;
};

const usable = (tag: string): string | undefined => {
  try {
    return Intl.NumberFormat.supportedLocalesOf(tag)[0];
  } catch {
    return undefined;
  }
};

/** What the device formats with: its language and region together ("de-CH", "en-GB"). */
function deviceLocale(): string {
  const fromIntl = new Intl.NumberFormat().resolvedOptions().locale;
  const first = typeof navigator === "undefined" ? undefined : (navigator.languages?.[0] ?? navigator.language);
  // The browser's own first choice when it names a region and Intl's default doesn't.
  return (first && first.includes("-") && !fromIntl.includes("-") && usable(first)) || fromIntl || "en";
}

export function resolveLocale(choice: LanguageChoice, device = deviceLocale(), preferred: readonly string[] = typeof navigator === "undefined" ? [] : (navigator.languages ?? [navigator.language])) {
  const lang: Lang = choice !== "auto" ? choice : (preferred.map(spoken).find((l) => l !== undefined) ?? "en");
  const region = (() => {
    try {
      return new Intl.Locale(device).region;
    } catch {
      return undefined;
    }
  })();
  const inRegion = (region && usable(`${lang}-${region}`)) || lang;
  const sameLanguage = spoken(device) === lang;
  return {
    choice,
    lang,
    // The language the app is in, whatever the device's region: what's read in German is written the German way.
    numbers: lang,
    words: sameLanguage ? device : inRegion,
  };
}

const stored = (): LanguageChoice => {
  const value = readLocal(STORED);
  return value && value in LANGUAGES ? (value as Lang) : "auto";
};

const state = createStore(resolveLocale(stored()));
const apply = () => typeof document !== "undefined" && (document.documentElement.lang = state.get().lang);
apply();

export function setLanguage(choice: LanguageChoice) {
  // (Where storage is blocked, the choice lasts until the page is closed.)
  writeLocal(STORED, choice === "auto" ? null : choice);
  compiled.clear();
  marks.clear();
  formats.clear();
  state.set(resolveLocale(choice));
  apply();
}

if (typeof addEventListener === "function") addEventListener("languagechange", () => state.get().choice === "auto" && setLanguage("auto"));

/** Subscribes a component to the language and formats; everything under it is drawn again when they change. */
export const useLocale = () => useStore(state, (s) => `${s.lang}|${s.numbers}|${s.words}`);
export const languageChoice = () => state.get().choice;
/** Called when the language changes (the service worker keeps a copy for notifications, src/platform/push.ts). */
export const onLanguage = (fn: () => void) => state.subscribe(fn);
export const language = () => state.get().lang;
/** Names run together the way the language does: "Ben and Carl", "Ben und Carl", "Ben y Carl". */
export const list = (items: readonly string[]) => new Intl.ListFormat(state.get().lang, { type: "conjunction" }).format(items);
/** For numbers, money and the decimal key. */
export const numberLocale = () => state.get().numbers;
/** For dates, and names of things. */
export const wordLocale = () => state.get().words;

const compiled = new Map<string, IntlMessageFormat>();

function message(key: MessageKey): IntlMessageFormat {
  const { lang, words } = state.get();
  let format = compiled.get(key);
  if (format) return format;
  // English whenever a language has nothing (or nothing that parses) to say.
  for (const [text, locale] of [[DICTIONARIES[lang][key], words], [en[key], "en"]] as const) {
    if (typeof text !== "string") continue;
    try {
      format = new IntlMessageFormat(text, locale);
      break;
    } catch {
      // On to English.
    }
  }
  format ??= new IntlMessageFormat("{key}", "en");
  compiled.set(key, format);
  return format;
}

type Plain = Record<string, string | number | undefined>;

/** A message as text. */
export function t(key: MessageKey, values?: Plain): string {
  try {
    const out = message(key).format<string>({ key, ...values });
    return Array.isArray(out) ? out.join("") : String(out);
  } catch {
    return en[key] ?? key;
  }
}

type Rich = Record<string, ReactNode | ((chunks: ReactNode[]) => ReactNode)>;
const TAGS: Rich = {
  b: (chunks) => <b>{chunks}</b>,
  m: (chunks) => <span className="muted">{chunks}</span>,
  // Words that stay on one line together ("Paid €1,000,000,000.00"): a line breaks between such parts, not inside them.
  n: (chunks) => <span className="nowrap">{chunks}</span>,
};

/** A message with elements in it: `<b>…</b>`, `<m>…</m>` (muted) and `<n>…</n>` (kept on one line) are built in, others are passed along with the values. */
export function rich(key: MessageKey, values?: Rich): ReactNode {
  try {
    const out = message(key).format<ReactNode>({ key, ...TAGS, ...values } as unknown as Record<string, never>);
    return Array.isArray(out) ? out.map((part, i) => <Fragment key={i}>{part}</Fragment>) : out;
  } catch {
    return en[key] ?? key;
  }
}

// ---- numbers ----

const marks = new Map<string, { decimal: string; signAfter: boolean; sign: string; gap: string }>();
const formats = new Map<string, Intl.NumberFormat>();

/**
 * The one way an amount of money is written: `Intl.NumberFormat` in the app's language, the currency's
 * own sign (`€`, `$`, `US$`, `CHF`). `sign: true` writes a plus in front of what's owed to you. Everything
 * that shows money goes through here, or through `moneyStyle`, which reads the same format.
 */
export function moneyFormat(currency: string, { sign = false }: { sign?: boolean } = {}): Intl.NumberFormat {
  const key = `${numberLocale()} ${currency} ${sign}`;
  let format = formats.get(key);
  if (!format) {
    format = new Intl.NumberFormat(numberLocale(), moneyOptions(currency, sign));
    formats.set(key, format);
  }
  return format;
}

/** The minus an amount is written with: a real one (U+2212), as wide as the plus, not Intl's hyphen. */
export const MINUS = "\u2212";

/** An amount (in minor units: cents) as text, written that one way. A minus is a real one (`MINUS`). */
export function money(minor: number, currency: string, sign = false): string {
  try {
    return moneyFormat(currency, { sign })
      .formatToParts(minor / 10 ** currencyDigits(currency))
      .map((p) => (p.type === "minusSign" ? MINUS : p.value))
      .join("");
  } catch {
    // A code Intl doesn't know as a currency: the only hyphen in it is the sign.
    return formatMoney(minor, currency, { sign, locale: numberLocale() }).replace("-", MINUS);
  }
}

/**
 * The sign an amount is written with, when it leads (as it does in English, German and Spanish: "−€5.00",
 * "−5,00 €"), for what draws the rest itself (the rolling digits, which would write Intl's hyphen). Empty
 * for no sign; undefined when the sign isn't the first thing, and the digits are left to write it.
 */
export function leadingSign(minor: number, currency: string, sign = false): string | undefined {
  try {
    const [first] = moneyFormat(currency, { sign }).formatToParts(minor / 10 ** currencyDigits(currency));
    if (minor === 0 || !(minor < 0 || sign)) return "";
    return first?.type === "minusSign" ? MINUS : first?.type === "plusSign" ? first.value : undefined;
  } catch {
    return undefined;
  }
}

/** The options of that format, for what formats by itself (the rolling digits). */
export const moneyOptions = (currency: string, sign = false) => ({ style: "currency", currency, signDisplay: sign ? "exceptZero" : "auto" }) as const;

/** How an amount in a currency is written, in parts: the decimal mark, the currency's sign, which side it goes, and what stands between it and the number (a no-break space in German, nothing in English). */
export function moneyStyle(currency: string) {
  let style = marks.get(currency);
  if (style) return style;
  let parts: Intl.NumberFormatPart[];
  try {
    parts = moneyFormat(currency).formatToParts(1.5);
  } catch {
    parts = [{ type: "integer", value: "1" }, { type: "decimal", value: "." }, { type: "fraction", value: "5" }, { type: "literal", value: " " }, { type: "currency", value: currency }];
  }
  const at = (type: string) => parts.findIndex((p) => p.type === type);
  const signAfter = at("currency") > at("integer");
  const between = signAfter ? parts.slice(at("fraction") + 1, at("currency")) : parts.slice(at("currency") + 1, at("integer"));
  style = { decimal: decimalMark(), sign: parts[at("currency")]?.value ?? currency, signAfter, gap: between.filter((p) => p.type === "literal").map((p) => p.value).join("") };
  marks.set(currency, style);
  return style;
}

/** The decimal mark people here type and read. */
export function decimalMark(): string {
  return new Intl.NumberFormat(numberLocale()).formatToParts(1.5).find((p) => p.type === "decimal")?.value ?? ".";
}

// ---- days ----

/** "Today", "Yesterday", or the date written out. */
export function dayLabel(date: string): string {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  const day = new Date(y, m - 1, d);
  const now = new Date();
  const days = Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() - day.getTime()) / 86_400_000);
  if (days === 0) return t("day.today");
  if (days === 1) return t("day.yesterday");
  return day.toLocaleDateString(wordLocale(), { weekday: "short", day: "numeric", month: "short", ...(y !== now.getFullYear() ? { year: "numeric" } : {}) });
}

/** A day where there's little room (a chip): "Today", else "23 Nov" / "23. Nov." / "23 nov", with the year when it isn't this one. */
export function shortDay(date: string): string {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  const now = new Date();
  if (y === now.getFullYear() && m === now.getMonth() + 1 && d === now.getDate()) return t("day.today");
  return new Date(y, m - 1, d).toLocaleDateString(wordLocale(), { day: "numeric", month: "short", ...(y !== now.getFullYear() ? { year: "2-digit" } : {}) });
}

/** "just now", "5 min. ago", "3 hr. ago", or the date. */
export function timeAgo(at: number): string {
  const seconds = Math.max(0, Math.round((Date.now() - at) / 1000));
  if (seconds < 60) return t("time.now");
  const ago = new Intl.RelativeTimeFormat(wordLocale(), { style: "short", numeric: "always" });
  if (seconds < 3600) return ago.format(-Math.floor(seconds / 60), "minute");
  if (seconds < 86_400) return ago.format(-Math.floor(seconds / 3600), "hour");
  return new Date(at).toLocaleDateString(wordLocale(), { day: "numeric", month: "short" });
}
