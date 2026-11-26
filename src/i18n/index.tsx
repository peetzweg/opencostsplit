import { IntlMessageFormat } from "intl-messageformat";
import { Fragment, type ReactNode } from "react";
import { createStore, useStore } from "../store";
import { de } from "./de";
import { en, type MessageKey, type Messages } from "./en";

export type { MessageKey } from "./en";
import { es } from "./es";

/**
 * Words and formats.
 *
 * - **Language** is English, German or Spanish: the first of the browser's languages that the app
 *   speaks, English when it speaks none of them, or whatever was picked in Settings.
 * - **Numbers, money and the decimal key** follow the device, not the group: a German phone shows a
 *   euro group as `25,00 €` and a dollar group as `25,00 $`; an American one `€25.00`. (Someone who
 *   picks a language their device isn't set to gets that language's conventions, in their region.)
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
    // Picked by hand, and not the device's own language: that language's way of writing numbers.
    numbers: choice !== "auto" && !sameLanguage ? inRegion : device,
    words: sameLanguage ? device : inRegion,
  };
}

const stored = (): LanguageChoice => {
  try {
    const value = localStorage.getItem(STORED);
    return value && value in LANGUAGES ? (value as Lang) : "auto";
  } catch {
    return "auto";
  }
};

const state = createStore(resolveLocale(stored()));
const apply = () => typeof document !== "undefined" && (document.documentElement.lang = state.get().lang);
apply();

export function setLanguage(choice: LanguageChoice) {
  try {
    if (choice === "auto") localStorage.removeItem(STORED);
    else localStorage.setItem(STORED, choice);
  } catch {
    // Private mode: the choice lasts until the page is closed.
  }
  compiled.clear();
  marks.clear();
  state.set(resolveLocale(choice));
  apply();
}

if (typeof addEventListener === "function") addEventListener("languagechange", () => state.get().choice === "auto" && setLanguage("auto"));

/** Subscribes a component to the language and formats; everything under it is drawn again when they change. */
export const useLocale = () => useStore(state, (s) => `${s.lang}|${s.numbers}|${s.words}`);
export const languageChoice = () => state.get().choice;
export const language = () => state.get().lang;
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
};

/** A message with elements in it: `<b>…</b>` and `<m>…</m>` (muted) are built in, others are passed along with the values. */
export function rich(key: MessageKey, values?: Rich): ReactNode {
  try {
    const out = message(key).format<ReactNode>({ key, ...TAGS, ...values } as unknown as Record<string, never>);
    return Array.isArray(out) ? out.map((part, i) => <Fragment key={i}>{part}</Fragment>) : out;
  } catch {
    return en[key] ?? key;
  }
}

// ---- numbers ----

const marks = new Map<string, { decimal: string; signAfter: boolean; sign: string }>();

/** How this device writes an amount in a currency: its decimal mark, the currency's sign, and which side the sign goes. */
export function moneyStyle(currency: string) {
  let style = marks.get(currency);
  if (style) return style;
  const locale = numberLocale();
  let parts: Intl.NumberFormatPart[];
  try {
    parts = new Intl.NumberFormat(locale, { style: "currency", currency, currencyDisplay: "narrowSymbol", minimumFractionDigits: 1 }).formatToParts(1.5);
  } catch {
    parts = [{ type: "currency", value: currency }, { type: "integer", value: "1" }, { type: "decimal", value: "." }, { type: "fraction", value: "5" }];
  }
  const at = (type: string) => parts.findIndex((p) => p.type === type);
  style = { decimal: decimalMark(), sign: parts[at("currency")]?.value ?? currency, signAfter: at("currency") > at("integer") };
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

/** "just now", "5 min. ago", "3 hr. ago", or the date. */
export function timeAgo(at: number): string {
  const seconds = Math.max(0, Math.round((Date.now() - at) / 1000));
  if (seconds < 60) return t("time.now");
  const ago = new Intl.RelativeTimeFormat(wordLocale(), { style: "short", numeric: "always" });
  if (seconds < 3600) return ago.format(-Math.floor(seconds / 60), "minute");
  if (seconds < 86_400) return ago.format(-Math.floor(seconds / 3600), "hour");
  return new Date(at).toLocaleDateString(wordLocale(), { day: "numeric", month: "short" });
}
