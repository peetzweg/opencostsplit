import { acceptLink, acceptTransfer, createTransferLink, inviteUrl, lastName, openSpace, parseLink, peekSpace, publishSpace, store, type LocalSpace } from "@peetzweg/spaces-kit/client";
import { OLD_HOSTS, SITE_URL } from "../../app.config";
import { ICON_KEY, isIcon } from "../../icons.config";
import { groupReducer } from "../core/index.ts";
import { setIcon, icon as currentIcon } from "../icon";
import { setLanguage, LANGUAGES, type Lang } from "../i18n";
import { taught } from "../pictures/pictures";
import { rulesFromLink, rulesToLink } from "../pictures/taught";
import { readLocal, writeLocal } from "./local";
import { MOVE_AGAIN, MOVED_KEY, moveLink, sameOn, type Move } from "./move-link";
import { isIosSafari } from "./pwa";
import { createStore } from "./store";

/*
 * Open Cost Split moved from costsplit.phil-czek.workers.dev to app.opencostsplit.app (app.config.ts). The
 * same Worker answers at both, so every group, invite and pass is the same on either; what doesn't come
 * along is what the browser keeps under the origin: each person's keys and their copy of the groups.
 *
 * On the old origin:
 * - nothing kept here (a first visit, an invite link from before): the same address on the new origin,
 *   the part after the # included (index.html's head script, then `leaveOldOrigin` once the groups are read);
 * - groups here: the app runs as before and offers, once per launch, "Move my groups": groups only on this
 *   device are shared first (as yours alone), every change waiting to be sent is sent, and one transfer
 *   link (a single-use, one-hour device pass per group, the kit's "Use on another device") opens the new
 *   origin, which adds them as another device of the same person. Groups only watched go as their view
 *   links; the pictures it was taught, the language and the icon go along. Then this origin remembers it
 *   moved and sends every address on from then on;
 * - the app on a Home Screen can't be sent anywhere: it moves the same way, through the browser (Safari
 *   on iOS, where the new origin is added to the Home Screen with the groups by the handoff), and then
 *   keeps saying where the app is now and that its icon can go.
 */

/** The hosts, or a stand-in for them in the UI suite (scripts/move-ui.ts), which can also catch where the browser would be sent. */
const config: { from: readonly string[]; to: string; open?: (url: string) => void } = (globalThis as { __ocsMove?: { from: string[]; to: string } }).__ocsMove ?? { from: OLD_HOSTS, to: SITE_URL };

/** Where the app lives now. */
export const NEW_ORIGIN = config.to.replace(/\/+$/, "");
export const NEW_HOST = new URL(NEW_ORIGIN).host;
/** This page is on an address the app has left. */
export const onOldOrigin = config.from.includes(location.host);

const standalone = () => matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

/** On the old origin: whether the groups here have gone, and whether to offer the move (once per launch). */
export const moving = createStore({ moved: Boolean(readLocal(MOVED_KEY)), offer: false });

/**
 * At launch, before anything is drawn. On the old origin in a browser tab with nothing to move (or moved
 * already): go to the same address on the new origin, and say so (true: draw nothing). Otherwise false,
 * and on the old origin the move is offered.
 */
export async function leaveOldOrigin(): Promise<boolean> {
  if (!onOldOrigin) return false;
  const query = new URLSearchParams(location.search);
  if (query.has(MOVE_AGAIN)) {
    // From the new origin, after a move that didn't bring everything: offer it again.
    writeLocal(MOVED_KEY, null);
    query.delete(MOVE_AGAIN);
    history.replaceState(history.state, "", location.pathname + (query.toString() ? `?${query}` : "") + location.hash);
    moving.set({ moved: false, offer: true });
    return false;
  }
  if (standalone()) return (moving.set({ offer: !moving.get().moved && (await movable()).length > 0 }), false);
  if (!moving.get().moved && (await movable()).length) return (moving.set({ offer: true }), false);
  location.replace(sameOn(NEW_ORIGIN, location));
  return true;
}

/** What's on this device, by what a move does with it. */
export async function plan() {
  const spaces = await store.spaces();
  const members = spaces.filter((s) => s.shared && s.key && !s.denied && !s.viewToken);
  const local = spaces.filter((s) => !s.shared && s.key && !s.denied);
  const views = spaces.filter((s) => s.viewToken && !s.denied);
  // Left, removed, signed out here or deleted: nothing to move, only this device's last copy.
  const gone = spaces.filter((s) => !members.includes(s) && !local.includes(s) && !views.includes(s));
  return { members, local, views, gone };
}
const movable = async () => {
  const { members, local, views } = await plan();
  return [...members, ...local, ...views];
};

export type MoveFailure = "offline" | "unsent" | "server";
export class MoveError extends Error {
  constructor(readonly why: MoveFailure) {
    super(why);
  }
}

/** Every change made here has reached the server (or there's nothing to send): the new origin reads the groups from there. */
async function sent(space: LocalSpace) {
  const peek = await peekSpace(space.id, groupReducer);
  if (!peek?.pending) return true;
  return openSpace(space.id, groupReducer).whenSynced(20_000);
}

/** The groups, and the little that's this device's own, as a link to the new origin. */
export async function moveLinkFor({ name, then = location.pathname + location.search + location.hash }: { name: string; then?: string }) {
  if (!navigator.onLine) throw new MoveError("offline");
  // Groups only on this device are put on the server first, with this device as their owner (as sharing does):
  // nobody else sees them until they're invited. That's the only way across: the new origin adds a group from the server.
  for (const s of (await plan()).local) await publishSpace(s.id, s.name || lastName.get() || name).catch(() => {});
  const { members, local, views } = await plan();
  // Shared just now, or not: a group still on this device only couldn't be published.
  if (local.length) throw new MoveError(navigator.onLine ? "server" : "offline");
  const all = await Promise.all(members.map(sent));
  if (all.includes(false)) throw new MoveError(navigator.onLine ? "unsent" : "offline");
  const made = members.length ? parseLink((await createTransferLink()).url) : undefined;
  const passes = made?.type === "transfer" ? made.passes.map((p) => `${p.spaceId}.${p.token}`) : [];
  // A pass the server didn't make leaves a group behind: not without saying so.
  if (passes.length < members.length) throw new MoveError(navigator.onLine ? "server" : "offline");
  const lang = readLocal("split.language");
  const prefs = { ...(lang && lang in LANGUAGES ? { lang } : {}), ...(readLocal(ICON_KEY) ? { icon: currentIcon() } : {}) };
  const here = then === "/" || then.startsWith("/?") ? undefined : then;
  return {
    url: moveLink(NEW_ORIGIN, { passes, views: views.map((s) => `${s.id}.${s.viewToken}`), pics: rulesToLink(taught.get().rules), prefs, then: here, fromApp: standalone() }),
    count: passes.length + views.length,
  };
}

/**
 * "Move my groups": make the link, remember the move, and open the new origin with it. In a tab, in place;
 * from the Home Screen, in the browser (Safari itself on iOS), and the app stays as it is.
 */
export async function moveGroups(name: string) {
  const { url } = await moveLinkFor({ name });
  writeLocal(MOVED_KEY, JSON.stringify({ at: Date.now(), to: NEW_ORIGIN }));
  moving.set({ moved: true, offer: false });
  if (!standalone()) return location.replace(url);
  openOutside(url);
}

/** From the app on the Home Screen: the new origin in the browser, where it can be added. Safari itself on iOS (17 and later), not a page inside the app. */
export function openOutside(url = `${NEW_ORIGIN}/`) {
  if (config.open) return config.open(url);
  location.href = isIosSafari && url.startsWith("https:") ? `x-safari-${url}` : url;
}

// ---- the new origin ----

/** Where a move that didn't bring everything is tried again: the old origin, which offers it once more. */
export const moveAgainUrl = () => `${location.protocol}//${config.from[0]}/?${MOVE_AGAIN}`;

/**
 * Bring in what a move carries. A group this device has already (moved before, from another copy of the old
 * app: Safari and the Home Screen on one iPhone) is left as it is, and its pass unused (it runs out).
 * Returns how many groups were added, how many were here already, and how many didn't work.
 */
export async function arriveMoved(move: Move) {
  const spaces = await store.spaces();
  const have = new Set(spaces.filter((s) => s.key && !s.denied && !s.viewToken).map((s) => s.id));
  const seen = new Set(spaces.filter((s) => !s.denied).map((s) => s.id));
  const passes = move.passes.filter((p) => !have.has(p.split(".")[0]!));
  const joined = passes.length ? await acceptTransfer(`/transfer#${passes.join(",")}`) : { added: 0, failed: 0 };
  let watched = 0;
  let failed = joined.failed;
  for (const view of move.views) {
    const [spaceId, token] = view.split(".") as [string, string];
    if (seen.has(spaceId)) continue;
    await acceptLink(inviteUrl(spaceId, token)).then(
      () => watched++,
      () => failed++,
    );
  }
  const rules = move.pics ? rulesFromLink(`#${move.pics}`) : [];
  if (rules.length && joined.added + watched) await taught.add(rules);
  // This device's own choices, where it has made none yet.
  const prefs = move.prefs ?? {};
  if (prefs.lang && prefs.lang in LANGUAGES && !readLocal("split.language")) setLanguage(prefs.lang as Lang);
  const iconChanged = Boolean(prefs.icon && isIcon(prefs.icon) && !readLocal(ICON_KEY) && prefs.icon !== currentIcon());
  if (iconChanged) setIcon(prefs.icon as Parameters<typeof setIcon>[0]);
  return { added: joined.added + watched, already: move.passes.length - passes.length + move.views.filter((v) => seen.has(v.split(".")[0]!)).length, failed, iconChanged };
}

/** After a move from the app on a Home Screen: the new origin says how to add it again, until that's done. */
export const WELCOME_KEY = "split.moved.welcome";
