/*
 * The app moved to another origin (app.config.ts, OLD_HOSTS and SITE_URL). The browser keeps each person's
 * keys and groups under the origin, so they don't come along by themselves: the old address hands them over
 * (src/platform/move.ts). This is the part with no page in it: the link that carries them, and the few lines
 * in the page's head that send a browser with nothing to move straight on. Tested in move.test.ts.
 */

/** Where the groups arrive on the new origin. */
export const MOVED_PATH = "/moved";
/** Set on the old origin once its groups have gone: from then on it sends every address on. */
export const MOVED_KEY = "split.moved";
/** On the old origin: forget that it moved, and offer the move again (a link from a move that didn't work). */
export const MOVE_AGAIN = "move-again";

/** What a move carries: everything after the #, never sent to a server. */
export interface Move {
  /** Device passes (`<space>.<token>`, the kit's transfer link): another device of the same member, one per group. */
  passes: string[];
  /** Groups only watched through a view link (`<space>.<token>`): watched on the new origin too. */
  views: string[];
  /** The pictures this device was taught, as the transfer link carries them (`pics.…`, pictures/taught.ts). */
  pics?: string;
  /** This device's own choices, where the new origin has none yet: the app's language and the icon picked for it. */
  prefs?: { lang?: string; icon?: string };
  /** Where the person was on the old origin (an invite link, a group): opened once the groups are in. */
  then?: string;
  /** Moved from the app on the Home Screen, which can't follow: the new origin says how to add it again. */
  fromApp?: boolean;
}

const b64url = (text: string) => btoa(String.fromCharCode(...new TextEncoder().encode(text))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fromB64url = (text: string) => new TextDecoder().decode(Uint8Array.from(atob(text.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0)));

const PASS = /^[A-Za-z0-9_-]{8,64}\.[A-Za-z0-9_-]+$/;

/** The address on the new origin that brings these groups in: `<to>/moved?app#<pass>,…,view.<pass>,pics.…,then.…`. */
export function moveLink(to: string, move: Move): string {
  const prefs = move.prefs && Object.keys(move.prefs).length ? `prefs.${b64url(JSON.stringify(move.prefs))}` : undefined;
  const parts = [...move.passes, ...move.views.map((v) => `view.${v}`), move.pics, prefs, move.then ? `then.${b64url(move.then)}` : undefined].filter(Boolean);
  return `${to.replace(/\/+$/, "")}${MOVED_PATH}${move.fromApp ? "?app" : ""}#${parts.join(",")}`;
}

/** What a `/moved` address carries, or undefined for any other address. Parts it doesn't know are left out. */
export function parseMove(href: string): Move | undefined {
  let url: URL;
  try {
    url = new URL(href, "http://no-origin.invalid");
  } catch {
    return undefined;
  }
  if (url.pathname.replace(/\/+$/, "") !== MOVED_PATH) return undefined;
  const move: Move = { passes: [], views: [], fromApp: url.searchParams.has("app") };
  for (const part of url.hash.slice(1).split(",")) {
    if (PASS.test(part)) move.passes.push(part);
    else if (part.startsWith("view.") && PASS.test(part.slice(5))) move.views.push(part.slice(5));
    else if (part.startsWith("pics.")) move.pics = part;
    else if (part.startsWith("prefs."))
      try {
        const prefs = JSON.parse(fromB64url(part.slice(6))) as Record<string, unknown>;
        move.prefs = Object.fromEntries(["lang", "icon"].flatMap((k) => (typeof prefs[k] === "string" && /^[a-z0-9-]{1,32}$/.test(prefs[k]) ? [[k, prefs[k]]] : [])));
      } catch {
        // Not one of ours: left out.
      }
    else if (part.startsWith("then."))
      try {
        const then = fromB64url(part.slice(5));
        // Only a place in this app: a path, never another site.
        if (then.startsWith("/") && !then.startsWith("//")) move.then = then;
      } catch {
        // Not one of ours: left out.
      }
  }
  return move;
}

/** The same place on the new origin: path, query and the part after the # (an invite's token), which the server never sees. */
export function sameOn(to: string, at: { pathname: string; search: string; hash: string }) {
  const query = new URLSearchParams(at.search);
  query.delete(MOVE_AGAIN);
  const search = query.toString() ? `?${query}` : "";
  return `${to.replace(/\/+$/, "")}${at.pathname}${search}${at.hash}`;
}

/**
 * For the page's head, before anything else loads. On an old host, in a browser tab (not the app on a Home
 * Screen, which can't be sent elsewhere), it sends the address on to the new origin when this browser
 * moved its groups already, or plainly has never kept anything here: nothing in localStorage and no
 * database of the kit's. Anything else is left to the app (move.ts), which looks at the groups themselves.
 * `window.__ocsMove` stands in for the hosts in the UI suite.
 */
export function moveHeadScript(from: readonly string[], to: string) {
  return `(function(m){try{if(m.from.indexOf(location.host)<0||matchMedia("(display-mode: standalone)").matches||navigator.standalone||new URLSearchParams(location.search).has(${JSON.stringify(MOVE_AGAIN)}))return;var go=function(){location.replace(m.to+location.pathname+location.search+location.hash)};if(localStorage.getItem(${JSON.stringify(MOVED_KEY)}))return go();if(localStorage.length||!indexedDB.databases)return;indexedDB.databases().then(function(d){if(!d.some(function(x){return x.name==="spaces-kit"}))go()},function(){})}catch(e){}})(window.__ocsMove||${JSON.stringify({ from, to })})`;
}
