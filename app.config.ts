/**
 * What the app is called, the same as the open protocol it speaks: change it here and the page title, the
 * manifest, the Home Screen name and every screen follow. (The Worker's name is in wrangler.jsonc and
 * the CLI's data directory in cli/index.ts; neither is shown to people.)
 */
export const APP_NAME = "Open Cost Split";
export const APP_TAGLINE = "Shared expenses on an open protocol";
export const APP_DESCRIPTION = "Split costs with friends: who paid, who owes whom, and the fewest payments to settle up. An open protocol: no accounts, works offline.";
/**
 * Where the app lives: link previews need absolute addresses (og:image, og:url), and the CLI's server
 * when it has none of its own. The picture is made by `pnpm og` (scripts/og.ts).
 *
 * Not to be changed lightly: each person's keys and groups are kept by the browser under this origin, so
 * on another one everybody starts empty. A local-first PWA's origin is part of its data: a move needs a
 * handover, OLD_HOSTS below and src/platform/move.ts.
 */
export const SITE_URL = "https://app.opencostsplit.app";
/**
 * Where the app lived before (the same Worker answers there): a browser that has groups there is offered
 * to move them to SITE_URL, one with none is sent on, links included (src/platform/move.ts).
 * costsplit.phil-czek.workers.dev until 2026-12-01.
 */
export const OLD_HOSTS: readonly string[] = ["costsplit.phil-czek.workers.dev"];
export const OG_IMAGE = {
  file: "/og.jpg",
  width: 1200,
  height: 630,
  type: "image/jpeg",
  alt: "The Open Cost Split icon and the words Who paid, who owes whom, beside a phone showing a group, Lisbon trip: you're owed €41.67 from 2 people",
} as const;
/** Where people can chip in for the server, from the bottom of Settings: outside the app, never anywhere else in it. */
export const SUPPORT_URL = "https://ko-fi.com/peetzweg";
/** Black and white. Light and dark page backgrounds (the browser's toolbars and the launch screens take them too), and the icon's own colour. */
export const THEME = { light: "#ffffff", dark: "#000000", accent: "#000000" };
