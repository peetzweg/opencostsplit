// Which currency a new group starts with, and how the currency picker finds one: `pnpm test`.
import assert from "node:assert/strict";
import { test } from "node:test";
import { CURRENCIES, currencyOfRegion, defaultCurrency, localCurrency, regionsOf } from "./currencies.ts";
import { currencyEntries, fold, orderCurrencies, searchCurrencies } from "./currency-search.ts";
import { isCurrency } from "./money.ts";

test("every currency on offer is one the kit accepts, and there are no old ones", () => {
  assert.ok(CURRENCIES.length > 140, `${CURRENCIES.length}`);
  for (const c of CURRENCIES) assert.ok(isCurrency(c), c);
  for (const old of ["DEM", "FRF", "BGN", "HRK", "XAU", "XDR", "USN"]) assert.ok(!CURRENCIES.includes(old), old);
});

test("a region's currency, and a currency's regions", () => {
  assert.equal(currencyOfRegion("CH"), "CHF");
  assert.equal(currencyOfRegion("de"), "EUR");
  assert.equal(currencyOfRegion("BG"), "EUR");
  assert.equal(currencyOfRegion("ZZ"), undefined);
  assert.deepEqual(regionsOf("CHF").sort(), ["CH", "LI"]);
  assert.ok(regionsOf("EUR").includes("DE") && regionsOf("EUR").includes("ES"));
});

test("the currency around here: by the language's region", () => {
  // Where the time zone says nothing (UTC, or a place not listed), the language's own region.
  for (const [tag, currency] of [
    ["de-DE", "EUR"],
    ["es-ES", "EUR"],
    ["en-US", "USD"],
    ["en-GB", "GBP"],
    ["de-CH", "CHF"],
    ["de-AT", "EUR"],
    ["ja-JP", "JPY"],
    ["es-MX", "MXN"],
    ["pt-BR", "BRL"],
    ["sv-SE", "SEK"],
  ] as const)
    assert.equal(localCurrency([tag], "UTC"), currency, tag);
});

test("…a region that is only the language's usual one gives way to the time zone", () => {
  assert.equal(localCurrency(["en-US"], "Europe/Berlin"), "EUR");
  assert.equal(localCurrency(["en-US"], "America/Chicago"), "USD");
  assert.equal(localCurrency(["en-US"], "Europe/London"), "GBP");
  assert.equal(localCurrency(["de-DE"], "Europe/Zurich"), "CHF");
  assert.equal(localCurrency(["es-ES"], "Europe/Madrid"), "EUR");
  // A region that isn't the usual one is meant: it stands.
  assert.equal(localCurrency(["en-GB"], "Europe/Berlin"), "GBP");
  assert.equal(localCurrency(["de-CH"], "Europe/Berlin"), "CHF");
});

test("…with no region, the time zone, then the language's usual country, then EUR", () => {
  assert.equal(localCurrency(["de"], "Europe/Vienna"), "EUR");
  assert.equal(localCurrency(["de"], "Europe/Zurich"), "CHF");
  assert.equal(localCurrency(["ja"], "UTC"), "JPY");
  assert.equal(localCurrency(["fr", "en-GB"], "UTC"), "GBP");
  assert.equal(localCurrency([], undefined), "EUR");
  assert.equal(localCurrency(["not a tag!"], undefined), "EUR");
});

test("a new group: the currency used last here, else the one around here", () => {
  assert.equal(defaultCurrency("JPY", ["de-DE"], "Europe/Berlin"), "JPY");
  assert.equal(defaultCurrency(null, ["de-DE"], "Europe/Berlin"), "EUR");
  assert.equal(defaultCurrency("nope", ["en-GB"], "UTC"), "GBP");
  assert.equal(defaultCurrency("XYZ", ["en-US"], "America/New_York"), "USD");
});

const find = (locale: string, query: string) => {
  const all = currencyEntries(locale);
  const { suggested, rest } = orderCurrencies(all, { locale });
  return searchCurrencies(all, [...suggested, ...rest], query);
};

test("folding: case, accents and punctuation don't matter", () => {
  assert.equal(fold("US-Dollar"), "us dollar");
  assert.equal(fold("  Dólar  estadounidense "), "dolar estadounidense");
  assert.equal(fold("Złoty"), "zloty");
});

test("search: by code, exact first, then its start", () => {
  assert.equal(find("en", "eur")[0], "EUR");
  assert.equal(find("en", "CHF")[0], "CHF");
  assert.deepEqual(find("en", "us").slice(0, 1), ["USD"]);
  assert.ok(find("en", "j").includes("JPY"));
});

test("search: by name, in the app's language and in English", () => {
  assert.equal(find("en", "yen")[0], "JPY");
  assert.equal(find("de", "franken")[0], "CHF");
  assert.equal(find("de", "yen")[0], "JPY");
  const dollars = find("en", "dollar");
  for (const c of ["USD", "CAD", "AUD", "NZD", "HKD", "SGD"]) assert.ok(dollars.includes(c), c);
  assert.ok(!dollars.includes("EUR"));
  // Spanish writes "dólar": typed without the accent, and the English word works too.
  assert.ok(find("es", "dolar").includes("USD"));
  assert.ok(find("es", "dollar").includes("USD"));
  assert.equal(find("en", "swiss franc")[0], "CHF");
  assert.equal(find("en", "pound")[0], "GBP");
});

test("search: by a country that uses it, in the app's language or English", () => {
  assert.equal(find("de", "Schweiz")[0], "CHF");
  assert.equal(find("de", "schweiz")[0], "CHF");
  assert.equal(find("en", "Japan")[0], "JPY");
  assert.ok(find("de", "Deutschland").includes("EUR"));
  assert.ok(find("es", "Espana").includes("EUR"));
  assert.ok(find("de", "Österreich").includes("EUR"));
  assert.ok(find("de", "osterreich").includes("EUR"));
});

test("search: by its sign", () => {
  assert.equal(find("en", "€")[0], "EUR");
  assert.equal(find("en", "£")[0], "GBP");
  assert.ok(find("en", "$").includes("USD"));
  const kr = find("en", "kr");
  for (const c of ["SEK", "NOK", "DKK"]) assert.ok(kr.includes(c), c);
});

test("search: a word inside a country's name isn't a match (yen isn't Norway's for Jan Mayen)", () => {
  assert.deepEqual(find("es", "yen"), ["JPY"]);
});

test("search: nothing found is nothing", () => {
  assert.deepEqual(find("en", "qqqq"), []);
  assert.deepEqual(find("en", "zz zz"), []);
});

test("the order with nothing typed: chosen, around here, used lately, then the rest by name", () => {
  const all = currencyEntries("de");
  const { suggested, rest } = orderCurrencies(all, { current: "JPY", local: "EUR", recent: ["EUR", "CHF", "USD", "NOPE"], locale: "de" });
  assert.deepEqual(suggested, ["JPY", "EUR", "CHF", "USD"]);
  assert.ok(!rest.includes("JPY") && !rest.includes("EUR"));
  assert.equal(suggested.length + rest.length, all.size);
  const names = rest.map((c) => all.get(c)!.name);
  assert.deepEqual(names, [...names].sort(new Intl.Collator("de", { sensitivity: "base" }).compare));
  // With a search, equally good matches keep that order: the suggested dollar before the others.
  const order = [...suggested, ...rest];
  assert.equal(searchCurrencies(all, order, "dollar")[0], "USD");
  assert.equal(searchCurrencies(all, order, "")[0], "JPY");
});

test("a group's own currency that isn't on offer (an older code) is still shown and kept", () => {
  const all = currencyEntries("en", ["BGN"]);
  assert.ok(all.has("BGN"));
  assert.deepEqual(orderCurrencies(all, { current: "BGN", locale: "en" }).suggested, ["BGN"]);
});

test("a row: code, name in the app's language, and its sign where it isn't the code", () => {
  const de = currencyEntries("de");
  assert.equal(de.get("USD")!.name, "US-Dollar");
  assert.equal(de.get("USD")!.symbol, "$");
  assert.equal(de.get("EUR")!.symbol, "€");
  assert.equal(de.get("CHF")!.symbol, undefined);
  assert.equal(currencyEntries("es").get("USD")!.name, "Dólar estadounidense");
});
