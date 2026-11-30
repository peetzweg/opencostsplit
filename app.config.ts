/**
 * What the app is called, the same as the open protocol it speaks: change it here and the page title, the
 * manifest, the Home Screen name and every screen follow. (The Worker's name is in wrangler.jsonc and
 * the CLI's data directory in cli/index.ts; neither is shown to people.)
 */
export const APP_NAME = "Open Cost Split";
export const APP_TAGLINE = "Shared expenses on an open protocol";
export const APP_DESCRIPTION = "Split costs with friends: who paid, who owes whom, and the fewest payments to settle up. An open protocol: no accounts, no limits, works offline.";
/**
 * Where the app lives: link previews need absolute addresses (og:image, og:url). Change it with the domain.
 * The picture is made by `pnpm og` (scripts/og.ts).
 */
export const SITE_URL = "https://costsplit.phil-czek.workers.dev";
export const OG_IMAGE = {
  file: "/og.jpg",
  width: 1200,
  height: 630,
  type: "image/jpeg",
  alt: "A Basque cheesecake with one slice pulled out, beside the words Open Cost Split",
} as const;
/** Black and white. Light and dark page backgrounds (the browser's toolbars and the launch screens take them too), and the icon's own colour. */
export const THEME = { light: "#ffffff", dark: "#000000", accent: "#000000" };
