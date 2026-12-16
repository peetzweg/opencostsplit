import { fold, slips, tokens } from "../pictures/objects";
import { readLocal, writeLocal } from "../platform/local";

/**
 * The titles you use, for the chips under "What for?" (issue #3). Yours on this device: what you saved here
 * in any group, and what you added in the group that's open. Never what someone else wrote, never sent anywhere.
 *
 * Two kinds of chip. The usual ones, by how often and how lately (Groceries, Dinner, Taxi). And, as you type,
 * the one you're most likely typing: "Ros" offers "Rossmann", even if you wrote it once, months ago.
 */
export interface Used {
  /** As you last wrote it. */
  label: string;
  /** How many times. */
  n: number;
  /** When last (ms). */
  at: number;
  /** A picture you chose by hand for it, if you did. */
  concept?: string;
}

const KEY = "split.titles";
/** Enough for years of ordinary use; past that, what was used least lately goes. */
const MAX = 200;
const DAY = 86_400_000;

const keyOf = (label: string) => fold(label.trim()).replace(/\s+/g, " ");
/** Not worth suggesting: nothing, a dash, a number. */
const worth = (label: string) => /\p{L}/u.test(label);

export function usedTitles(): Used[] {
  try {
    const raw = JSON.parse(readLocal(KEY) ?? "[]") as unknown;
    if (!Array.isArray(raw)) return [];
    return raw.filter((u): u is Used => typeof u?.label === "string" && typeof u.n === "number" && typeof u.at === "number" && worth(u.label));
  } catch {
    return [];
  }
}

/** After a save: this title once more, now, with the picture chosen for it by hand (or none). */
export function remember(used: readonly Used[], label: string, concept: string | undefined, now = Date.now()): Used[] {
  const trimmed = label.trim().replace(/\s+/g, " ");
  if (!worth(trimmed)) return [...used];
  const key = keyOf(trimmed);
  const old = used.find((u) => keyOf(u.label) === key);
  // A picture chosen this time replaces the old choice; none chosen keeps it (typed by hand, not picked from a chip).
  const kept = concept ?? old?.concept;
  const next: Used = { label: trimmed, n: (old?.n ?? 0) + 1, at: now, ...(kept ? { concept: kept } : {}) };
  return [next, ...used.filter((u) => u !== old)].sort((a, b) => b.at - a.at).slice(0, MAX);
}

export function rememberTitle(label: string, concept: string | undefined) {
  writeLocal(KEY, JSON.stringify(remember(usedTitles(), label, concept)));
}

/**
 * The history with what you added in this group before there was one: those count too, so the chips are
 * there from the first time. What's remembered already wins (it knows the picture you chose).
 */
export function withAdded(used: readonly Used[], added: readonly { description: string; createdAt: number }[]): Used[] {
  const known = new Set(used.map((u) => keyOf(u.label)));
  const more = new Map<string, Used>();
  for (const e of added) {
    const label = e.description.trim();
    const key = keyOf(label);
    if (!worth(label) || known.has(key)) continue;
    const old = more.get(key);
    more.set(key, { label: old && old.at > e.createdAt ? old.label : label, n: (old?.n ?? 0) + 1, at: Math.max(old?.at ?? 0, e.createdAt) });
  }
  return [...used, ...more.values()];
}

/** Often and lately: a title used five times a month ago still beats one used once yesterday, not one used daily. */
const score = (u: Used, now: number) => u.n / (1 + Math.max(0, now - u.at) / (14 * DAY));

/** How well a title fits what's typed: 3 it starts with it, 2 one of its words does, 1 one slip away; 0 not at all. */
function fit(label: string, typed: string): number {
  const l = keyOf(label);
  const q = keyOf(typed);
  if (!q || l === q) return 0;
  if (l.startsWith(q)) return 3;
  const words = tokens(l);
  if (words.some((w) => w.startsWith(q))) return 2;
  // A slip ("Rosman", "Rossmnn"): only once there's enough typed to mean something.
  if (q.length >= 4 && !q.includes(" ") && words.some((w) => slips(w.slice(0, q.length), q, 1) <= 1)) return 1;
  return 0;
}

export interface Suggestions {
  /** What you're most likely typing, when you're typing. */
  complete?: Used;
  /** The usual ones, the best first. */
  usual: Used[];
}

/** Three chips at most: the one you're typing, then the usual ones. Never the title that's already there. */
export function suggest(used: readonly Used[], typed: string, now = Date.now(), most = 3): Suggestions {
  const here = keyOf(typed);
  const ranked = [...used].filter((u) => keyOf(u.label) !== here).sort((a, b) => score(b, now) - score(a, now));
  let complete: Used | undefined;
  if (here) {
    let best = 0;
    for (const u of ranked) {
      const f = fit(u.label, typed);
      if (f > best) [best, complete] = [f, u];
    }
  }
  const usual = ranked.filter((u) => u !== complete).slice(0, complete ? most - 1 : most);
  return { complete, usual };
}

/** The part of a suggestion that's already typed, and the rest: "Ros" + "smann". Undefined unless it starts with it. */
export function completion(label: string, typed: string): [typed: string, rest: string] | undefined {
  const t = typed.trimStart();
  if (!t || !fold(label).startsWith(fold(t)) || label.length < t.length) return;
  return [label.slice(0, t.length), label.slice(t.length)];
}
