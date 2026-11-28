import assert from "node:assert/strict";
import { test } from "node:test";
import { padKey, press } from "../ui/pad.ts";
import { decimalMark, leadingSign, money, moneyStyle, resolveLocale, setLanguage } from "./index.tsx";

// What Intl puts between a number and its sign (a no-break space, or a narrow one), written as a plain space here.
const plain = (text: string) => text.replace(/[  ]/g, " ");
const inLanguage = (lang: "en" | "de" | "es", f: () => void) => {
  setLanguage(lang);
  try {
    f();
  } finally {
    setLanguage("auto");
  }
};

test("numbers follow the app's language, not the device's region", () => {
  assert.equal(resolveLocale("auto", "de-DE", ["de-DE"]).numbers, "de");
  assert.equal(resolveLocale("en", "de-DE", ["de-DE"]).numbers, "en");
  assert.equal(resolveLocale("es", "en-US", ["en-US"]).numbers, "es");
  // A language the app doesn't speak: English, and English numbers with it.
  assert.equal(resolveLocale("auto", "fr-FR", ["fr-FR"]).numbers, "en");
  assert.equal(resolveLocale("auto", "en-GB", ["de-CH", "en-GB"]).numbers, "de");
});

test("money in English, German and Spanish: marks, grouping, the sign and its space as Intl writes them", () => {
  inLanguage("en", () => {
    assert.equal(plain(money(11715, "EUR")), "€117.15");
    assert.equal(plain(money(123456, "EUR")), "€1,234.56");
    assert.equal(plain(money(-1250, "EUR")), "−€12.50");
    assert.equal(plain(money(500, "EUR", true)), "+€5.00");
    assert.equal(plain(money(2550, "USD")), "$25.50");
    assert.equal(plain(money(1500, "JPY")), "¥1,500");
  });
  inLanguage("de", () => {
    assert.equal(plain(money(11715, "EUR")), "117,15 €");
    assert.equal(plain(money(123456, "EUR")), "1.234,56 €");
    assert.equal(plain(money(-1250, "EUR")), "−12,50 €");
    assert.equal(plain(money(500, "EUR", true)), "+5,00 €");
    assert.equal(plain(money(2550, "USD")), "25,50 $");
  });
  inLanguage("es", () => {
    assert.equal(plain(money(11715, "EUR")), "117,15 €");
    // Spanish groups from five digits on.
    assert.equal(plain(money(123456, "EUR")), "1234,56 €");
    assert.equal(plain(money(1234567, "EUR")), "12.345,67 €");
    assert.equal(plain(money(-1250, "EUR")), "−12,50 €");
  });
});

test("a minus is a real one (U+2212), never Intl's hyphen; the rolling digits get it as the sign in front", () => {
  for (const lang of ["en", "de", "es"] as const)
    inLanguage(lang, () => {
      assert.ok(!money(-11715, "EUR", true).includes("-"), lang);
      assert.equal(leadingSign(-11715, "EUR", true), "\u2212");
      assert.equal(leadingSign(-11715, "EUR"), "\u2212");
      assert.equal(leadingSign(4200, "EUR", true), "+");
      assert.equal(leadingSign(4200, "EUR"), "");
      assert.equal(leadingSign(0, "EUR", true), "");
    });
  // A code Intl doesn't know as a currency gets a real minus too.
  inLanguage("en", () => assert.ok(money(-1250, "XYZ1").startsWith("\u2212")));
});

test("the pad's decimal key and the typed amount's sign come from the same format", () => {
  inLanguage("en", () => {
    assert.equal(decimalMark(), ".");
    assert.deepEqual({ ...moneyStyle("EUR"), gap: plain(moneyStyle("EUR").gap) }, { decimal: ".", sign: "€", signAfter: false, gap: "" });
    assert.equal(plain(moneyStyle("CHF").gap), " ");
  });
  inLanguage("de", () => {
    assert.equal(decimalMark(), ",");
    assert.deepEqual({ ...moneyStyle("EUR"), gap: plain(moneyStyle("EUR").gap) }, { decimal: ",", sign: "€", signAfter: true, gap: " " });
  });
  inLanguage("es", () => assert.equal(decimalMark(), ","));
});

test("a real keyboard on the pad: either mark is the decimal mark, the number pad's keys by where they are, Backspace and Delete", () => {
  const key = (key: string, code = "") => padKey({ key, code });
  assert.equal(key(","), ".");
  assert.equal(key("."), ".");
  assert.equal(key("7", "Digit7"), "7");
  // The number pad with Num Lock off (Windows) sends Home, End, …; on a Mac it's always digits.
  assert.equal(key("Home", "Numpad7"), "7");
  assert.equal(key("Delete", "NumpadDecimal"), ".");
  assert.equal(key(",", "NumpadDecimal"), ".");
  assert.equal(key("Backspace"), "back");
  assert.equal(key("Delete"), "back");
  assert.equal(key("a"), undefined);
  assert.equal(key("Enter", "NumpadEnter"), undefined);
  // Typing "12,5" then a comma again: one mark, two decimals at most.
  const typed = ["1", "2", ",", "5", ",", "0", "9"].reduce((text, k) => press(text, key(k)!, 2), "");
  assert.equal(typed, "12.50");
});
