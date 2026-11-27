# Names for the open cost-split protocol

Checked 2026-11-26. Nothing was registered or reserved. Availability changes; check again before buying anything.

## In short

- **"Open Split" is taken**, three times, in this exact category. Don't use it.
- **Pick: Open Cost Split** (`opencostsplit`). It is the owner's own phrase, it says what it is, and it is the only friendly candidate that is free everywhere I looked: all four domains, npm, GitHub.
- **Runner-up: Common Tab**, if a warmer brand matters more than a clean sweep.
- The app keeps its own name ("Split"). The protocol name is for the spec, the package and the landing page.

## How it was checked

| What | How | Reads as |
| --- | --- | --- |
| `.org`, `.com` | `dig NS`, then `whois` | "not found" means unregistered |
| `.dev`, `.app` | `dig NS`, then Google Registry RDAP (`pubapi.registry.google/rdap/domain/…`) | 404 means unregistered, 200 registered |
| npm package | `npm view <name>` | E404 means free |
| npm scope | `registry.npmjs.org/-/org/<name>/package` (404 means no such org) and a `maintainer:<name>` search | A user account with that name and no packages would not show; the registry answers 401 for every user name, taken or not |
| GitHub | `gh api users/<name>`, plus a repo search for the rarer names | 404 means free |
| Products | Web search, and opening the sites where a domain was live | |

## Brainstorm

Thirty-six, grouped by flavour.

- **Open + the thing:** Open Split, Open Cost Split, Open Tab, Open Tally, Open Settle, Open IOU, Open Kitty, Open Expenses, Open Ledger, Open Dutch
- **The shared bill:** Common Tab, Shared Tab, Tabkit, One Tab, Round, Whip-round, Kitty, Potluck
- **Being even:** Quits, Quitt, Evens, Even Up, Square, Clean Slate, Fair Split, Halves
- **Protocol-flavoured:** Splitspec, Splitproto, Splitkit, Splitwire, Splitlog, Splitbook, Split Protocol, Costsplit Protocol
- **Sayings:** Go Dutch, Chip In

Dropped without a full check: Open Ledger and Round (far too generic), Square (the payments company), Kitty and Potluck on their own (a terminal emulator; a common word), Tabkit and One Tab (read as browser tabs), Whip-round, Clean Slate, Halves and Chip In (idioms that don't travel).

## Shortlist

`free` = unregistered or not found. `taken` = registered. Dates are registration dates where whois gave one.

| Name | `.org` | `.dev` | `.app` | `.com` | npm package | npm scope | GitHub |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **opensplit** | taken (2024), a live rival | free | taken | taken (2019), parked | free | no org | **org `OpenSplit`**, since 2017 |
| **opencostsplit** | free | free | free | free | free | no org | free |
| **opentab** | taken (2014) | taken | taken | taken | free | **org exists** | user, since 2016 |
| **openkitty** | free | free | free | taken, listed for sale | free | no org | **org exists**, 64 repos |
| **commontab** | free | free | taken | taken, listed for sale | free | no org | free |
| **splitspec** | free | free | free | free | free | no org | free |
| **splitkit** | free | taken | taken | taken | **taken** | no org | free |
| **quits** | taken | taken | taken | taken | free | **org exists** | user |

What each one runs into:

**Open Split.** Taken where it counts.
- `opensplit.org` redirects to `open-split.org`, a live web app: "Open Split, an expenses solver for groups of people, without ads", with tabs made by link.
- The GitHub org `OpenSplit` ("Helps you to share your bills between friends") has four repos; the main one was last pushed in May 2026 and lists `opensplit.de` as its home.
- `opensplit.com` is parked; `opensplit.app` is registered and answers 503.
- Only `opensplit.dev`, the npm name and the hyphenated GitHub name `open-split` are free.
- Using it means sharing a name with two same-purpose projects and owning none of the obvious addresses.

**Open Cost Split.** Clean everywhere.
- No registration on any of the four domains, no npm package or org, no GitHub user, and no repository matching "open cost split".
- Web search finds no product by this name. It does find generic iOS apps called "Cost Split" and "CostSplit App", so the plain words are common, which is expected for a descriptive name.
- Matches what already exists: the app folder is `apps/costsplit` and the Worker is `costsplit`.
- Weakness: three words, thirteen letters, no charm.

**Open Tab.** Every domain is gone, the npm org exists, and there is an "OpenTab" app on Google Play: a shared running tab between two people. Same category. No.

**Open Kitty.** A kitty is the shared pot of money, which is exactly right, and three domains are free.
- The GitHub org `openkitty` exists (64 repositories, no description).
- The idiom is British; elsewhere it reads as cats, or as the kitty terminal emulator, which dominates search results.
- Charming, but people will not guess what it is.

**Common Tab.** The friendliest of the free ones: a tab everyone shares, and "common" as in commons.
- `.org` and `.dev` are free; `.app` is registered and `.com` is listed for sale.
- npm and GitHub are free. GitHub search shows about 36 unrelated repositories named after Android "CommonTabLayout" widgets.
- No product found. "Tab" can still be misread as a browser tab.

**Splitspec.** Free everywhere, and honest about being a spec. Dry, and it names the document, not the thing people join. A good name for the repository, a poor one for a landing page.

**Splitkit.** Fits next to spaces-kit, but the npm package `splitkit` is taken (an A/B-testing library) and three of four domains are registered. It also sounds like the kit, which is the private part.

**Quits.** Lovely word ("we're quits"), completely taken: all four domains, an npm org, and Quits, an open-source expense splitter on F-Droid that syncs through an encrypted relay. There is also "Quitt - shared expenses" on the App Store.

### Also checked, and set aside

| Name | Why not |
| --- | --- |
| evenup | All four domains registered; GitHub org with 47 repos |
| fairsplit | `.org`, `.app`, `.com` registered; GitHub user |
| opentally | `.org` and `.app` registered; GitHub org; npm org exists |
| openiou | `.com` registered in August 2026; GitHub org `openIOU` |
| opensettle | `.org` and `.com` registered |
| sharedtab | `.org`, `.dev`, `.app` free, but `.com` registered and a GitHub org `sharedtab` exists. Close second to Common Tab |
| godutch | `.org` and `.dev` free; `.app` and `.com` registered; GitHub user. The phrase is not kind to the Dutch |
| splitproto | Free on `.org`, npm and GitHub; no nameservers on the other three. Reads as a nickname, not a name |
| splitwire, splitlog, splitbook, evens, quitt, openexpenses | Each has a registered `.com` and an existing GitHub or npm name |

## The pick

**Open Cost Split.**

- It follows the pattern the owner pointed at (OpenDisplay: "open" plus the plain name of the thing).
- It is free on `.org`, `.dev`, `.app`, `.com`, npm and GitHub at once. Nothing else on the shortlist with a friendly meaning manages that.
- It is literal. Someone who reads the name knows what the protocol is for, which matters more for a spec than for an app.
- It collides with nothing in the category, where "Open Split", "Open Tab" and "Quits" all do.
- Handles: `opencostsplit.org` for the spec, `@opencostsplit/core` on npm, `github.com/opencostsplit`. One domain is enough; `.org` suits a protocol.

Against it: it is plain and a little long. That is acceptable for a protocol name that sits under apps with their own names. If the landing page needs warmth, the tagline can carry it.

If a real brand is wanted instead, take **Common Tab** (`commontab.org`), and accept that the `.com` and `.app` belong to someone else.

## Taglines

- One ledger, any app.
- Split costs in any app. Settle in all of them.
- Your group, your app, the same numbers.

## Landing page, three sentences

Open Cost Split is an open protocol for splitting costs with friends: one shared ledger that any app, command line or dashboard can read and write. There are no accounts and no API keys, just a secret link to your group, and every client follows the same published rules, so everyone sees the same balances to the cent. Use our app, bring your own, or build one this weekend from the spec and the test vectors.
