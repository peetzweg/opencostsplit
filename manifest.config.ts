import { APP_DESCRIPTION, APP_NAME, APP_TAGLINE, THEME } from "./app.config";
import { iconFiles, type IconId } from "./icons.config";

/**
 * One web app manifest per icon, the same app in each: only the icons differ (vite.config.ts writes them).
 *
 * No `theme_color`, on purpose. Chrome on Android (from M153, WebAppNavigationBarThemeColor) paints an
 * installed app's navigation bar, the strip behind the gesture handle, with the manifest's theme colour,
 * the one baked into the WebAPK at install. It doesn't follow the page or its theme-color meta, and a
 * manifest can't name a dark one (Chrome stopped reading `user_preferences.color_scheme.dark` in M127).
 * The black we had drew a black bar under the white page; white would draw a white bar under the dark
 * one. Without it Chrome leaves the bar to the system's own light or dark, near enough the page's in
 * both (#faf8fe and #0d0e12 on a stock Pixel). The status bar takes the page's theme-color meta tags.
 * Where Chrome lets an installed app draw to the edges (viewport-fit=cover, WebAppShortEdgesCutoutMode)
 * there is no bar at all, and the page's own safe-area padding keeps everything above the handle.
 * Handbook pwa/android-standalone.md; checked by scripts/system-bars.test.ts and the UI suite.
 */
export const webManifest = (id: IconId) => {
  const files = iconFiles(id);
  return {
    id: "/",
    start_url: "/",
    scope: "/",
    name: `${APP_NAME} · ${APP_TAGLINE}`,
    short_name: APP_NAME,
    description: APP_DESCRIPTION,
    lang: "en",
    // The launch screen while Chrome starts the app. There's only one: the light page's.
    background_color: THEME.light,
    display: "standalone",
    categories: ["finance", "productivity", "lifestyle"],
    shortcuts: [{ name: "New group", url: "/?new=1" }],
    icons: [
      { src: files.any192, sizes: "192x192", type: "image/png" },
      { src: files.any512, sizes: "512x512", type: "image/png" },
      { src: files.maskable, sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
};
