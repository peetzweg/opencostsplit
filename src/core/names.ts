/** A name split into what a person would call its letters: an emoji or an accented letter is one, however many code units it takes. */
const letters = (word: string): string[] => (typeof Intl.Segmenter === "function" ? [...new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(word)].map((s) => s.segment) : [...word]);
const upper = (letter: string | undefined) => (letter ?? "").toLocaleUpperCase();
const SUFFIX = /^(jr|sr|ii|iii|iv|phd|md|esq)\.?,?$/i;

/**
 * What stands in someone's avatar. Several words: the first letters of the first and the last ("Phil
 * Czek" is "PC"). One word: its first two letters ("Phil" is "Ph"). `more` adds a letter, for telling
 * two people apart whose initials would be the same.
 */
export function initials(name: string, more = 0): string {
  // A generational suffix or a degree isn't the last name: "Bartholomew Fitzgerald-Montgomery III" is "BF", not "BI".
  const all = name.trim().split(/\s+/).filter(Boolean);
  const words = all.length > 2 && SUFFIX.test(all.at(-1)!) ? all.slice(0, -1) : all;
  if (!words.length) return "?";
  const first = letters(words[0]!);
  if (words.length === 1) return upper(first[0]) + first.slice(1, 2 + more).join("");
  const last = letters(words.at(-1)!);
  return upper(first[0]) + upper(last[0]) + last.slice(1, 1 + more).join("");
}

/** Initials for everyone in a group, by id. Where two people would get the same, both get a third letter. */
export function groupInitials(people: readonly { id: string; name: string }[]): Map<string, string> {
  const plain = people.map((p) => initials(p.name));
  return new Map(people.map((p, i) => [p.id, plain.filter((x) => x === plain[i]).length > 1 ? initials(p.name, 1) : plain[i]!]));
}
