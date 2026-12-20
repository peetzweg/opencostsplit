import { onPushOpen, syncPush } from "spaces-kit/client";
import { icon, onIcon } from "../icon";
import { language, onLanguage } from "../i18n";
import { savePushPrefs } from "../push/prefs";
import { go } from "./router";

/**
 * The page's side of push notifications (who gets which: src/core/notify.ts; what they say: src/push/).
 *
 * - The service worker writes a notification in the app's language with the icon this device shows, which
 *   it can only know from the page: a copy goes to it at start and whenever either changes.
 * - Every group that wants notifications on this device has its subscription: after the browser replaced
 *   it (a new key, a group forgotten offline), groups that aren't opened would otherwise stay silent. A
 *   moment after launch, never in its way; it does nothing when no group here wants notifications.
 * - A notification tapped while the app is open: the kit's worker focuses the window and hands over where
 *   it goes, and the app goes there itself, with no reload.
 */
const save = () => void savePushPrefs({ lang: language(), icon: icon() });
save();
onLanguage(save);
onIcon(save);

onPushOpen(({ url }) => {
  const target = new URL(url, location.origin);
  // Not from under a form someone is typing in (the trays, the join screen mark themselves busy): the app is
  // in front now, and the group is a tap away.
  if (document.querySelector("[data-busy]")) return;
  if (target.origin === location.origin && target.pathname !== location.pathname) go(target.pathname);
});

addEventListener("load", () => setTimeout(() => void syncPush(), 3000), { once: true });
