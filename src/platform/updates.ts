/**
 * When the open page may reload into a downloaded version: the decision alone, with no service worker,
 * page or clock of its own, so it can be tested with fake time (updates.test.ts). src/platform/pwa.ts feeds
 * it the page's events and does the swap.
 *
 * The owner (2026-11-28): update at safe moments, never while someone is just flipping to another app
 * to check something and coming back. And (2026-12-14): never interrupt someone using the app; it should
 * be as snappy as possible. A launch never waits for a version and the screen never blanks while it's
 * being looked at: the new version takes over in the background (pwa.ts, `activateEarly`), and the next
 * launch simply is it. What's left here is the page that stays open for a long time.
 *
 * A moment is safe when nothing is `data-busy` and one of these holds:
 * - `away`: it has been hidden for AWAY_MS or more (a desktop tab in the background: its timers still run);
 * - `idle`: it's on screen but nobody has touched it for AWAY_MS (the desktop tab that stays open for
 *   days: it never gets a launch, so it would keep the old version for good).
 * Not just after a launch, nor on coming back after a while: that's exactly when someone is about to tap
 * (until 2026-12-14 both counted, and the screen went blank a second or two into a launch after a deploy).
 * A phone's page is frozen in the background, so it gets no `away`: it's new at its next launch.
 *
 * Every other tab must be at a safe moment too (`othersHold`): a reload must never throw away another
 * tab's open form.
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

/** Hidden or untouched this long, a reload is felt by nobody. Debug builds may shorten it (vite.config.ts). */
export const AWAY_MS = typeof __AWAY_MS__ === "number" ? __AWAY_MS__ : 10 * 60_000;

/**
 * A timer this much later than it should be was frozen with the page: a phone in the background, being
 * woken because someone is coming back, and its timers can run before the page says it's visible.
 * (A desktop tab in the background still gets its timers at least once a minute.)
 */
export const FROZEN_MS = 90_000;

export type Moment = "away" | "idle";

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

export function createUpdatePolicy(env: UpdateEnv, { awayMs = AWAY_MS } = {}) {
  /** The last sign that someone is looking: the launch, a touch, a key, or the app coming back on screen. */
  let lastSeen = env.now();
  let hiddenAt: number | undefined = env.visible() ? undefined : lastSeen;
  let ready = false;
  let swapping = false;
  let deciding = false;
  let awayTimer: ReturnType<typeof setTimeout> | undefined;
  let lastTick = lastSeen;

  function moment(): Moment | undefined {
    if (env.busy()) return undefined;
    const now = env.now();
    if (!env.visible()) return hiddenAt !== undefined && now - hiddenAt >= awayMs ? "away" : undefined;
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
      lastSeen = env.now();
      syncHold();
    },
    hidden() {
      hiddenAt = env.now();
      syncHold();
      clearTimeout(awayTimer);
      // A desktop tab's timers still run, slowly, while it's hidden: then it can be swapped before
      // anyone comes back, and arrives fresh. A phone's are frozen: it's new at its next launch.
      const due = env.now() + awayMs + 1000;
      awayTimer = setTimeout(() => env.now() - due < FROZEN_MS && void consider(), awayMs + 1000);
    },
    shown() {
      clearTimeout(awayTimer);
      const away = hiddenAt !== undefined && env.now() - hiddenAt >= awayMs;
      hiddenAt = undefined;
      lastSeen = env.now();
      syncHold();
      // Back after a while: look for a new version, to have it for the next launch. Not swapped now:
      // someone has just come back to use the app.
      if (away && !ready) env.check();
    },
    /** Every few seconds while open: time alone can make a moment safe (the idle tab), or busy can end. */
    tick() {
      const now = env.now();
      const late = now - lastTick > FROZEN_MS;
      lastTick = now;
      if (!late) void consider();
    },
    /** The swap didn't happen after all (it was refused or failed): wait for the next safe moment. */
    reset() {
      swapping = false;
    },
  };
}

export type UpdatePolicy = ReturnType<typeof createUpdatePolicy>;
