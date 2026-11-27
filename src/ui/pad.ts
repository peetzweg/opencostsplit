/** The number pad's keys, and what typing on it does: no React here, so it can be tested on its own. */

export type Key = "0" | "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9" | "." | "back";

/** What a key does to an amount being typed ("12.5"): never more decimals than the currency has, never a second mark. */
export function press(text: string, key: Key, decimals: number): string {
  if (key === "back") return text.slice(0, -1);
  const [whole = "", fraction] = text.split(".");
  if (key === ".") return decimals === 0 || fraction !== undefined ? text : `${whole || "0"}.`;
  if (fraction !== undefined) return fraction.length >= decimals ? text : text + key;
  if (whole === "0") return key;
  return whole.length >= 7 ? text : text + key;
}

/**
 * What a key on a real keyboard means to the pad, if anything: a digit (the number pad's too, by where
 * it is, whatever Num Lock says), either decimal mark, Backspace or Delete. Anything else is left alone.
 */
export function padKey(e: Pick<KeyboardEvent, "key" | "code">): Key | undefined {
  if (/^\d$/.test(e.key)) return e.key as Key;
  const numpad = /^Numpad(\d)$/.exec(e.code);
  if (numpad) return numpad[1] as Key;
  if (e.key === "," || e.key === "." || e.key === "Decimal" || e.code === "NumpadDecimal" || e.code === "NumpadComma") return ".";
  if (e.key === "Backspace" || e.key === "Delete") return "back";
  return undefined;
}
