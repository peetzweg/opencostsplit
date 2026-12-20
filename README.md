<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme/hero-dark.png">
  <img src="docs/readme/hero-light.png" alt="Open Cost Split. Split costs. Open protocol. No accounts. Who paid, who owes whom, and the fewest payments to settle up. A Lisbon trip of 3 people: Dinner €90.00, you paid; Taxi €25.00, Anna paid; Wine €30.00, Bob paid. Settled in 2 payments: Anna pays you €23.33, Bob pays you €18.34." width="1280">
</picture>

# Open Cost Split

Who paid, who owes whom, and the fewest payments to settle up. For trips, flats and dinners, with whoever was there.

**[Open the app](https://app.opencostsplit.app)** · [opencostsplit.app](https://opencostsplit.app) · [The protocol](docs/protocol.md)

Free. In your browser, or on your Home Screen.

## The idea

Most split apps are the same ledger in a different coat of paint. **So we published the ledger.**

What a group is, what an expense is, how a cent is divided and how a client talks to the server: written down, so anyone can build on it and open the same groups.

No accounts, ever. A link brings you in, and your device proves the rest.

Records, not money. Open Cost Split writes down who owes whom. It never moves a cent.

Publish the ledger, not the look.

Open Cost Split isn't a company. It's one person, Philip, who builds it and keeps it running.

## Open, in four ways

- **No accounts.** You join with a name. Your device makes its own key, and the server keeps only a fingerprint of it. No email, no phone number, no password, ever.
- **An open protocol.** Groups speak `spaces.v1`: plain JSON over HTTPS and one WebSocket, written down for any language ([docs/protocol.md](docs/protocol.md), and what an expense is in [docs/spec.md](docs/spec.md)). Build a web frontend of your own, a bot for your group chat or a script, and open the same groups.
- **Open source.** The app, its rules and the CLI are here, under the MIT licence. Read how a cent is divided ([`src/core/money.ts`](src/core/money.ts)); it's the same code the server runs.
- **A CLI, too.** The same groups from a terminal: add an expense, see who owes whom, export a CSV.

### Plainly, what lives where

- **On your device:** your groups and your keys. Everything works offline, and changes go out when there's a connection.
- **On the server:** each group's history: names, amounts, what for. The server reads it to check that every change adds up, so it isn't end-to-end encrypted. Without the group's link or a member's key, nobody gets in.
- **Unused groups:** a shared group that nobody joins and nobody adds anything to is removed after 30 days. The app says when, while there's time to keep it.
- **In the link:** the secret sits after the `#`, so it never ends up in a server's logs.
- **Notifications:** off until you switch them on for a group, on that device (People → Notifications). Then the server tells your phone, through Apple's, Google's or Mozilla's push service, when someone adds an expense you're in, records a payment with you, or joins. The push is encrypted for your device and padded to one size: the push service sees that something arrived, not what. Your phone writes the words.
- **Yours to take:** export any group as a CSV, any time.
- **Counting:** the app has no analytics and sets no cookies.

## The command line

```sh
brew install peetzweg/tap/opencostsplit
```

Then `costsplit`, or `ocs` for short:

```sh
ocs link '<link from the app>'          # your groups from the phone, on this computer too
ocs add 'Lisbon trip' 42.50 Dinner
ocs settle 'Lisbon trip'
ocs                                      # or just a menu
```

It asks for whatever is missing when you're at a terminal, and never asks in a script (`--json` on every command). Everything it does: [docs/cli.md](docs/cli.md).

## Support

It's free. If Open Cost Split saved you a spreadsheet, or an awkward talk about money, you can chip in for the domain and the server: **[Support on Ko-fi](https://ko-fi.com/peetzweg)**. It keeps it running and free for everyone, including the people who can't.

## How it works

- **The app** is a React PWA (`src/`). A group starts on your device, in IndexedDB, and nothing is sent until you share it. It installs to the Home Screen and works offline.
- **The server** is one Cloudflare Worker (`worker/`) with one Durable Object per group, each with its own SQLite. It's built on [spaces-kit](https://github.com/peetzweg/spaces-kit) (from npm), which does the sync, the invite links and the member keys.
- **The rules** live in one plain module, `src/core` (ops, money, balances, settle-up), used by the app, the CLI and the server alike. The server runs `canApply` (`src/core/rules.ts`) on every change, so a client can't write an expense that doesn't add up.
- **The CLI** (`cli/`) is a second client on the same core, and the proof that you can write a third.
- **The landing page** (`site/`) is a static page for opencostsplit.app, on GitHub Pages.

More: the protocol ([docs/protocol.md](docs/protocol.md)), the cost-split spec ([docs/spec.md](docs/spec.md)), why it's an open protocol at all ([docs/open-protocol.md](docs/open-protocol.md)).

## Run it yourself

Node 24 and pnpm 10.

```sh
pnpm install
pnpm dev                 # the app and its Worker (real Durable Objects, in workerd), with vite
pnpm test                # unit tests: core, translations, the CLI, the Worker
BASE=http://localhost:5173 pnpm e2e    # protocol, rules and the CLI against that server
pnpm cli                 # the CLI from source
pnpm site:dev            # the landing page
```

Against a production build: `pnpm exec vite build && pnpm exec vite preview`, then `BASE=… pnpm ui` (the UI suite, in headless Chrome, and WebKit if Playwright has it) and `pnpm budget`. CI runs all of it on every push (`.github/workflows/ci.yml`).

### Deploying

`pnpm run deploy` builds and runs `wrangler deploy` (`wrangler.jsonc`: the Worker `costsplit`, the `ExpenseGroup` Durable Object, the custom domain `app.opencostsplit.app` and its old workers.dev address). Deploying your own copy needs a Cloudflare account and your own domain in `routes`; `app.config.ts` has the app's address.

Push notifications need a VAPID key pair as Worker secrets (`SPACES_VAPID_PUBLIC_KEY`, `SPACES_VAPID_PRIVATE_KEY`, `SPACES_VAPID_SUBJECT`; how to make them: spaces-kit's README, "Push notifications"). Without them the app works the same and the Notifications switch isn't shown. Who gets told what is `src/core/notify.ts`; what the notification says, `src/push/`; the service worker, `src/sw.ts`.

The live app is deployed by hand, from a machine signed in with `wrangler login` (`pnpm run deploy`, not `pnpm deploy`: that is a pnpm command of its own). After a deploy, `pnpm hosts` checks that both of its addresses serve the same build and the same groups (it makes one throwaway group and deletes it). Deploying from CI would need a repository secret `CLOUDFLARE_API_TOKEN` (a token with "Edit Cloudflare Workers" on the account) and a workflow running `pnpm run deploy`; there isn't one yet.

### Releasing the CLI

Set `version` in `package.json`, then `git tag v1.2.3 && git push origin v1.2.3`. `.github/workflows/release.yml` builds the binaries, makes the GitHub Release and updates the Homebrew formula ([docs/cli.md](docs/cli.md#homebrew-and-releases)).

## Licence

[MIT](LICENSE). If you build on the protocol, bring your own name and your own look: that's the point.
