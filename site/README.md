# opencostsplit.app, the landing page

A static page for Open Cost Split: what it is, how it works, how to put it on your Home Screen, the idea, what "open" means here, what lives where, and how to support it (the Ko-fi pill right after the hero, its toast once that has scrolled away, and the bar's Support link lead there). It builds to a plain folder (`dist/`) for GitHub Pages at the apex domain. The app itself lives at https://app.opencostsplit.app.

```sh
pnpm site:dev       # http://localhost:5291 (never 5173 or 5183: those are the app's)
pnpm site:build     # typecheck, then dist/
pnpm site:check     # checks dist/: previews, CNAME, 404, analytics, nothing of the app's bundle; then in Chrome: first paint, layout shift, contrast, Ko-fi
pnpm site:preview   # dist/ on http://localhost:5292
```

## What's where

| Path | What |
| --- | --- |
| `copy/en.ts` | Every word on the page, and `COSTS` for "Support the project". A new language: copy it to `de.ts`, translate, add it to `copy/index.ts` and `SITE.languages` (the page is then built once per language, at `/de/`; `vite.config.ts` needs that loop added when the second language arrives) |
| `site.config.ts` | Addresses (site, app, repo, protocol, spec, licence, Ko-fi), the CLI's install line and whether it's live yet (`cli.ready`), the analytics tag |
| `src/page.ts` | The page as HTML, written at build time. The drawn screens are the app's own, in HTML with its tokens, type and pictures |
| `src/styles.css` | Imports the app's `tokens.css` and `type.css`, so the page follows the app's colours and display face |
| `src/main.ts` | Motion and presses only: things rising into view, the boop, the typed name, settling up, the install guide (loaded when its section is near), copy, and the Ko-fi pieces below. Loaded async, so it never holds back DOMContentLoaded (when the browser scrolls to a #link) |
| `src/kofi/` | Ko-fi, as on opendisplay.app, without a framework: `marks.ts` (Ko-fi's official cup and wordmark, inline SVG, regrouped so parts can move), `wake.ts` (the cup notices a mouse, leans, boops; the wordmark's letters hop), `toast.ts` (the pill again from the bottom, swipe or Esc to hide for the page view, nothing stored), `goto.ts` (the quick trip to a section, the same short length from anywhere). Written to be lifted into a shared package once a third app wants them |
| `public/` | `CNAME`, `robots.txt`, `sitemap.xml`, copied as they are |
| `brand/` | `kofi-mark.webp`, Ko-fi's official cup (161×130), unaltered: the app's Settings uses it for its quiet support line. The page itself draws Ko-fi's marks inline (`src/kofi/marks.ts`) |
| `404.html` | GitHub Pages serves it for any unknown address. A link to the app opened here by mistake (`/join/…#secret`, `/transfer#…`) goes on to the app, secret and all, before anything else runs, and the analytics tag is never added to such an address |
| `scripts/check.ts` | `pnpm site:check`, the built files: previews, structured data, `llms.txt`, the first-paint scripts, analytics, Ko-fi's marks |
| `scripts/check-browser.ts` | `pnpm site:check`, then in Chrome: the first paint with the script held back (nothing shows and then hides, nothing restyles, no shift; top, mid-page, #link; phone and desktop; less motion; slow CPU), layout shift scrolling through, contrast (4.5:1) in light and dark, the Ko-fi pill, toast, trip and cup |
| `../.github/workflows/pages.yml` | Builds, checks and publishes it on every push to `main` that touches it |

Nothing of the app's bundle is in it: no React, no service worker, no manifest. One script of our own (about 5 KB gzipped) and the install guide (`@spaces-kit/install-guide`, about 12 KB gzipped, loaded late). Pictures come from the app's `public/` and are copied and hashed by the build. The link preview picture is the app's own `public/og.jpg` (made by `pnpm og`), served at `/og.jpg?v=<hash>`. The build also writes `llms.txt` (what the site is, for language models and agents) from `site.config.ts`, and the head carries the site's name as WebSite structured data (deliberately not SoftwareApplication: Google wants ratings for that, and flags it without them).

## First paint

The first frame is already the right one: nothing shows and then hides, nothing restyles, nothing moves (the owner's rule, from opendisplay.app). Whatever depends on scroll, platform or motion is set before the first paint, in the head (`page.ts`, `FIRST_PAINT`): the hero's arrival (`data-ready`, only for more motion), the install guide's phone (`data-guide`, Android visitors get Android), the bar's button (`data-cta-here`) and no transitions until the stylesheet has applied (`data-settling`). A script at the end of the page (`barSync`) keeps the bar right from the first frame when the page opens scrolled. The display face is preloaded. Every line of text is at least 4.5:1 against what's behind it, in light and dark (the app's own colours, `src/styles/tokens.css`). `pnpm site:check` holds the page's script back in Chrome to check all of it.

## Motion

Off for anyone who asked for less motion. Otherwise, on the app's curves:

- the hero's lines rise one after another, the drawn screen comes up, and the figure rolls in digit by digit, like typed amounts in the app;
- a picture wobbles when it's pointed at or touched (a boop on the app's spring);
- step 1 types the group's name with the app's caret;
- step 3 pays each person, then the list gives way to "All settled" and the mugs clink: the app's one big moment, played once when it's scrolled to, again with "Play it again";
- Ko-fi's cup notices a mouse coming near and leans its way, boops on hover, and the wordmark's letters pass a hop along; on a phone it wakes once as it scrolls into view and boops when pressed (`src/kofi/wake.ts`, as on opendisplay.app; no steam, which was opendisplay.app's one exception).

## Claims

Every claim on the page, and why it's true. Change the code, check this table.

| Claim | True because |
| --- | --- |
| No accounts; join with a name | The kit: a device makes its own member id and key (`docs/protocol.md`, "Identity") |
| The server keeps only a fingerprint of your key | The space stores `SHA-256(key)` (protocol, "Identity") |
| A group starts on your device and nothing is sent until you share it | The kit's README, "Local first": a space reaches the server when it's first shared |
| Works offline; changes go out when there's a connection | Service worker and IndexedDB; offline is the same code path (README, "Local first") |
| One person, a group chat, or view only | The kit's link kinds: `personal`, `group`, `view` |
| The fewest payments, to the cent | `settle()` in `src/core/balances.ts`; integer minor units and a seeded largest-remainder split in `money.ts` |
| The server reads each group's history; not end-to-end encrypted | `canApply` in `src/core/rules.ts` runs on the Worker and reads every body |
| A shared group that nobody joins and nobody adds anything to is removed after 30 days; the app says when | The kit's unused rule (protocol, "Unused spaces"; `SpaceDO.alarm`, `deleteUnusedAfterMs`), from the first share; the app's line in the group with the date, louder in the last 3 days (`src/ui/group/Unused.tsx`), and the create line. A group only on the device is never removed, hence "shared" |
| Without the link or a member key, nobody gets in | Every request is checked against a member key or a link token (protocol) |
| The secret sits after the `#` and never ends up in a server's logs | Links are `/join/<id>#<token>`; a fragment is never sent in a request line |
| Export any group as a CSV | "Export as CSV" under People, for every member (`src/ui/people/PeopleScreen.tsx`); the CLI's `export` |
| spaces.v1: JSON over HTTPS and one WebSocket, written down for any language | `docs/protocol.md` |
| A web frontend of your own, a bot, a script opens the same groups | The API answers pages on any origin (CORS: `handleSpacesApi`, protocol "Calling from a web page"); spaces-kit's `apps/todo/scripts/e2e-cors.ts` creates, joins and syncs from a page on another origin. The CLI does it from a terminal (`cli/index.ts`); the protocol ends with a minimal client |
| The app has no analytics and sets no cookies | Nothing of the kind in `src/`, `worker/` or `index.html`; the protocol has no cookies |
| This page counts visits, without cookies | The owner's Plausible tag, cookieless |
| Records, not money | Nothing in the app moves money |
| Free | Nothing in the app is paid |
| Built by one person | The owner's own words, as in "Support the project" |

### True only once the app has moved

These are true when the landing page goes live with the move, not today:

- **"Open source, MIT"**, **"See the code"**, and the footer's GitHub, protocol, spec and licence links: they point at `github.com/peetzweg/opencostsplit`, which doesn't exist yet. The protocol (`docs/protocol.md`) and the spec (today `docs/opencostsplit/spec-draft.md`) have to be in that repo at the paths in `site.config.ts`, and a `LICENSE` at its root.
- **The CLI**: `brew install peetzweg/tap/opencostsplit`, then `ocs` (or `costsplit`). The formula goes in the owner's tap (github.com/peetzweg/homebrew-tap) until homebrew-core takes it, and isn't there yet. Until `SITE.cli.ready` is `true`, the page puts "Soon" by it.
- **app.opencostsplit.app**: every "Open the app" goes there.
- **A web frontend of your own**: the kit sends CORS headers since 2026-12-01; the deployed Worker does once it's deployed with that kit (the move's deploy).
- **Unused groups removed after 30 days**: the kit's rule since 2026-12-01, live with the same deploy. Groups shared before it get their 30 days from the first time they're opened after it.

### Left out, because they aren't true or can't be checked

- **End-to-end encryption**, or "the server can't read your expenses". It can and must, to validate.
- **Self-hosting**: the kit is on npm (`spaces-kit`), but the server is Cloudflare-only.
- **"Your data, only on your device"**: the server keeps each shared group's history.
- **"No limits"**: the kit has limits (ops and bytes per group, members per group, links that work per person and per group, groups per hour per address; a full group takes no new people). Since spaces-kit 1.1.0 they hold for its own changes (names, roles, settings) too. The app's manifest and page description said it until 2026-12-01; they don't any more.
- **Uptime or retention**: deliberately not promised (`docs/open-protocol.md`, "Never"). The unused rule says when a group is removed, not that any other is kept forever.

## Hosting

GitHub Pages serves the apex, `opencostsplit.app`, from the public repo; the app is at `app.opencostsplit.app` (a Cloudflare Worker, set up with the app's move). Owner's decision, 2026-12-01.

One-time steps:

1. **Verify the domain for the account** (before anything points at Pages, so nobody else can claim it): github.com → your Settings → Pages → "Add a domain" → `opencostsplit.app`. GitHub shows a TXT record: in Cloudflare DNS add `TXT _github-pages-challenge-peetzweg` with the value it gives, then press Verify.
2. **DNS in Cloudflare**, every record **DNS only (grey cloud)**. Proxied, GitHub can't see the domain or issue its certificate.

   | Type | Name | Content |
   | --- | --- | --- |
   | A | `@` | `185.199.108.153` |
   | A | `@` | `185.199.109.153` |
   | A | `@` | `185.199.110.153` |
   | A | `@` | `185.199.111.153` |
   | AAAA | `@` | `2606:50c0:8000::153` |
   | AAAA | `@` | `2606:50c0:8001::153` |
   | AAAA | `@` | `2606:50c0:8002::153` |
   | AAAA | `@` | `2606:50c0:8003::153` |
   | CNAME | `www` | `peetzweg.github.io` |

   With `www` pointing at Pages, GitHub redirects `www.opencostsplit.app` to the apex. Leave `app` to the Worker. If there's a CAA record, it must allow `letsencrypt.org`.
3. **Once the repo is public**: Settings → Pages → Source: **GitHub Actions** (the workflow is `.github/workflows/pages.yml`; it skips itself while the repo is private, so run it once by hand after this step). Custom domain: `opencostsplit.app` (the build's `CNAME` says the same).
4. **Enforce HTTPS** in Settings → Pages, once the box can be ticked. `.app` is on the browsers' HSTS preload list: the site only ever opens over https, so it is **unreachable until GitHub has issued its certificate**, usually minutes to an hour after DNS resolves. Plain http doesn't work at any point.
5. After the first deploy: `curl -sI https://opencostsplit.app/ | head -1`, `curl -s -A 'WhatsApp/2' https://opencostsplit.app/ | grep og:` and `curl -sI https://opencostsplit.app/og.jpg`.

GitHub Pages can't set response headers, so there is no Content-Security-Policy and no `X-Frame-Options` here. A CSP in a `<meta>` would have to allow `analytics.466920160.xyz` for `script-src` and `connect-src`.
