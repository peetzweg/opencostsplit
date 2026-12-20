import { DEFAULT_ICON, iconFiles, isIcon, type IconId } from "../../icons.config.ts";
import { pushLang, type PushLang } from "./words.ts";

/**
 * What the service worker needs to know about this device to write a notification: the app's language
 * and the icon it shows. Both live in localStorage, which a worker can't read, so the page leaves a copy
 * in a cache of its own whenever either is set (and at every start). A worker that finds none writes in
 * English with the default icon.
 */
const CACHE = "ocs-push-prefs";
const URL_KEY = "/__push-prefs";

export interface PushPrefs {
  lang: PushLang;
  icon: IconId;
}

export async function savePushPrefs(prefs: PushPrefs) {
  try {
    const cache = await caches.open(CACHE);
    await cache.put(URL_KEY, new Response(JSON.stringify(prefs), { headers: { "Content-Type": "application/json" } }));
  } catch {
    // No Cache Storage (a private window, an old browser): the worker writes in English.
  }
}

export async function readPushPrefs(): Promise<{ lang: PushLang; icon: string }> {
  let raw: Partial<PushPrefs> = {};
  try {
    const hit = await (await caches.open(CACHE)).match(URL_KEY);
    if (hit) raw = (await hit.json()) as Partial<PushPrefs>;
  } catch {
    // Unreadable: the defaults.
  }
  return { lang: pushLang(raw.lang), icon: iconFiles(isIcon(raw.icon) ? raw.icon : DEFAULT_ICON).any192 };
}
