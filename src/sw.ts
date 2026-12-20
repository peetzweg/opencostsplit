/// <reference lib="webworker" />
/**
 * The app's service worker. Built by vite-plugin-pwa (`injectManifest`, vite.config.ts), which puts the list
 * of the build's files in `self.__WB_MANIFEST`.
 *
 * Offline and updates: the same as the worker the plugin used to make for us. Every file of the build
 * is kept (precache); the icons and the objects' big pictures the first time they're used; every
 * address that isn't the API opens the app. A new version waits until the page says it may take over
 * (SKIP_WAITING, src/platform/pwa.ts); the first one takes the page over at once.
 *
 * Push notifications: what a group sends (src/core/notify.ts) is written here, in this device's language
 * (src/push/render.ts). The kit shows it, opens the app at the group when it's tapped, and keeps the badge.
 */
import { handlePush } from "spaces-kit/sw";
import { clientsClaim } from "workbox-core";
import { ExpirationPlugin } from "workbox-expiration";
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from "workbox-precaching";
import { NavigationRoute, registerRoute } from "workbox-routing";
import { CacheFirst, StaleWhileRevalidate } from "workbox-strategies";
import { readPushPrefs } from "./push/prefs.ts";
import { renderPush } from "./push/render.ts";

declare const self: ServiceWorkerGlobalScope & { __WB_MANIFEST: (string | { url: string; revision: string | null })[] };

self.addEventListener("message", (event) => {
  if ((event.data as { type?: unknown } | null)?.type === "SKIP_WAITING") void self.skipWaiting();
});
clientsClaim();
precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();
// The API must always reach the Worker. Everything else is the app: /join/… and /g/… open offline too.
registerRoute(new NavigationRoute(createHandlerBoundToURL("index.html"), { denylist: [/^\/api\//] }));
registerRoute(({ url }) => url.pathname.startsWith("/icons/"), new StaleWhileRevalidate({ cacheName: "icons", plugins: [new ExpirationPlugin({ maxEntries: 40 })] }));
registerRoute(
  ({ url }) => url.pathname.startsWith("/objects/v1/") && url.pathname.endsWith(".256.webp"),
  new CacheFirst({ cacheName: "objects-256", plugins: [new ExpirationPlugin({ maxEntries: 600 })] }),
);

handlePush({
  render: async (message, { shown }) => {
    const { lang, icon } = await readPushPrefs();
    return renderPush(message, { lang, icon, shown });
  },
});
