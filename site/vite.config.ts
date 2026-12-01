/**
 * The landing page (opencostsplit.app): a static folder, dist/, for GitHub Pages. Nothing of the app's bundle,
 * no service worker, no framework. The page is written at build time from copy/<lang>.ts by src/page.ts; the
 * one script (src/main.ts) only adds motion and a few presses.
 *
 *   pnpm site:dev       http://localhost:5291 (never 5173 or 5183: those are the app's)
 *   pnpm site:build     dist/, with CNAME, 404.html, robots.txt and the link preview picture
 *   pnpm site:preview   the built folder on http://localhost:5292
 *
 * Pictures, icons and the display face come from the app itself (../public, @fontsource), so the page looks
 * like the app and changes with it.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";
import { COPY, COSTS_BY_LANG } from "./copy/index.ts";
import { head, notFound, page } from "./src/page.ts";
import { SITE } from "./site.config.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const APP = join(HERE, "..");

/** The app's link preview picture, reused as is (made by `pnpm og`, scripts/og.ts): same name, same cake. */
const OG_FILE = join(APP, "public", "og.jpg");
const ogHash = () => createHash("sha256").update(readFileSync(OG_FILE)).digest("hex").slice(0, 10);

/** A JSON string literal that can sit inside an inline <script> (a "</script>" in it would end the element). */
const literal = (s: string) => JSON.stringify(s).replace(/</g, "\\u003c");

/**
 * On the 404 page, before anything else: a link to the app opened here by mistake (/join/…#secret, /transfer#…)
 * goes on to the app with its secret, and the analytics tag is never added to such an address (it would send
 * the whole URL, # included). Anywhere else the tag is added, the same as on every other page.
 */
const forward = `<script>(function(){var l=location;if(/^\\/(join\\/|transfer\\b)/.test(l.pathname)){document.documentElement.setAttribute("data-forwarding","");l.replace(${literal(SITE.app)}+l.pathname+l.search+l.hash);return}var t=document.createElement("template");t.innerHTML=${literal(SITE.analytics)};var s=document.createElement("script");[].forEach.call(t.content.firstChild.attributes,function(a){s.setAttribute(a.name,a.value)});document.head.appendChild(s)})()</script>`;

function landing(): Plugin {
  return {
    name: "landing",
    transformIndexHtml: {
      order: "pre",
      handler(html, ctx) {
        const lang = SITE.languages[0];
        const c = COPY[lang];
        const lost = ctx.filename.endsWith("404.html");
        const ogImage = `${SITE.url}/og.jpg?v=${ogHash()}`;
        return html
          .replace("%LANG%", c.lang)
          .replace(
            "<!--head-->",
            head(c, { path: "/", analytics: !lost, ogImage })
              .replace(/<title>.*<\/title>/, lost ? `<title>${c.notFound.title} · Open Cost Split</title>` : "$&")
              .replace('<meta charset="UTF-8" />', lost ? `$&\n    ${forward}` : "$&"),
          )
          .replace("<!--page-->", lost ? notFound(c) : page(c, COSTS_BY_LANG[lang]));
      },
    },
    generateBundle() {
      this.emitFile({ type: "asset", fileName: "og.jpg", source: readFileSync(OG_FILE) });
    },
    configureServer(server) {
      // The preview picture in dev, at the address the page names.
      server.middlewares.use("/og.jpg", (_req, res) => {
        res.setHeader("Content-Type", "image/jpeg");
        res.end(readFileSync(OG_FILE));
      });
    },
  };
}

export default defineConfig({
  root: HERE,
  base: "/",
  publicDir: join(HERE, "public"),
  plugins: [landing()],
  server: { port: 5291, strictPort: true, host: true, fs: { allow: [APP, join(APP, "../..")] } },
  preview: { port: 5292, strictPort: true, host: true },
  build: {
    outDir: join(HERE, "dist"),
    emptyOutDir: true,
    assetsInlineLimit: 0,
    rollupOptions: { input: { index: join(HERE, "index.html"), notFound: join(HERE, "404.html") } },
  },
});
