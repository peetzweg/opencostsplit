import { cloudflare } from "@cloudflare/vite-plugin";
import react from "@vitejs/plugin-react";
import { execSync } from "node:child_process";
import { defineConfig, type Plugin } from "vite";
import { VitePWA } from "vite-plugin-pwa";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { APP_DESCRIPTION, APP_NAME, OG_IMAGE, OLD_HOSTS, SITE_URL, THEME } from "./app.config";
import { moveHeadScript } from "./src/platform/move-link";
import { DEFAULT_ICON, ICONS, iconFiles, prePaintScript, SPLASH_SCREENS, splashFile, type IconId } from "./icons.config";
import { webManifest } from "./manifest.config";
import { handoffHeadScript } from "@peetzweg/spaces-kit/handoff";

/** Short commit of the build, shown under Settings so you can tell which version a phone runs. */
const commit = (() => {
  try {
    return execSync("git rev-parse --short HEAD").toString().trim() + (execSync("git status --porcelain -- .").toString().trim() ? "+" : "");
  } catch {
    return "dev";
  }
})();

/** The link preview picture's hash, in its address: a messenger that kept the old one fetches the new one. */
const ogHash = () => createHash("sha256").update(readFileSync(new URL(`./public${OG_IMAGE.file}`, import.meta.url))).digest("hex").slice(0, 10);

/** One manifest per icon (manifest.config.ts). */
const manifest = (id: IconId) => JSON.stringify(webManifest(id));

/**
 * The manifests (served in dev, written in the build), and the page's <link>s for the default icon and
 * the launch screens. Right after them, a few lines put back the icon this device chose, before the
 * page is drawn: no flash of the default in the tab, and the right one for "Add to Home Screen".
 */
function icons(): Plugin {
  const manifests = Object.fromEntries(ICONS.map((id) => [iconFiles(id).manifest, manifest(id)]));
  const files = iconFiles(DEFAULT_ICON);
  const splash = SPLASH_SCREENS.flatMap((screen) =>
    (["light", "dark"] as const).flatMap((mode) =>
      (["portrait", "landscape"] as const).map(
        (orientation) =>
          `<link rel="apple-touch-startup-image" media="screen and ${mode === "dark" ? "(prefers-color-scheme: dark) and " : ""}(device-width: ${screen[0]}px) and (device-height: ${screen[1]}px) and (-webkit-device-pixel-ratio: ${screen[2]}) and (orientation: ${orientation})" href="${splashFile(mode, orientation, screen)}">`,
      ),
    ),
  );
  const head = [
    `<link rel="icon" href="${files.favicon}" type="image/png" sizes="64x64">`,
    `<link rel="apple-touch-icon" href="${files.touch}">`,
    `<script>${prePaintScript()}</script>`,
    // The manifest <link>, added by a script and not written here: in a Safari tab on iOS its start_url carries a
    // secret, so the app added to the Home Screen can take this tab's groups (src/platform/handoff.ts). Safari takes
    // the first manifest link it sees, at once: one in the HTML can't be swapped afterwards. After the icon's script,
    // which names the manifest of the icon chosen here (data-manifest).
    `<script>${handoffHeadScript({ manifests: Object.fromEntries(ICONS.map((id) => [iconFiles(id).manifest, webManifest(id)])), href: files.manifest })}</script>`,
    ...splash,
  ].join("\n    ");
  return {
    name: "icons",
    transformIndexHtml: { order: "pre", handler: (html) => html.replace("<!-- %ICONS% -->", head) },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const body = manifests[req.url?.split("?")[0] ?? ""];
        if (!body) return next();
        res.setHeader("Content-Type", "application/manifest+json");
        res.end(body);
      });
    },
    generateBundle() {
      for (const [url, source] of Object.entries(manifests)) this.emitFile({ type: "asset", fileName: url.slice(1), source });
    },
  };
}

/**
 * The trays come after the first paint (src/ui/later.tsx), but on a first visit over a slow network a tray
 * tapped the moment the screen is up would wait for them (1.3 s on Slow 4G). So the page asks for them
 * at once, at low priority: they download beside the app without holding back its first paint, and are
 * there when the first tray is opened. Only fetched here, not run: that still happens after the paint.
 */
function preloadTrays(): Plugin {
  const WANTED = ["/src/ui/tray.tsx", "/src/ui/ExpenseTray.tsx", "/src/ui/NewGroup.tsx"];
  return {
    name: "preload-trays",
    apply: "build",
    transformIndexHtml: {
      order: "post",
      handler(html, ctx) {
        const chunks = Object.values(ctx.bundle ?? {}).filter((c) => c.type === "chunk");
        const files = new Set<string>();
        const add = (file: string) => {
          if (files.has(file) || html.includes(`/${file}"`)) return;
          files.add(file);
          const chunk = chunks.find((c) => c.fileName === file);
          for (const dep of chunk && chunk.type === "chunk" ? chunk.imports : []) add(dep);
        };
        for (const c of chunks) if (c.type === "chunk" && WANTED.some((m) => c.facadeModuleId?.endsWith(m))) add(c.fileName);
        const links = [...files].map((f) => `<link rel="modulepreload" crossorigin href="/${f}" fetchpriority="low">`).join("\n    ");
        return html.replace("</head>", `    ${links}\n  </head>`);
      },
    },
  };
}

/**
 * The display face (src/styles/type.css) is asked for as soon as the page is, not once the stylesheet has
 * been read and a heading drawn: on Slow 4G it arrived at 6 s and every heading and figure changed width
 * then. Only the Latin file: the rest of the alphabet is rarer and comes when a name needs it.
 */
function preloadFont(): Plugin {
  return {
    name: "preload-font",
    apply: "build",
    transformIndexHtml: {
      order: "post",
      handler(html, ctx) {
        const font = Object.values(ctx.bundle ?? {}).find((f) => f.type === "asset" && /bricolage-grotesque-latin-wght-normal.*\.woff2$/.test(f.fileName));
        if (!font) throw new Error("preload-font: the Latin display face isn't in the build");
        return html.replace("</head>", `    <link rel="preload" as="font" type="font/woff2" crossorigin href="/${font.fileName}">\n  </head>`);
      },
    },
  };
}

export default defineConfig({
  define: {
    __COMMIT__: JSON.stringify(commit),
    __BUILT_AT__: JSON.stringify(new Date().toISOString()),
    // Only for a debug build that tests updates on a phone (OCS_AWAY_MS=60000 pnpm build): a shorter
    // cooldown before an update may take over (src/platform/updates.ts). Never set for production.
    __AWAY_MS__: process.env.OCS_AWAY_MS ? String(Number(process.env.OCS_AWAY_MS)) : "undefined",
  },
  // Reachable over Tailscale for phone testing.
  server: { allowedHosts: [".ts.net"] },
  plugins: [
    react(),
    {
      name: "app-name",
      transformIndexHtml: {
        order: "pre",
        handler: (html) =>
          html
            .replaceAll("%APP_NAME%", APP_NAME)
            .replaceAll("%APP_DESCRIPTION%", APP_DESCRIPTION)
            .replaceAll("%THEME_LIGHT%", THEME.light)
            .replaceAll("%THEME_DARK%", THEME.dark)
            .replaceAll("%SITE_URL%", SITE_URL)
            .replace("%MOVE_SCRIPT%", moveHeadScript(OLD_HOSTS, SITE_URL))
            .replaceAll("%OG_IMAGE%", `${SITE_URL}${OG_IMAGE.file}?v=${ogHash()}`)
            .replaceAll("%OG_IMAGE_TYPE%", OG_IMAGE.type)
            .replaceAll("%OG_IMAGE_WIDTH%", String(OG_IMAGE.width))
            .replaceAll("%OG_IMAGE_HEIGHT%", String(OG_IMAGE.height))
            .replaceAll("%OG_IMAGE_ALT%", OG_IMAGE.alt),
      },
    },
    icons(),
    preloadTrays(),
    preloadFont(),
    // `cloudflare()` runs the Worker and its Durable Objects inside `vite dev`, the same as in production.
    cloudflare(),
    VitePWA({
      // Never reload under someone's finger: src/platform/pwa.ts decides when a new version is swapped in.
      registerType: "prompt",
      // The manifests and icons are the app's own (icons() above): one manifest per icon.
      manifest: false,
      workbox: {
        // The objects (webp) and the display face (woff2) too: an expense has its picture with no network.
        globPatterns: ["**/*.{js,css,html,svg,png,ico,webp,woff2}"],
        // Not the four icon sets: a device needs only the one it shows, and fetches it with the page.
        // Each file is kept the first time it's used (below), so the chosen icon is there offline.
        // Nor the objects' big pictures (256 px): with the 128s, every variant, every expense has its picture
        // offline; a 256 is kept the first time it's shown (scripts/objects.ts, ui/Thing.tsx). The precache
        // has a budget of its own (pnpm budget): raised when it gets tight, never met by dropping what's shown.
        globIgnores: ["**/apple-splash-*", "**/og.*", "icons/**", "objects/v1/*.256.webp"],
        runtimeCaching: [
          { urlPattern: ({ url }) => url.pathname.startsWith("/icons/"), handler: "StaleWhileRevalidate", options: { cacheName: "icons", expiration: { maxEntries: 40 } } },
          { urlPattern: ({ url }) => url.pathname.startsWith("/objects/v1/") && url.pathname.endsWith(".256.webp"), handler: "CacheFirst", options: { cacheName: "objects-256", expiration: { maxEntries: 600 } } },
        ],
        // The first time the app is opened, the service worker takes the page over as soon as it has the
        // files, not at the next launch: an object that was never shown still loads with no network. (A
        // later version still waits until src/platform/pwa.ts lets it in.)
        clientsClaim: true,
        // The API must always reach the Worker. Everything else is the app: /join/… and /g/… open offline too.
        navigateFallbackDenylist: [/^\/api\//],
      },
    }),
  ],
  // One copy of React even when the kit is a `link:` to a checkout with its own node_modules.
  resolve: { dedupe: ["react", "react-dom"] },
});
