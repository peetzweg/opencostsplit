import { conceptOf, doubled, fold, isIgnored, isOrdinaryWord, match, normalize, slips, tokens } from "./objects";

/**
 * What you teach it. Pick the coffee once for "Kolo" (your café) and from then on "Kolo", "kolo
 * coffee", "Kolo Kaffee" and "Kollo" are coffee, in every group, for years.
 *
 * A pick is kept as a rule: the description's distinctive word or words, the ones the tables don't know
 * ("kolo"), to the concept. Not the whole description, so "Kolo, Sonntag" is coffee too. Matching is
 * forgiving (case, accents, one slip in a word of five letters or more), and a longer rule beats a
 * shorter one: "kolo bakery" over "kolo". A new pick for the same words replaces the rule.
 *
 * The rules live on this device (IndexedDB), in every group, through updates, and go along when you
 * move to another device (the transfer link, `rulesToLink`). The expense itself stores the concept
 * (`icon`), so everyone in the group sees what you picked, and the group learns it too (`groupPicks`).
 */
export interface Rule {
  /** The words, folded: "kolo", "blue bottle". */
  key: string;
  concept: string;
  /** As you wrote them, for Settings → Your pictures: "Kolo". */
  label: string;
  /** When it was picked (ms). */
  at: number;
}

/** Days, months and times of day say when, not where: "Kolo, Sonntag" is still Kolo. */
const WHEN = new Set(
  [
    "monday tuesday wednesday thursday friday saturday sunday today yesterday tomorrow morning afternoon evening night week weekend january february march april may june july august september october november december",
    "montag dienstag mittwoch donnerstag freitag samstag sonnabend sonntag heute gestern morgen vormittag mittags nachmittag abend abends nacht woche wochenende januar februar marz april mai juni juli august september oktober november dezember",
    "lunes martes miercoles jueves viernes sabado domingo hoy ayer manana tarde noche semana finde enero febrero marzo abril mayo junio julio agosto septiembre setiembre octubre noviembre diciembre",
  ]
    .join(" ")
    .split(" "),
);

/** The words of a description worth a rule: not "the", not a first name, not a number or a day. */
const meaningful = (description: string) => tokens(description).filter((w) => {
  const f = fold(w);
  return f.length >= 2 && !/^\d+$/.test(f) && !isIgnored(f) && !WHEN.has(f);
});

/**
 * The words a pick for this description is remembered by: its name, the words that aren't ordinary
 * ones ("Kolo" of "Kolo coffee", "Edeka", "Zur Linde"). At most three. Undefined when there's no name:
 * a pizza picked for one "Dinner" is that dinner's (and its group's, `groupPicks`), not every dinner's
 * from now on. Nor for "–" or "12.50".
 */
export function keyFor(description: string): { key: string; label: string } | undefined {
  const names = meaningful(description)
    .filter((w) => !isOrdinaryWord(fold(w)))
    .slice(0, 3);
  if (!names.length) return;
  return { key: names.map(fold).join(" "), label: names.join(" ") };
}

/** One word of a rule in one written word: as it is, or one slip away when either has five letters or more ("Kollo"). */
const same = (rule: string, word: string) => rule === word || (Math.max(rule.length, word.length) >= 5 && Math.min(rule.length, word.length) >= 4 && (slips(rule, word, 1) <= 1 || doubled(rule, word) || doubled(word, rule)));

/** The rule that applies to a description, if any: every one of its words is there. The most specific wins, then the newest. */
export function ruleFor(description: string, rules: readonly Rule[]): Rule | undefined {
  const written = tokens(fold(description));
  if (!written.length) return;
  let best: Rule | undefined;
  for (const rule of rules) {
    const parts = rule.key.split(" ");
    if (!parts.every((p) => written.some((w) => same(p, w)))) continue;
    if (!best || parts.length > best.key.split(" ").length || (parts.length === best.key.split(" ").length && (rule.key.length > best.key.length || (rule.key.length === best.key.length && rule.at > best.at)))) best = rule;
  }
  return best;
}

/**
 * A hand pick, as a change to the rules: remembered by the description's words, replacing an older
 * rule for the same words. Picking what the tables would show anyway forgets the rule instead (it was
 * there to override them), so the list in Settings holds only what you really taught it.
 */
export function learn(rules: readonly Rule[], description: string, concept: string, at = Date.now()): Rule[] {
  const key = keyFor(description);
  if (!key) return [...rules];
  const kept = rules.filter((r) => r.key !== key.key);
  if (match(description).concept === concept) return kept;
  return [...kept, { ...key, concept, at }];
}

/**
 * What a group has picked by hand, by name: the latest pick for each normalised description. Every
 * member's device works it out from the same log, so they agree, offline too.
 */
export function groupPicks(expenses: readonly { icon?: string; description: string; createdAt: number; editedAt?: number }[]): Map<string, string> {
  const picks = new Map<string, [concept: string, at: number]>();
  for (const e of expenses) {
    const concept = conceptOf(e.icon);
    const name = normalize(e.description);
    if (!concept || !name) continue;
    const at = e.editedAt ?? e.createdAt;
    const old = picks.get(name);
    if (!old || at >= old[1]) picks.set(name, [concept, at]);
  }
  return new Map([...picks].map(([name, [concept]]) => [name, concept]));
}

// ---- the transfer link: the rules go along to the other device ----

/** The rules as one more part of a transfer link's fragment, which the kit leaves alone (`pics.…`). */
export function rulesToLink(rules: readonly Rule[]): string | undefined {
  if (!rules.length) return;
  // The newest 60: a link (and its QR code) stays a reasonable size.
  const text = [...rules]
    .sort((a, b) => b.at - a.at)
    .slice(0, 60)
    .map((r) => `${r.label}\t${r.concept}\t${r.at}`)
    .join("\n");
  const bytes = new TextEncoder().encode(text);
  return `pics.${btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")}`;
}

/** The rules in a transfer link, if it has any. */
export function rulesFromLink(hash: string): Rule[] {
  const part = hash
    .replace(/^#/, "")
    .split(",")
    .find((p) => p.startsWith("pics."));
  if (!part) return [];
  try {
    const b64 = part.slice(5).replace(/-/g, "+").replace(/_/g, "/");
    const text = new TextDecoder().decode(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));
    return text.split("\n").flatMap((line) => {
      const [label = "", concept = "", at = ""] = line.split("\t");
      const key = keyFor(label);
      return key && conceptOf(concept) ? [{ ...key, label: label.trim(), concept: conceptOf(concept)!, at: Number(at) || 0 }] : [];
    });
  } catch {
    return [];
  }
}

/** Two devices' rules together: for the same words, the newer pick. */
export function merge(mine: readonly Rule[], theirs: readonly Rule[]): Rule[] {
  const all = new Map<string, Rule>();
  for (const r of [...mine, ...theirs]) {
    const old = all.get(r.key);
    if (!old || r.at > old.at) all.set(r.key, r);
  }
  return [...all.values()];
}

// ---- kept on this device ----

/** Where the rules are kept. IndexedDB in the app; a Map in the tests. */
export interface Backend {
  read(): Promise<Saved | undefined>;
  write(saved: Saved): Promise<void>;
}
/** What is kept: the rules, and the concepts picked lately (the picker's second row). */
export interface Saved {
  v: 1;
  rules: Rule[];
  recent: string[];
}

const DB = "costsplit-pictures";
const STORE = "kept";
/** The app's own database, apart from the kit's: one record, read once at start, written on each pick. */
export function indexedDbBackend(): Backend {
  let db: Promise<IDBDatabase> | undefined;
  const open = () =>
    (db ??= new Promise((resolve, reject) => {
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    }));
  const run = <T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>) =>
    open().then(
      (d) =>
        new Promise<T>((resolve, reject) => {
          const req = fn(d.transaction(STORE, mode).objectStore(STORE));
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => reject(req.error);
        }),
    );
  return {
    read: () => run<Saved | undefined>("readonly", (s) => s.get("pictures")),
    write: (saved) => run("readwrite", (s) => s.put(saved, "pictures")).then(() => undefined),
  };
}

/** The rules as the app uses them: in memory for matching (synchronous, every render), kept in the backend. */
export function createTaught(backend: Backend) {
  let state: Saved = { v: 1, rules: [], recent: [] };
  let loaded = false;
  const listeners = new Set<() => void>();
  const emit = () => listeners.forEach((fn) => fn());
  // Changes made before the stored rules were read are kept and laid over them.
  const early: ((s: Saved) => Saved)[] = [];
  const ready = backend
    .read()
    .catch(() => undefined)
    .then((saved) => {
      let next: Saved = saved?.v === 1 && Array.isArray(saved.rules) ? { v: 1, rules: saved.rules.filter((r) => conceptOf(r.concept)), recent: Array.isArray(saved.recent) ? saved.recent : [] } : state;
      for (const change of early) next = change(next);
      state = next;
      loaded = true;
      emit();
      if (early.length) void backend.write(state).catch(() => {});
    });
  const change = (fn: (s: Saved) => Saved) => {
    state = fn(state);
    if (!loaded) early.push(fn);
    emit();
    return loaded ? backend.write(state).catch(() => {}) : ready;
  };
  return {
    ready,
    get: () => state,
    subscribe(fn: () => void) {
      listeners.add(fn);
      return () => void listeners.delete(fn);
    },
    /** The concept your rules give a description, if any. */
    conceptFor: (description: string) => ruleFor(description, state.rules)?.concept,
    /** Someone picked `concept` by hand for `description`. */
    pick: (description: string, concept: string, at = Date.now()) => change((s) => ({ ...s, rules: learn(s.rules, description, concept, at), recent: [concept, ...s.recent.filter((c) => c !== concept)].slice(0, 10) })),
    remove: (key: string) => change((s) => ({ ...s, rules: s.rules.filter((r) => r.key !== key) })),
    /** Rules from another device. */
    add: (rules: readonly Rule[]) => change((s) => ({ ...s, rules: merge(s.rules, rules) })),
  };
}
export type Taught = ReturnType<typeof createTaught>;
