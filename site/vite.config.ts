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

/**
 * llms.txt (llmstxt.org): the site in a few lines for language models and agents, from the same settings and words
 * as the page, so its links can't drift. The protocol is open, so this mostly says where it's written down.
 */
function llms() {
  const c = COPY[SITE.languages[0]];
  return `# Open Cost Split

> ${c.meta.description}

Free and open source (MIT). No accounts: a device makes its own key, and a group is shared by a link. The server keeps each shared group's history to check every change; it is not end-to-end encrypted. It records who owes whom and never moves money.

- [The app](${SITE.app}): in a browser, or added to the Home Screen
- [Source code](${SITE.repo}): the app, its server, the CLI and this page
- CLI: \`${SITE.cli.install}\`, then \`${SITE.cli.alias}\` (or \`${SITE.cli.command}\`)

## The open protocol

- [spaces.v1](${SITE.protocol}): the wire protocol, JSON over HTTPS and one WebSocket, written down for a client in any language
- [Cost-split spec](${SITE.spec}): what the operations inside a group mean (expenses, payments, money)

## Optional

- [Licence](${SITE.license})
- [Support the project](${SITE.kofi})
`;
}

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
      // For whatever asks for /favicon.ico without reading the page (bookmarks, feed readers): the app's own (`pnpm icons`).
      this.emitFile({ type: "asset", fileName: "favicon.ico", source: readFileSync(join(APP, "public", "favicon.ico")) });
      this.emitFile({ type: "asset", fileName: "llms.txt", source: llms() });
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
  server: { port: 5291, strictPort: true, host: true, fs: { allow: [APP] } },
  preview: { port: 5292, strictPort: true, host: true },
  build: {
    outDir: join(HERE, "dist"),
    emptyOutDir: true,
    assetsInlineLimit: 0,
    rollupOptions: { input: { index: join(HERE, "index.html"), notFound: join(HERE, "404.html") } },
  },
});
