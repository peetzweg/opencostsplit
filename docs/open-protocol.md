# Open Cost Split: the cost-split data and sync as an open protocol

Status: exploration, nothing built. Written 2026-11-26. Name: **Open Cost Split**, for the protocol and the app alike, at opencostsplit.app (decided 2026-11-27). Why not "Open Split" is in [`names.md`](names.md): it is taken three times over. A first draft of the spec is in [`spec.md`](spec.md).

## In short

- The idea holds up technically. The server already treats every client as a stranger, the rules already live in one plain module, and a second client (the CLI) already exists. What's missing is paperwork and five or six small changes, not a redesign.
- The honest risk is not technical. It is a spec nobody implements, plus an open, account-free endpoint that we pay for and answer for.
- Recommendation: **write the spec and the test vectors now, because they are cheap and make our own app better. Open the code next. Open the hosted endpoint to other people's web frontends last, and only behind tighter limits.** Never promise uptime, never federate.

## The pitch

Most cost-split apps are the same ledger under a different coat of paint. So publish the ledger: what a group is, what an expense is, how cents are divided, how a client talks to a server. Anyone can then build their own split app, CLI, bot or dashboard, and they all open the same groups. No registration and no API key: a group is reached by a secret link, and a device proves membership with a key it made itself.

What is open, in four layers:

| Layer | What it is | Open means |
| --- | --- | --- |
| **The spec** | Two documents: the wire protocol (`docs/protocol.md`, `spaces.v1`) and the app-level spec for cost splitting (`spec.md`) | Public, versioned, free to implement, with test vectors |
| **The reference core** | `apps/costsplit/src/core`: ops, reducer, validation, money, balances, settle-up. Plain TypeScript, no DOM | A published package under a permissive licence |
| **The hosted endpoint** | Our Worker at `app.opencostsplit.app` | Other clients may use it, within published limits, with no promise of uptime |
| **Self-hosting** | The Worker plus the kit, deployable to anyone's Cloudflare account | Possible once the kit is installable without a private token |

What is not open:

- **The Split app's look**: its UI, type, motion, and the name "Open Cost Split" for an app. Others bring their own twist; that is the point.
- **The data.** Open protocol does not mean open data. A group is readable only with its link or a member key.
- **Our Cloudflare account.** Using the hosted endpoint is a courtesy with limits, not a right.
- **The op log's shape as a general database.** The server accepts cost-split ops and nothing else.

## What already exists

This is nearly true today, by construction:

- **A wire protocol written for other languages.** `docs/protocol.md` covers identity, HTTP routes, links, the socket, ops and limits, and ends with a six-step minimal client.
- **Key-based auth with no registration.** A client makes its own member id and key; the space stores a hash (`docs/protocol.md`, "Identity"). There is nothing to sign up for and no app key to request.
- **The server validates everything.** Every op goes through `canApply` in `apps/costsplit/src/core/rules.ts`, called from `apps/costsplit/worker/index.ts`. A forged expense (a split that doesn't sum, a payer who isn't a member, a float) is refused with a sentence. The comment in `rules.ts` already names "a client that isn't ours" as an expected caller.
- **One core, three consumers.** The Worker, the PWA and the CLI import the same module. The CLI (`apps/costsplit/cli/index.ts`, 260 lines) is the proof that a second frontend works: same groups, same rules, different surface.
- **Deterministic money.** Integer minor units, a seeded largest-remainder split, a deterministic settle-up (`core/money.ts`, `core/balances.ts`). Two clients cannot disagree by a cent if they follow it.
- **Forward compatibility rules.** Op versions, "the server rejects what it doesn't know, reducers skip what they don't know" (README, "Changing ops later").
- **Export.** `GET /export` returns `spaces-kit/export@1`: space, members, every op.

## What must change to make it real

Ordered by how much each one blocks an outside implementer.

| # | Change | Today | Needed |
| --- | --- | --- | --- |
| 1 | **App-level spec** | The rules exist only as TypeScript and comments | `spec.md` finished: op kinds, body schemas, money and rounding, balances, settle-up, the icon field, unknown fields. Every "open question" in it decided |
| 2 | **Conformance suite** | 31 unit tests tied to our code | Language-neutral JSON vectors: `(total, weights, seed) → owed`, `ops → balances`, `balances → transfers`, `op + context → accept / reject`. Our own tests run from the same files. This is what makes "compatible" checkable instead of claimed |
| 3 | **JSON Schema** | None | One schema per op body, generated from or checked against `parseExpense` / `parsePayment`. Schemas catch shape; the vectors catch arithmetic. Both are needed |
| 4 | **Unknown fields** | **Done 2026-11-26.** A body has exactly the fields the spec lists; anything else is refused. One optional object `x` (1 KB per op, short keys) holds a client's own data, and the fold merges it across edits, so a client that ignores it cannot drop it (`parseExtension`, `mergeExtension` in `core/ops.ts`; `spec.md` section 11) | Nothing more. Test vectors for it belong in the conformance suite (item 2) |
| 5 | **Licence and packaging** | The kit is `UNLICENSED`, private, on GitHub Packages behind a token. No `LICENSE` file | Spec under CC BY 4.0. Core and vectors under MIT or Apache-2.0, published to npm. The kit can stay private for step one; it must be public for self-hosting |
| 6 | **CORS** | None sent; the API is same-origin only (README, "Not in 1.0") | `Access-Control-Allow-Origin: *` on `/api/spaces/*` with `Authorization` allowed. Safe here because there are no cookies: a foreign page can only use keys it already holds. The socket is not subject to CORS but needs the same thought about the `Origin` header |
| 7 | **Links that survive a foreign frontend** | A link is `<origin>/join/<spaceId>#<token>`: the origin is both the server and the app | A third-party frontend on its own domain needs to say which server a group lives on. See "A group on someone else's server" |
| 8 | **Stability promise** | "Ops are stored forever", versioned bodies, `spaces.v1` subprotocol | A written rule: published op shapes never change; new shapes get a new `v`; the server keeps accepting old versions for at least N months after a new one; breaking wire changes mean `spaces.v2` served side by side |
| 9 | **Limits for a public endpoint** | Kit defaults: 100 000 ops and 100 MB per space, 20 working links per member and 200 per space (since 1.1.0), 3 new spaces per IP per hour (since 2026-12-01), an alert at 2000 a day, unused groups deleted after 30 days | Much smaller caps for cost splitting, and a kill switch. See "Who pays" |
| 10 | **An identifier for clients** | None | An optional `client` string on `hello` (name and version). Not auth, only so a bug report or a flood can be attributed |
| 11 | **Currency digits pinned** | Taken from the runtime's `Intl` (`currencyDigits` in `core/money.ts`), which can differ between runtimes and over time | A table in the spec, or the group's digits stored in `space.info` at creation |

Items 1 to 4 are worth doing even if nobody else ever shows up: they are a sharper description of our own app.

### Who pays, and abuse

The endpoint has no accounts, so there is nobody to bill and nobody to ban. Numbers from Cloudflare's Durable Objects pricing page (checked 2026-11-26):

| | Workers Free | Workers Paid |
| --- | --- | --- |
| Rows written | 100 000 a day, then writes fail | 50 million a month included, then $1.00 per million |
| Rows read | 5 million a day | 25 billion a month included |
| SQLite storage | 5 GB in total | 5 GB-month included, then $0.20 per GB-month |
| Requests | 100 000 a day | 1 million a month included, then $0.15 per million; incoming WebSocket messages count 20 to 1 |

What follows (my arithmetic from those limits and the kit's):

- **Honest use is close to free.** A group of five with 200 expenses is a few hundred rows and well under 1 MB. Ten thousand such groups fit in the paid plan's included amounts, at its roughly $5 a month minimum.
- **On the free plan, the failure mode is an outage, not a bill.** One abuser who fills the day's 100 000 written rows stops every group from saving until midnight UTC. Since 2026-12-01 the daily total of new groups is an alert, not a wall (owner's call: it must never stop creating for everyone), so a flood spread over many addresses could reach that ceiling; what brakes it is 3 new groups an hour per address, and what it leaves behind deletes itself after 30 days.
- **On the paid plan, the failure mode is a bill.** With kit defaults one IP may create 60 spaces an hour, and each may grow to 100 MB. That is far more than a cost-split group needs.
- **So for an open endpoint:** `maxBytes` around 5 MB and `maxOps` around 20 000 per group, the unknown-field hole closed (item 4), auto wrap-up of abandoned groups (`docs/wrap-up-later.md`), a daily budget after which creating is paused, and Turnstile on creation as the next step (already noted in `docs/NEXT.md`). Third-party frontends make the per-IP limit weaker in one way only: more people arrive, from more places.

### Privacy and the bearer-link model

- **The link is the password.** Whoever holds an invite link can join; whoever holds a member key is that member. This is fine for friends and is the product. It also means a third-party frontend sees every key and every expense of anyone who uses it. The spec has to say that plainly: choosing a frontend is trusting it with the group.
- **We are the data controller for the hosted endpoint.** Names and who-owes-whom are personal data, and there is no account to hang a deletion request on. The owner can delete a group; a member can leave but their name stays as a tombstone by design. An open endpoint needs a short privacy page and a contact address before strangers' apps point at it.
- **Money data, no money movement.** The protocol records debts; it never moves money. Say so in the spec and the terms. It keeps this well away from payment regulation, and it sets expectations when a balance is wrong.

### End-to-end encryption

The kit README already notes it fits later: bodies are opaque to the kit and tokens sit in the URL fragment. For an open protocol it changes the deal:

- **The server can no longer validate.** `canApply` would see ciphertext. It could still check membership, roles, sizes and rates. It could not check that a split sums.
- **Validation moves to every client**, which is exactly what the conformance suite is for. A client that folds an invalid op must skip it the same way every other client does, or balances fork. The reducer already does this (`groupReducer.apply` runs `parseExpense` and skips what fails), so the spec should make "reducers validate" a rule now, before E2EE needs it.
- **Edits of deleted entries** are refused by the server today using its `entries` table. Under E2EE that check becomes "last valid op in `seq` order wins", decided on the client.
- **It is also the abuse answer turned upside down:** an encrypted body is arbitrary bytes, so size caps become the only control.
- Prior art: Quits (below) already does cost splitting over an encrypted relay.

Verdict: do not block the open spec on E2EE, but write v1 so that a client never relies on the server having validated anything.

### A group on someone else's server

Three levels, in rising cost:

1. **Portability (do it).** A group can be exported from one server and imported into another. Export exists. Import does not: it needs a route that replays an export into a fresh space while keeping member ids, and it invalidates every old key and link, so everyone rejoins through claim links. That is acceptable for "our server is going away" or "I want to self-host".
2. **Many servers, one client (cheap, do it with the link change).** Each group lives on exactly one server; a client can hold groups from several. The CLI already takes the server from the first link it is given. The kit's client cannot yet: `configure({ baseUrl })` is once per process. The link has to carry the server when the frontend's origin is not the server's.
3. **Federation (never).** Servers replicating one group between them means distributed ordering, identity across servers and conflict resolution: Matrix's whole problem, for a ledger five friends share. One Durable Object per group giving one total order is the reason this system is simple.

### Governance and versioning

- **Start with a benevolent owner and a public repo.** The spec lives in git; changes are pull requests; the reference core and vectors are the tie-breaker when prose is unclear.
- **Borrow one rule from Nostr:** a change to the spec is accepted only when it is implemented in the reference core and in at least one other client, and has vectors.
- **Borrow one rule from AT Protocol lexicons:** a published op shape never changes its constraints. Optional fields may be added; anything else is a new version of the kind.
- **Version three things separately:** the wire protocol (`spaces.v1`, already a subprotocol), each op kind's body (`v`, already there), and the spec document (semver: a patch clarifies, a minor adds optional things, a major is a new op version or wire version).
- A foundation, a trademark policy or a standards body is far too much until there are several independent implementers.

### Open Spaces in general, or Open Cost Split specifically

The pattern generalises exactly as far as an app has **small, structured, validatable data**:

| App | Fits the pattern? | Why |
| --- | --- | --- |
| Cost split | Yes | A handful of op kinds, strict rules, a well-understood domain, many existing apps to be compatible with in spirit |
| Todo list | Yes, but nobody needs it | No one is asking for interoperable todo lists on our server |
| Live positions | Partly | The plan, yes. Live positions and route files need the live channel and files, which do not exist yet |
| Shared photos | No, for now | Storage cost and content liability on an open endpoint are a different order of problem |
| A shared board | No, for now | Many tiny edits, needs snapshots, and no natural canonical data model |

So: the **wire protocol is already generic** ("open spaces" is `docs/protocol.md` plus a licence). The **app-level spec is per app**, in the way AT Protocol separates the protocol from each app's lexicons. Do cost splitting alone first. Name ops so a second app can follow later without a rename (see the spec draft's open question on namespacing). Do not announce "Open Spaces" until a second app has a spec.

## Prior art

Facts below were checked on the web on 2026-11-26 unless marked otherwise.

| | What it is | What to learn |
| --- | --- | --- |
| **OpenDisplay** | Almost certainly what the owner meant by "open display": "an open standard and open firmware that lets any sender put pictures on any screen", for e-paper. "Senders generate the image; receivers display it. Two clean halves, one shared protocol, and either side can be swapped." The spec is open and the reference firmware is GPL-3; "no partner program required". A collaboration partner of the Open Home Foundation | The exact shape of this idea: a spec plus a working reference, and a one-line promise that either half is replaceable. It took off because hardware vendors ship it. Our equivalent of a vendor is another app author, and we have none yet |
| **AT Protocol lexicons** | A schema language ("similar to JSON-Schema") for records and RPC, named by reverse-DNS ids such as `app.bsky.feed.post`. "Once a Lexicon is published, it can never change its constraints"; breaking changes go under a new id | Separate the transport from per-app schemas. Freeze published shapes. Namespace op kinds by something we control |
| **Nostr NIPs** | Small numbered documents. A NIP should be "fully implemented in at least two clients and one relay", be optional and backwards-compatible, and "there should be no more than one way of doing the same thing" | The two-implementations rule, and keeping each document small. Also the warning: keys in clients with no accounts means spam is the permanent problem |
| **Matrix** | Rooms replicated across every participating homeserver; the spec is versioned `vX.Y`, endpoints versioned individually, and rooms have their own versions (1 to 12 so far) | Versioning the data separately from the API is right. Federation is the cost we are choosing not to pay |
| **ActivityPub** | W3C Recommendation, 23 January 2018: a client-to-server API and a federated server-to-server API | A standard on paper does not give compatibility: implementations diverged where the spec was loose. Hence vectors, not only prose. (The divergence is my reading, not checked today) |
| **Local-first, Automerge** | Ink & Switch's 2019 essay sets out ideals for software that keeps collaboration and ownership; Automerge is their CRDT library for JSON-like documents | We already meet most of the ideals with a server-ordered log instead of a CRDT, which is what makes server validation possible. The ideal we miss is "the long now": if our server goes, groups go. Export, import and self-hosting are the answer |
| **Splitwise API** | A real API, but closed in every way that matters here: OAuth or API key per user account, limits "established in the sole discretion of Splitwise", "not intended for commercial use", and you "may not use Splitwise Materials to create an application that replicates existing Splitwise functionality" | The marketing contrast writes itself: their terms forbid building another split app on it; ours would invite it |
| **Spliit** | Open source (MIT), about 3 100 GitHub stars, self-hostable with Docker, groups shared by link. Its README documents no public API and no data format | Open source is not an open protocol. People fork Spliit; they cannot build a different client for the same group. That gap is the opening |
| **IHateMoney** | Open source (a custom permissive licence), about 1 400 stars. A documented REST API: HTTP Basic with the project id and its code, or a bearer token; no user accounts. A bill is `{ payer_id, owers, amount, date, what, … }` | The closest existing thing to the idea: per-group secrets and a documented API. It is request-and-response with no offline story, and amounts are not integer minor units. Worth an importer |
| **Quits** | An open-source (AGPL-3.0) expense splitter on F-Droid that syncs through a public or self-hosted encrypted relay | The E2EE version of this idea already exists as an app. Read its protocol before designing ours. Also takes the name "Quits" |
| **OpenSplit / Open Split** | Three unrelated small projects: a GitHub org "OpenSplit" (2017, "Helps you to share your bills between friends"), a live web app at open-split.org ("an expenses solver for groups of people, without ads"), and a parked `.com` | The name is taken in this exact category. See `names.md` |
| **Splid, Settle Up, Tricount exports** | Per their store listings: Splid exports PDF, and Excel as a paid extra; Settle Up exports CSV by email. Tricount (owned by bunq) is reported by one comparison site to have removed its export; not confirmed | Export is where these apps are weakest, and it is one-way. A documented import format (`spaces-kit/export@1`, or a simpler CSV matching `core/csv.ts`) is a way in for people leaving them |

## Risks and objections

- **A spec nobody implements.** The likely outcome. Most "open protocols" from one small app have one implementation forever. Mitigation: only spend effort that pays off with a single implementation (spec, vectors, CORS), and be the second implementer ourselves: the CLI already is one, and a deliberately different second web frontend would prove the claim better than any document.
- **"It's just UI fluff" cuts both ways.** If frontends are interchangeable, ours is too. The polish of our app is the product; the protocol gives it away as a platform. That is fine if the goal is reach and a good story, and wrong if the goal is ever revenue from the app.
- **Compatibility freezes the model.** Today the core changes whenever the app wants (the `icon` field arrived in a UI polish pass; shares were cut from the UI in the same round). After publication every change is a negotiation with the past. Multi-currency, categories, receipts, recurring expenses, and itemised bills are all still ahead. Publishing v1 too early means either a stream of versions or a stuck product.
- **Mixed clients degrade each other.** One client supports shares, another does not, and its edit form flattens the split. One client writes an icon id another has no picture for. The spec can require "preserve what you don't understand on edit", but only vectors and goodwill enforce it.
- **Support load.** "My balance is wrong in someone else's app" arrives in our inbox, because the link says our domain.
- **Abuse.** See "Who pays". An account-free writable endpoint attracts it sooner or later, and the more it is advertised as open, the sooner.
- **Liability.** People settle real debts from these numbers. A rounding disagreement between two clients is a real argument between two friends. The terms need "no warranty, records only", and the vectors need to be thorough before anyone else is invited.
- **Trust in frontends.** A malicious or sloppy third-party frontend leaks keys and groups, and users will blame the protocol's name.
- **Lock-in to Cloudflare.** "Self-host" means "on your own Cloudflare account". That is honest but narrower than people expect from the word.

## Recommendation

**Now** (cheap, useful with one implementation, reversible):

- Finish the app-level spec from the draft and decide its open questions.
- Extract the conformance vectors and run our own tests from them.
- ~~Close the unknown-field hole.~~ Done 2026-11-26.
- Put "the reducer validates; never assume the server did" in writing.
- Pick the name and hold it (register nothing until the first public step).

**Next** (when the app has been used for a while and the model has stopped moving):

- Publish spec and core under open licences.
- Add CORS, the client identifier, the link format that names a server, and lower limits.
- Build one deliberately different frontend ourselves, in public, as the worked example.
- Write the one-page landing pitch and the terms and privacy page.

**Later** (only on demand from a real second implementer):

- Import, self-hosting docs with the kit public, JSON Schema published at a stable URL, a registry of known clients.
- E2EE as v2 of the op bodies.
- A spec for a second app, and with it the "Open Spaces" framing.

**Never:**

- Federation between servers.
- An uptime or retention promise on the free hosted endpoint.
- Accounts or API keys as a condition for using the protocol.
- Moving money.
- Opening photo or file storage on the account-free endpoint.

## First steps

Small and in order. Each one leaves the repo better even if the next never happens.

1. Decide the open questions marked in `spec.md` (unknown fields, currency digits, icon ids, edit-without-icon, kind namespacing).
2. Move the arithmetic cases from `core.test.ts` into JSON vector files (`split`, `fold`, `balances`, `settle`, `canApply`) and make the test file read them.
3. Change `parseExpense` and `parsePayment` to reject, or strip before storing, fields the spec does not name. Add vectors for it.
4. Pin currency digits in the spec and in `core/money.ts`.
5. Write JSON Schemas for the five op bodies and check them against the vectors in CI.
6. Add a `LICENSE` decision to this folder: CC BY 4.0 for the spec, MIT for core and vectors. Do not publish yet.
7. Add CORS headers to `handleSpacesApi` behind an option, off by default; turn it on for costsplit in a preview deploy and join a group from a page on another origin.
8. Settle the link format for foreign frontends and multi-server clients; update `docs/protocol.md`.
9. Lower costsplit's `maxOps` and `maxBytes`; add the daily create budget and the kill switch.
10. Build a second, tiny frontend (a read-only balances dashboard from a view link is enough) using only the spec, not the kit's client. Whatever the spec failed to say will show up here.
11. Only then: publish, name it, and write the landing page.

## Sources

- OpenDisplay: https://opendisplay.org/ and https://www.openhomefoundation.org/blog/welcoming-opendisplay-as-our-newest-collaboration-partner
- AT Protocol lexicons: https://atproto.com/guides/lexicon
- Nostr NIPs: https://github.com/nostr-protocol/nips/blob/master/README.md
- Matrix spec: https://spec.matrix.org/latest/
- ActivityPub: https://www.w3.org/TR/activitypub/
- Local-first software: https://inkandswitch.com/local-first/
- Splitwise API and terms: https://dev.splitwise.com/
- Spliit: https://github.com/spliit-app/spliit
- IHateMoney API: https://ihatemoney.readthedocs.io/en/latest/api.html
- Quits: https://f-droid.org/repository/browse/?fdid=nz.eloque.quits
- Open Split (existing): https://www.open-split.org/ and https://github.com/OpenSplit
- Splid and Settle Up listings: https://apps.apple.com/gb/app/splid-split-group-bills/id991473495 and https://apps.apple.com/cz/app/settle-up-7/id737534985
- Tricount export claim (unconfirmed): https://tripprof.com/en/blog/best-apps-track-split-group-trip-expenses/
- Cloudflare Durable Objects pricing: https://developers.cloudflare.com/durable-objects/platform/pricing/
