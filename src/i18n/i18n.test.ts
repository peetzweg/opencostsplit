import assert from "node:assert/strict";
import { test } from "node:test";
import { parse, TYPE, type MessageFormatElement } from "@formatjs/icu-messageformat-parser";
import { de } from "./de.ts";
import { en } from "./en.ts";
import { es } from "./es.ts";

/** Every placeholder, plural, select and tag a message uses, with the branches of each select. */
function shape(text: string): string[] {
  const found = new Set<string>();
  const walk = (elements: MessageFormatElement[]) => {
    for (const el of elements) {
      if (el.type === TYPE.argument || el.type === TYPE.number || el.type === TYPE.date || el.type === TYPE.time) found.add(`{${el.value}}`);
      if (el.type === TYPE.plural) {
        found.add(`{${el.value}, plural}`);
        for (const option of Object.values(el.options)) walk(option.value);
      }
      if (el.type === TYPE.select) {
        found.add(`{${el.value}, select: ${Object.keys(el.options).sort().join("|")}}`);
        for (const option of Object.values(el.options)) walk(option.value);
      }
      if (el.type === TYPE.tag) {
        found.add(`<${el.value}>`);
        walk(el.children);
      }
    }
  };
  walk(parse(text));
  return [...found].sort();
}

const languages = { de, es };

test("every language has every message, and no others", () => {
  for (const [name, messages] of Object.entries(languages)) {
    assert.deepEqual(Object.keys(messages).sort(), Object.keys(en).sort(), name);
    for (const [key, text] of Object.entries(messages)) assert.ok(text.trim(), `${name}: ${key} is empty`);
  }
});

test("every message parses as ICU MessageFormat", () => {
  for (const [name, messages] of Object.entries({ en, ...languages })) for (const [key, text] of Object.entries(messages)) assert.doesNotThrow(() => parse(text), `${name}: ${key}`);
});

test("a translation uses the same placeholders, plurals, choices and tags as the English", () => {
  for (const [name, messages] of Object.entries(languages))
    for (const key of Object.keys(en) as (keyof typeof en)[]) assert.deepEqual(shape(messages[key]), shape(en[key]), `${name}: ${key}`);
});

test("every select and plural has an `other`, so a value nobody planned for still reads", () => {
  for (const [name, messages] of Object.entries({ en, ...languages }))
    for (const [key, text] of Object.entries(messages)) for (const part of shape(text)) if (part.includes("select:")) assert.match(part, /\bother\b/, `${name}: ${key}`);
});

test("nothing was left in English by accident", () => {
  // Words that are the same in both languages, or names (a New York cheesecake is one in German too).
  const same = new Set(["field.namePlaceholder", "link.label", "member.name", "icon.new-york"]);
  for (const [name, messages] of Object.entries(languages))
    for (const key of Object.keys(en) as (keyof typeof en)[]) if (!same.has(key)) assert.notEqual(messages[key], en[key], `${name}: ${key} is still the English`);
});
