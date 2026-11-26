import { cloudflare } from "@cloudflare/vite-plugin";
import react from "@vitejs/plugin-react";
import { execSync } from "node:child_process";
import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";
import { APP_DESCRIPTION, APP_NAME, APP_TAGLINE, THEME } from "./app.config";

/** Short commit of the build, shown under Settings so you can tell which version a phone runs. */
const commit = (() => {
  try {
    return execSync("git rev-parse --short HEAD").toString().trim() + (execSync("git status --porcelain -- .").toString().trim() ? "+" : "");
  } catch {
    return "dev";
  }
})();

export default defineConfig({
  define: {
    __COMMIT__: JSON.stringify(commit),
    __BUILT_AT__: JSON.stringify(new Date().toISOString()),
  },
  // Reachable over Tailscale for phone testing, as in otomo.
  server: { allowedHosts: [".ts.net"] },
  plugins: [
    react(),
    {
      name: "app-name",
      transformIndexHtml: {
        order: "pre",
        handler: (html) => html.replaceAll("%APP_NAME%", APP_NAME).replaceAll("%APP_DESCRIPTION%", APP_DESCRIPTION).replaceAll("%THEME_LIGHT%", THEME.light).replaceAll("%THEME_DARK%", THEME.dark),
      },
    },
    // `cloudflare()` runs the Worker and its Durable Objects inside `vite dev`, the same as in production.
    cloudflare(),
    VitePWA({
      // Never reload under someone's finger: src/pwa.ts decides when a new version is swapped in.
      registerType: "prompt",
      pwaAssets: { config: true, overrideManifestIcons: true, includeHtmlHeadLinks: true, injectThemeColor: false },
      workbox: {
        // No webmanifest here: the plugin adds it, and a duplicate breaks the whole precache.
        // The objects (webp) and the display face (woff2) too: an expense has its picture with no network.
        globPatterns: ["**/*.{js,css,html,svg,png,ico,webp,woff2}"],
        globIgnores: ["**/apple-splash-*", "**/og.*"],
        // The first time the app is opened, the service worker takes the page over as soon as it has the
        // files, not at the next launch: an object that was never shown still loads with no network. (A
        // later version still waits until src/pwa.ts lets it in.)
        clientsClaim: true,
        // The API must always reach the Worker. Everything else is the app: /join/… and /g/… open offline too.
        navigateFallbackDenylist: [/^\/api\//],
      },
      manifest: {
        id: "/",
        name: `${APP_NAME} · ${APP_TAGLINE}`,
        short_name: APP_NAME,
        description: APP_DESCRIPTION,
        lang: "en",
        theme_color: THEME.accent,
        background_color: "#ffffff",
        display: "standalone",
        categories: ["finance", "productivity", "lifestyle"],
        shortcuts: [{ name: "New group", url: "/?new=1" }],
      },
    }),
  ],
  // One copy of React even when the kit is a `link:` to a checkout with its own node_modules.
  resolve: { dedupe: ["react", "react-dom"] },
});
