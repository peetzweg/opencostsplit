/**
 * Money is an integer number of minor units (cents for EUR, whole yen for JPY), never a float.
 * Everything here is deterministic: every device, the CLI and the server compute the same split.
 */

/** Largest amount of one expense or payment, in minor units: keeps `amount * weight` a safe integer. */
export const MAX_AMOUNT = 100_000_000_000;
/** Largest weight in a split by shares. */
export const MAX_WEIGHT = 10_000;

const digitsCache = new Map<string, number>();

/** Every ISO 4217 code this runtime knows, where it can say. `Intl.NumberFormat` alone takes any three capitals. */
const KNOWN_CURRENCIES: ReadonlySet<string> | undefined = (() => {
  try {
    const known = (Intl as { supportedValuesOf?: (key: string) => string[] }).supportedValuesOf?.("currency");
    return known?.length ? new Set(known) : undefined;
  } catch {
    return undefined;
  }
})();

/** Is this a real currency code that `Intl` knows how to format? */
export function isCurrency(code: unknown): code is string {
  if (typeof code !== "string" || !/^[A-Z]{3}$/.test(code)) return false;
  if (KNOWN_CURRENCIES && !KNOWN_CURRENCIES.has(code)) return false;
  try {
    new Intl.NumberFormat("en", { style: "currency", currency: code });
    return true;
  } catch {
    return false;
  }
}

/** How many decimals the currency has: 2 for EUR, 0 for JPY, 3 for KWD. */
export function currencyDigits(currency: string): number {
  let digits = digitsCache.get(currency);
  if (digits === undefined) {
    try {
      digits = new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions().maximumFractionDigits ?? 2;
    } catch {
      digits = 2;
    }
    digitsCache.set(currency, digits);
  }
  return digits;
}

/** "12,50 €" in the reader's locale. `sign: true` writes +12,50 € for positive amounts. */
export function formatMoney(minor: number, currency: string, { locale, sign = false }: { locale?: string; sign?: boolean } = {}): string {
  const digits = currencyDigits(currency);
  const value = minor / 10 ** digits; // Only for display; nothing is computed from it.
  try {
    return new Intl.NumberFormat(locale, { style: "currency", currency, signDisplay: sign ? "exceptZero" : "auto" }).format(value);
  } catch {
    // A code Intl doesn't know as a currency: the number in the same locale, and the code after it.
    return `${new Intl.NumberFormat(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits, signDisplay: sign ? "exceptZero" : "auto" }).format(value)} ${currency}`;
  }
}

/** The amount as plain digits for an input field or a CSV cell: "12.50". */
export function plainAmount(minor: number, currency: string): string {
  const digits = currencyDigits(currency);
  const sign = minor < 0 ? "-" : "";
  const text = String(Math.abs(minor)).padStart(digits + 1, "0");
  return digits ? `${sign}${text.slice(0, -digits)}.${text.slice(-digits)}` : sign + text;
}

/** "12.00" as someone would have typed it: "12". ("12.50" stays.) */
export const trim = (plain: string) => plain.replace(/\.0+$/, "");

/**
 * What someone typed, as minor units: "12", "12.5", "12,50", "1.234,56", "1,234.56", "1 234,5".
 * No floats on the way. Undefined if it isn't an amount, is negative, has more decimals than the
 * currency, or is too large.
 */
export function parseAmount(text: string, currency: string): number | undefined {
  const digits = currencyDigits(currency);
  const clean = text.replace(/[\s  '’]/g, "");
  if (!/^\d[\d.,]*$|^[.,]\d+$/.test(clean)) return undefined;
  const last = Math.max(clean.lastIndexOf("."), clean.lastIndexOf(","));
  let whole = clean;
  let fraction = "";
  if (last >= 0 && digits > 0) {
    const after = clean.slice(last + 1);
    const separators = clean.replace(/\d/g, "");
    const mixed = separators.includes(".") && separators.includes(",");
    // One kind of separator, more than once ("1.234.567"), is grouping. So is "1,234" in a currency
    // with two decimals. Otherwise the last separator is the decimal point.
    const grouping = !mixed && (separators.length > 1 || (after.length === 3 && digits < 3 && /^[1-9]\d{0,2}$/.test(clean.slice(0, last))));
    if (!grouping) {
      whole = clean.slice(0, last);
      fraction = after;
    }
  }
  // Whatever separators are left group thousands, and have to look like it: "1,2,3" isn't a number.
  if (/[.,]/.test(whole) && !/^\d{1,3}([.,]\d{3})+$/.test(whole)) return undefined;
  whole = whole.replace(/[.,]/g, "");
  if (fraction.length > digits || !/^\d*$/.test(whole) || (!whole && !fraction)) return undefined;
  const minor = Number((whole || "0") + fraction.padEnd(digits, "0"));
  return Number.isSafeInteger(minor) && minor <= MAX_AMOUNT ? minor : undefined;
}

/** FNV-1a: a small stable hash, so the leftover cents start at a different person for each expense. */
function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

/**
 * Split `total` in proportion to the weights. Everyone gets their share rounded down; the units left
 * over go one each to the largest remainders. Ties (always, in an equal split) are broken by the ids
 * in sorted order, starting at a position derived from `seed` (the expense's id), so the extra cent
 * doesn't land on the same person every time and every device still picks the same people.
 */
export function splitByWeights(total: number, weights: Record<string, number>, seed = ""): Record<string, number> {
  const ids = Object.keys(weights).sort();
  const sum = ids.reduce((s, id) => s + weights[id]!, 0);
  if (!ids.length || sum <= 0) return {};
  const start = hash(seed) % ids.length;
  const order = [...ids.slice(start), ...ids.slice(0, start)];
  const parts = order.map((id, position) => {
    const exact = total * weights[id]!;
    return { id, position, amount: Math.floor(exact / sum), remainder: exact % sum };
  });
  let left = total - parts.reduce((s, p) => s + p.amount, 0);
  for (const p of [...parts].sort((a, b) => b.remainder - a.remainder || a.position - b.position)) {
    if (left <= 0) break;
    p.amount += 1;
    left -= 1;
  }
  return Object.fromEntries(ids.map((id) => [id, parts.find((p) => p.id === id)!.amount]));
}

/** An equal split among `ids`: everyone the same, give or take one minor unit. */
export const splitEqually = (total: number, ids: readonly string[], seed = "") => splitByWeights(total, Object.fromEntries(ids.map((id) => [id, 1])), seed);

export const sum = (amounts: Iterable<number>) => {
  let total = 0;
  for (const n of amounts) total += n;
  return total;
};
