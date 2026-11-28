/**
 * When a downloaded version may take over: the decision alone, with no service worker, page or clock
 * of its own, so it can be tested with fake time (updates.test.ts). src/platform/pwa.ts feeds it the page's
 * events and does the swap.
 *
 * The owner (2026-11-28): update at safe moments, never while someone is just flipping to another app
 * to check something and coming back; then hand over gracefully, as if the app had started from scratch.
 *
 * A moment is safe when nothing is `data-busy` and one of these holds:
 * - `cold`: the app has just started, within SETTLE_MS, and nobody has touched it yet;
 * - `back`: the same, for an app that has come back after AWAY_MS hidden (as good as a fresh start);
 * - `away`: it has been hidden for AWAY_MS or more (a phone's Home Screen, another tab);
 * - `idle`: it's on screen but nobody has touched it for AWAY_MS (the desktop tab that stays open for
 *   days: it never gets a cold start or a long absence, so it would keep the old version for good).
 * A quick switch away and back is none of these: the app is exactly as it was left.
 *
 * Every other tab must be at a safe moment too (`othersHold`): the new version takes over all of them at
 * once, and a reload must never throw away another tab's open form.
 */

/**
 * Where the fresh app opens after a handover: the same group, but as a fresh start, on its first tab
 * (the top of the page comes with the reload). Settings, a tray over the list, opens as the list.
 */
export function freshPath({ pathname, search, hash }: { pathname: string; search: string; hash: string }): string {
  const [, first, id] = pathname.split("/");
  if (first === "g" && id) return `/g/${id}`;
  if (!first || first === "settings") return "/";
  return pathname + search + hash;
}

/** Away (or untouched) this long, coming back is treated like opening the app. Debug builds may shorten it (vite.config.ts). */
export const AWAY_MS = typeof __AWAY_MS__ === "number" ? __AWAY_MS__ : 10 * 60_000;
/** How long after a (re)start a found update may still take over, if nobody has touched the app. */
export const SETTLE_MS = 15_000;

/** `back`: the same as `cold`, for an app that has come back after the cooldown rather than been launched. */
export type Moment = "cold" | "back" | "away" | "idle";

export interface UpdateEnv {
  now(): number;
  visible(): boolean;
  /** Something on this page would lose typing in a reload (a form, a tray being typed in, the join screen). */
  busy(): boolean;
  /** Another tab is not at a safe moment (src/platform/pwa.ts asks the Web Lock). */
  othersHold(): Promise<boolean>;
  /** Tell the other tabs whether this one may be reloaded now. */
  hold(on: boolean): void;
  /** Hand over to the new version. Called once. */
  swap(moment: Moment): void;
  /** Look for a new version. */
  check(): void;
}

export function createUpdatePolicy(env: UpdateEnv, { awayMs = AWAY_MS, settleMs = SETTLE_MS } = {}) {
  let startedAt = env.now();
  let touched = false;
  /** The last start was a return after the cooldown, not a launch. */
  let returned = false;
  /** The last sign that someone is looking: a touch, a key, or the app coming back on screen. */
  let lastSeen = startedAt;
  let hiddenAt: number | undefined = env.visible() ? undefined : startedAt;
  let ready = false;
  let swapping = false;
  let deciding = false;
  let awayTimer: ReturnType<typeof setTimeout> | undefined;

  function moment(): Moment | undefined {
    if (env.busy()) return undefined;
    const now = env.now();
    if (!env.visible()) return hiddenAt !== undefined && now - hiddenAt >= awayMs ? "away" : undefined;
    if (!touched && now - startedAt < settleMs) return returned ? "back" : "cold";
    if (now - lastSeen >= awayMs) return "idle";
    return undefined;
  }

  const syncHold = () => env.hold(moment() === undefined);

  async function consider() {
    syncHold();
    if (!ready || swapping || deciding || !moment()) return;
    deciding = true;
    try {
      if (await env.othersHold()) return;
    } finally {
      deciding = false;
    }
    // Things may have moved while the other tabs were asked.
    const now = moment();
    if (!now || swapping || !ready) return;
    swapping = true;
    env.swap(now);
  }

  return {
    /** Is this tab at a safe moment right now (for a reload another tab started)? */
    safe: () => moment() !== undefined,
    moment,
    /** A new version is downloaded and waiting. */
    ready() {
      ready = true;
      void consider();
    },
    /** A tap, click or key press. */
    touch() {
      touched = true;
      lastSeen = env.now();
      syncHold();
    },
    hidden() {
      hiddenAt = env.now();
      syncHold();
      clearTimeout(awayTimer);
      // A desktop tab's timers still run, slowly, while it's hidden: then it can be swapped before
      // anyone comes back, and arrives fresh. A phone's are frozen: it's swapped on the way back instead.
      awayTimer = setTimeout(() => void consider(), awayMs + 1000);
    },
    shown() {
      clearTimeout(awayTimer);
      const away = hiddenAt !== undefined && env.now() - hiddenAt >= awayMs;
      hiddenAt = undefined;
      lastSeen = env.now();
      if (!away) return syncHold();
      // Back after the cooldown: as good as a fresh start.
      startedAt = env.now();
      touched = false;
      returned = true;
      if (ready) void consider();
      else {
        syncHold();
        env.check();
      }
    },
    /** Every few seconds while open: time alone can make a moment safe (the idle tab), or busy can end. */
    tick: () => void consider(),
    /** The swap didn't happen after all (it was refused or failed): wait for the next safe moment. */
    reset() {
      swapping = false;
    },
  };
}

export type UpdatePolicy = ReturnType<typeof createUpdatePolicy>;
