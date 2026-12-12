import { HANDOFF_SECRET_KEY, handoffSecret, onSpacesChanged, postHandoff, store, takeHandoff } from "spaces-kit/client";
import { readLocal, writeLocal } from "./local";
import { isIosSafari } from "./pwa";
import { createStore } from "./store";

/*
 * The groups go along when the app is added to the Home Screen (the kit's handoff, src/handoff.ts there).
 *
 * On iOS the app on the Home Screen has storage of its own: none of Safari's comes along, so it used to
 * open empty, and links open in Safari, not in it. What it does get is the manifest's start_url, which
 * Safari reads while the page loads. index.html's head script (vite.config.ts) puts a secret there; this
 * is the rest:
 *
 * - In a Safari tab on an iPhone or iPad: once the page is up, and while it's used, keep a transfer link
 *   for every shared group with the server, under that secret (one pass per group, for an hour; made
 *   again after 40 minutes, or when a group is shared).
 * - In the installed app: read the secret from the first address, take the link, add the groups.
 *
 * Nothing here knows about expenses: the app passes in how a link is added and what goes along with it.
 */

const installedNow = () => matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

/** Made again before the passes in it run out (an hour). */
const REFRESH_MS = 40 * 60_000;
/** What this browser last left with the server: when, and for which groups. */
const POSTED_KEY = "split.handoff.posted";
/** Set in Safari once the installed app took what it left: the app is on this phone. */
const APP_HERE_KEY = "split.handoff.appHere";
/** In the installed app: the secret it was opened with, until it has been used. */
const ARRIVING_KEY = "split.handoff.arriving";

// ---- Safari ----

/** The secret this page's manifest carries: whatever the head script found or made while the page loaded. */
const baked = isIosSafari && !installedNow() ? readLocal(HANDOFF_SECRET_KEY) : null;

/** In Safari: has the app on this phone's Home Screen taken our groups before? Then it's there, and links opened here belong there too. */
export const appHere = () => Boolean(readLocal(APP_HERE_KEY));

/**
 * In a Safari tab on iOS: keep a handoff with the server for the app that may be installed from here.
 * `extra`: more of the app's own to send along (the pictures it was taught). Does nothing anywhere else.
 */
export function keepHandoff(extra: () => string | undefined) {
  if (!baked) return;
  const secret = baked;
  let busy = false;
  let done = false;
  async function post() {
    if (busy || done || document.visibilityState !== "visible" || !navigator.onLine) return;
    const shared = (await store.spaces())
      .filter((s) => s.shared && s.key && !s.denied)
      .map((s) => s.id)
      .sort()
      .join(",");
    if (!shared) return;
    const last = JSON.parse(readLocal(POSTED_KEY) ?? "null") as { at: number; shared: string; secret: string } | null;
    if (last && last.secret === secret && last.shared === shared && Date.now() - last.at < REFRESH_MS) return;
    busy = true;
    try {
      const posted = await postHandoff(secret, { extra: extra() });
      if ("taken" in posted) {
        // The app on the Home Screen has them. A new secret on the next load, for an app added again.
        done = true;
        writeLocal(APP_HERE_KEY, String(Date.now()));
        writeLocal(HANDOFF_SECRET_KEY, null);
        writeLocal(POSTED_KEY, null);
      } else writeLocal(POSTED_KEY, JSON.stringify({ at: Date.now(), shared, secret }));
    } catch {
      // Offline, or the server refused (links made too fast, say): next time.
    } finally {
      busy = false;
    }
  }
  // Once the first screen is up and the page has a moment, then whenever it's back, when a group is shared (or
  // another arrives), and every minute while it's open. Only what changed, or is getting old, is sent again.
  setTimeout(() => void post(), 1500);
  let soon: ReturnType<typeof setTimeout> | undefined;
  onSpacesChanged(() => (clearTimeout(soon), (soon = setTimeout(() => void post(), 1000))));
  document.addEventListener("visibilitychange", () => void post());
  addEventListener("online", () => void post());
  setInterval(() => void post(), 60_000);
}

// ---- the installed app ----

/** Opened from the Home Screen with a secret in the address (start_url): kept until it has been used, and taken out of the address. */
if (installedNow()) {
  const secret = handoffSecret(location.hash);
  if (secret) {
    if (readLocal(ARRIVING_KEY) !== `done:${secret}`) writeLocal(ARRIVING_KEY, secret);
    history.replaceState(history.state, "", location.pathname + location.search);
  }
}

export type Arriving = "idle" | "taking" | "none";
/** Where the groups from Safari are: `taking` while they're on their way. */
export const arriving = createStore({ phase: "idle" as Arriving });

/** Taken, not yet added: the link is kept here until it has been, in case the connection goes in between. */
const LINK_KEY = "split.handoff.link";

/**
 * In the installed app: bring the groups Safari left for it, if it was opened with a secret. `accept`
 * adds a transfer link (and whatever the app sent along). Tried at launch, and again when the app comes
 * back or the network does, until something has arrived or the app has groups of its own.
 *
 * Safe without a press: a group this device is in already stays who it is (the kit refuses a pass for
 * another member, `otherMember`), and `onRefused` gets the sentence that says so.
 */
export function takeHandoffs(accept: (link: string) => Promise<{ added: number; failed: number; other?: string }>, onArrived: (added: number) => void, onRefused?: (other: string) => void) {
  if (!installedNow()) return;
  const pending = () => {
    const kept = readLocal(ARRIVING_KEY);
    return kept && !kept.startsWith("done:") ? kept : undefined;
  };
  let busy = false;
  async function take() {
    const secret = pending();
    const kept = readLocal(LINK_KEY);
    if ((!secret && !kept) || busy || !navigator.onLine) return;
    busy = true;
    arriving.set({ phase: "taking" });
    try {
      const link = kept ?? (await takeHandoff(secret!));
      if (secret) writeLocal(ARRIVING_KEY, link || (await store.spaces()).length ? `done:${secret}` : secret);
      if (link) {
        writeLocal(LINK_KEY, link);
        const { added, failed, other } = await accept(link);
        // Gone offline in between: the passes still work for a while, so try again then.
        if (!(failed && !added && !navigator.onLine)) writeLocal(LINK_KEY, null);
        if (added) onArrived(added);
        if (other) onRefused?.(other);
      }
    } catch {
      // No connection: when it's back.
    } finally {
      busy = false;
      arriving.set({ phase: "none" });
    }
  }
  void take();
  document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && void take());
  addEventListener("online", () => void take());
}
