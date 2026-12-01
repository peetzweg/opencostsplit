# Dogfooding the kit: the cost-split app

Written 2026-11-26. `apps/costsplit` ([Open Cost Split](https://opencostsplit.app), https://app.opencostsplit.app) is the first real app on `@peetzweg/spaces-kit`. This is what building it turned up: what the kit got in the way of, what was changed, and what is still open for the next apps on the kit. It was written in the spaces-kit repo, so its paths are relative to that monorepo (`apps/costsplit` is this repo's root).

The app was built in two sessions. The first was cut off before it committed or wrote anything down, so the quirks it hit are reconstructed here from its kit diff and from the app code that works around the kit. The second session reviewed, finished, tested and deployed.

## In short

- The kit's model held. One space per group, ops folded by a shared reducer, `canApply` for the rules, placeholders and claim links for friends who haven't joined, tombstones for people who left: none of it needed bending. The whole app logic sits in `apps/costsplit/src/core` (plain TypeScript), imported by the Worker, the PWA and the CLI unchanged.
- Seven kit changes, all additive, all in the CHANGELOG under "Unreleased".
- Twelve things still open, most of them small. The three that the next apps will hit first: no PWA scaffold in the starter, no way to close a client, and joining isn't in the op log.

## Fixed in the kit

| # | Quirk | How it showed in the app | Fix |
| --- | --- | --- | --- |
| 1 | Only admins could invite, add placeholders, name them, or make claim links | Friends splitting costs are equals. Bob, who joined through Alice's link, could not add Carol by name or send her a link; every group would have needed the owner for each new person, or everyone made admin (who can then remove people and rename the group) | `config.inviteRole` on `SpaceDO`, default `"admin"`. With `"editor"`, editors invite, add and name placeholders, and make claim links for placeholders, for their own role at most. Claiming a member who has already joined (the lost-phone path), removing, roles, title and info stay with admins |
| 2 | `dispatch` always made the op's id itself | The leftover cent of a split goes to a person picked from the expense's id, so that it isn't always the same person and every device agrees. The form shows each share while typing, before the op exists, so the id has to exist first | `client.dispatch(kind, body, { id })`, with `uid()` to make one. The id's shape is checked on the device |
| 3 | `space.info` changed in a local-only space was neither stored nor shown | Changing the currency of a group that wasn't shared yet did nothing. (`space.title` had a special case; `space.info` had none.) | Both are handled the same way, and the list of spaces (`useSpaces`) is told |
| 4 | A title or info change showed only after the server confirmed it | Renaming a group offline changed nothing on screen until the phone was back online, unlike every app op | `view.space` is the stored row with this device's unconfirmed `space.title` / `space.info` on top; a refused change goes away again. The stored row keeps only what the server confirmed |
| 5 | `status` went on saying `live` after the phone lost its network | A socket doesn't notice for up to a minute. The status line said "Live" while changes piled up, which is exactly when the offline-first rule wants it to say otherwise | The client listens to the browser's `offline` / `online` events: `offline` at once, and a fresh connection the moment the network is back (instead of waiting out the reconnect backoff) |
| 6 | The server sent `ops` before `members` | Adding Carol by name: she appeared (unconfirmed op), vanished for a moment when the op came back (the client dropped its pending op, and the member list that includes her hadn't arrived), then reappeared. An open expense form lost her from the split in between | The member list is sent first, in `push` and in leaving. `docs/protocol.md` says so |
| 7 | A list of spaces could show nothing from inside a space without opening each one | The group list shows "you're owed €52.00" per row. `useSpaces` gives the stored rows only | `peekSpace(id, reducer)`: the fold of what this device has stored, with no socket and no client kept. See open item 2 for its limit |

After these: `apps/todo`'s suites pass unchanged, and so does `scripts/check-starter.sh`.

## Still open in the kit

Ordered by how soon the next app will trip over it.

1. **The starter has no PWA.** `docs/NEXT.md` says every app loads with no network, but `templates/starter` has no service worker, manifest, icons, update flow, install hint or full-height layout. The cost-split app copied a few hundred lines for it from earlier PWAs (`vite.config.ts`, `pwa-assets.config.ts`, `src/platform/pwa.ts`, `src/platform/viewport.ts`, the install hint, `public/_headers`, the base of `styles.css`). The next three apps will copy them again. They belong in the starter, or in a `templates/pwa` that the starter includes.
2. **A client never closes.** `openSpace` keeps one `SpaceClient` per space for the life of the page, socket included; only `forgetSpace` lets go of it, and `useSpace` doesn't on unmount. Open ten groups in a session and ten sockets stay open. It also makes `peekSpace` half an answer: a group that was never opened on this device (it arrived through a transfer link) has nothing stored to peek at, and one that others changed shows what this device last saw. The app now opens the 20 newest shared groups from the list screen, which is correct and wasteful. Wanted: reference-counted clients that close a while after the last subscriber leaves, or a one-shot "catch up and close". Snapshots (already on the roadmap) would make a cheap HTTP summary possible.
3. **Done (2026-11-28):** the space writes `member.join` and `member.claim` into the log when someone comes in or moves to a new device (`docs/protocol.md`, "Joins and claims in the log"); the feed reads the member list only for joins from before. Was: **Joining isn't an op.** Leaving writes `member.remove` to the log; joining, claiming and adding a device happen over HTTP and leave no trace in it. The activity feed has to invent "Bob joined" from `member.joinedAt` (`activityFeed` in `core/ops.ts`), and cannot say when a placeholder was claimed at all: `joinedAt` is when the name was added. A `member.join` op written by the server would fix both; old reducers skip unknown kinds.
4. **`space.role` is unset in a local-only space.** `view.members` already lists the device as owner, but `view.space.role` is `undefined` until the space is shared, so the app has `space.shared ? space.role : "owner"`. The README now says so; the kit should just set it.
5. **Done (review 2026-11-27):** whoever made a link lists and revokes it, and the People screen has "Links that work". Was: **Editors who may invite can't see or revoke what they made.** `GET /invites` and `DELETE /invites/:id` are admin-only, and `inviteRole` didn't change that. The app has no "links that still work" screen yet, so nobody has missed it. A member should at least be able to revoke their own links.
6. **No hook for "the server has it".** `dispatch` resolves when the op is on disk; `whenSynced` is for scripts and times out. A UI test (and a "sent" tick in a UI) wants to wait for one op to be confirmed. The UI suite raced on this: Alice's delete showed on her phone, Bob came back online, and his edit reached the server first and won. It now waits on `data-pending="0"` on the status element (always in the page, though it only says something when changes are waiting). Wanted: `dispatch(...).confirmed`, or `client.whenConfirmed(opId)`.
7. **Refused ops arrive untyped.** `rejected` holds `{ kind, body, reason }` with `body: unknown`, so the app has a switch that re-reads each body to say "Changing "Taxi home" didn't go through". A `describe(op)` next to the reducer would do; this is a pattern for the README, not an API.
8. **`canApply` has no state of its own.** "This expense was deleted in the meantime" needs an app table kept in `onApplied`, as the README says. It works and it's 15 lines, but every app with edit and delete writes the same `entries (id, type, removed)` table. A kit helper for "ids that exist" would remove it.
9. **`fileStorage` and two processes.** Known from 1.0. `cli watch` in one terminal and `cli add` in another share a directory without a lock.
10. **The first reload-after-rejection flake** noted in `NEXT.md` (todo's UI suite, once in 13 runs) didn't reproduce here, locally or against production. The race in item 6 has the same shape (a check made before the server had answered), so it may be the same thing in the test, not in the kit.
11. **Missing files fall back to `index.html` with the asset's cache header.** `not_found_handling: "single-page-application"` plus the `/assets/*` rule in `_headers` means a request for an old hashed chunk after a deploy gets the page, marked `immutable` for a year. Harmless for a one-bundle app (the service worker serves the old files anyway); it will bite an app with lazy chunks. Not the kit's doing, but the starter's `_headers` should carry a warning when it gets one.
12. **View links and names.** `NEXT.md` asked whether watchers should see member names. For cost splitting the answer is yes (`viewersSeeMembers: true`): balances without names are noise. It stays an app switch.
13. **Hooks start empty on every mount.** `useSpaces()` returns `undefined` and `useSpace()` reports `loading` for a moment each time a screen appears, even for data the page read seconds ago. With animated page changes that shows: the screen slides in empty and fills in a frame later. The app holds a page transition until the new screen has its data (160 ms at most, `settled()` in `src/platform/router.ts`) and keeps the list's balances in a module variable (`lastSummaries` in `Home.tsx`). Wanted: hooks that answer synchronously from what the client already holds.

## The README, read as an outside consumer

What was unclear, wrong or missing while building from it. Fixed in the README unless marked.

- "The package has four entry points" above a table of five. Fixed.
- `view.space` listed six fields. The app needed three more that weren't mentioned: `viewToken` (the only way to tell a watcher from a member), `name` (yours in this space), and the fact that `role` is unset before sharing. Added.
- Nothing said how `status` reacts to the network. Added, with fix 5.
- `dispatch`'s options were only mentioned under "Changing ops later" (`v`). It now has a row with `v` and `id`.
- Nothing said a client stays open. Added to `openSpace`, with `peekSpace` next to it.
- The roles section read as if "admins invite" were a law of the kit. It is now a default, with `inviteRole` explained where the links are.
- **Still missing:** a "what a screen needs" walk-through. The README lists the functions, and `apps/todo/src/App.tsx` "has every screen once" in one 600-line file. What an app author wants is the list of states each screen must handle: a group that isn't on this device, `denied` (removed or deleted, with the local copy still readable), a watcher, a local-only space, a claim link versus an invite versus a device link on the join screen, already being a member. The cost-split app's `Join.tsx` and `GroupScreen.tsx` handle them; the README should name them.
- **Still missing:** offline behaviour of the HTTP calls. Making a link, joining, leaving and deleting need a connection and reject with a network error whose message is the browser's. Every caller in the app wraps them with `navigator.onLine ? e.message : "That needs a connection."`. The kit could throw one recognisable error.
- **Still missing:** money. The README's `canApply` example uses `total` and `shares` without saying integers. An app that copies it and sends floats will pass the check on some devices and fail on others. One sentence would do: amounts are integers in minor units, and the server recomputes any derived split.
- **Wrong for this machine, not for the README:** `pnpm dev` runs todo on 5173, which another dev server uses here. `NEXT.md` says so in its dev notes; the cost-split app uses 5175.
- The "Start a new app" steps assume a separate repo. Inside this monorepo it's `workspace:*` and no `.npmrc`; `NEXT.md`'s plan said `cp -R ... ../cost-split`. Worth one line.

## What worked as documented

Worth saying, because these are the parts the next apps lean on hardest.

- **Local first.** A group is made, filled with expenses and placeholders, and only reaches the server when the first link is made. Everything made offline arrives in order and is accepted. No special code in the app.
- **Placeholders and claim links.** "Add Carol by name, split dinner with her, send her a link next week" is two kit calls. Her debts are hers when she joins.
- **Tombstones.** People who leave stay in the balances with no work in the app.
- **`canApply` with a shared rules module.** The same `parseExpense` runs in the form, in the CLI before sending, and in the Durable Object. A forged expense (a split that doesn't sum, a payer who isn't a member, a float, 5000 characters) is refused with a sentence, and the sentence is shown.
- **The CLI.** `configure({ baseUrl, storage: fileStorage(dir) })` and the same core: 260 lines for `link`, `join`, `ls`, `show`, `add`, `settle`, `export`, `watch`.
- **Transfer links.** Phone to installed app to CLI, the same member on each.
- **Deploy.** One Durable Object class, one rate-limit binding, no secrets.

## App-side lessons (not the kit's)

- **A scrolling flex column squashes its lists.** `.scroll { display: flex; flex-direction: column }` with a child that has `overflow: hidden` (a rounded list) shrinks the child to nothing once the content outgrows the screen, instead of scrolling. `.scroll > * { flex-shrink: 0 }`. This is what the first session was stuck on: the People screen's list was half hidden under the next section and the test couldn't tap a row.
- **Headless Chrome's offline mode holds WebSocket frames rather than closing the socket.** Good enough to test "offline, then sync"; it is not a real dropped connection.
- **Optimistic UI makes "gone from the screen" a weak test condition.** See open item 6.
- **Playwright's `getByText("Taxi home")` also finds the notice about the refused change to "Taxi home".** Tests should look in the list they mean.

## The polish pass (2026-11-26)

The UI was redone to feel native: screens that push and pop (View Transitions), sheets you can drag away (`motion`), one figure per screen, grouped lists, sync status only when there's something to say. **It needed no change to the kit**, and the app's core is untouched. One thing got in the way and was worked around in the app: item 13 above.

## Round 3: trays, a number pad, objects (2026-11-26)

After the owner used the polish pass on a phone: adding an expense is now a tray with the app's own number pad; "by amount" is per-person entry whose sum is the total; expenses have a picture (141 of Microsoft's Fluent 3D emoji, MIT, 434 KB as WebP, precached) picked from the description; the UI is black and white with Bricolage Grotesque for headings and figures. Again **no change to the kit**. The app's core gained one optional field, `icon` on an expense. Cut rather than left half-done: splitting by shares (the core still reads and checks it; the UI no longer makes it), the "Expense added" toast, per-group colour or emoji.

One finding for the starter's PWA setup (open item 1): with `registerType: "prompt"` the service worker doesn't control the page it was installed from until the next launch, so anything precached but not yet requested fails offline during the first session. `workbox.clientsClaim: true` fixes that without changing how updates wait.

## Round 4: the real keyboard, and motion that knows when to stop (2026-11-26)

Driven in the iOS 26 simulator (iPhone 17, Safari, software keyboard) with a throwaway XCUITest that taps points and types. `safaridriver` works against the simulator too, but shows no keyboard, and its taps only finish when the next command arrives. What the simulator showed that headless Chrome can't:

- **Place what floats by `visualViewport`, not by "page height minus keyboard".** In Safari the page's own height changes when the keyboard comes up (the toolbar folds into a pill), so `100dvh - (innerHeight - visualViewport.height)` put the tray's button under the bar above the keyboard. `top: visualViewport.offsetTop; height: visualViewport.height` is right. The viewport already ends above Safari's floating bar and address pill; no allowance is needed for them.
- **A translucent `background-color` on something fixed at the top edge tints Safari's status bar, and the tint stays** after the element is gone. A gradient of the same colour isn't sampled.
- The first time the keyboard shows in a fresh simulator it is a taller onboarding panel; measure on every `visualViewport` resize, never once.

Belongs in the starter's PWA base with the rest of `viewport.ts` (open item 1).

Motion: `src/platform/tier.ts` measures the frame rate (start, and each return to the foreground) and sets `full`, `light` (below 50 fps: Low Power Mode draws 30) or `none` (reduce motion) on `<html data-motion>`. Not verified on a phone in Low Power Mode; the simulator has no such mode, so the switch is tested with a 30 fps `requestAnimationFrame`.

## Round 5: the animation audit, and a checklist for the next app (2026-11-26)

Nobody could judge smoothness by eye that day, so every animated interaction was recorded frame by frame and looked at as a contact sheet: 48 interactions in headless Chrome (`pnpm -F costsplit motion`, CDP screencast, in each motion tier), and the keyboard flows in the iOS simulator (`xcrun simctl io booted recordVideo`, then `ffmpeg -vf mpdecimate,tile` to lay the changing frames out). The script also watches numbers on every frame: the tray's height against its content, things left flying, trays left in the page.

### What it found

| # | Glitch | Cause | Fix |
| --- | --- | --- | --- |
| 1 | The expense's picture was drawn twice while it flew into the list | The row hid its own copy with `visibility`, and the image's `onLoad` handler set `visibility` back | Hide by `opacity` (`src/platform/play.ts`) |
| 2 | Back, pressed while a screen was still sliding in, drew the group's name twice | The interrupted view transition cleaned up after the new one had started, and took its marks with it | A serial number per transition; marks come off before the next one starts (`src/platform/router.ts`) |
| 3 | Recording a payment left a coin hanging over the tabs for half a second | The coin took off for a row that's on another tab | No flight where there's nowhere to land; the fallback is shorter |
| 4 | Between tray steps, the old and new step lay on top of each other, and the title passed through "Who epid?nse" | A cross-fade of two layouts for the same 200 ms; a letter-by-letter morph between titles that share no letters | The old step is gone in 90 ms before the new one arrives; labels morph only when they begin the same way, otherwise they change with a short fade |
| 5 | Typing an amount, the currency sign and the caret jumped sideways while the digits glided | The rolling number animates inside its box; its neighbours are laid out at once | They follow by the same distance over the same time (`Typed` in `src/ui/Money.tsx`) |
| 6 | The button's label flew in from where the button used to be | A layout animation per letter ran when the button moved, not only when the label changed | `layoutDependency` on the label's text |
| 7 | The picture popped in again each time the amount step came back | The pop was a mount animation | It plays when the words point to a new picture, nothing else |
| 8 | With a group's first expense, the hero and the tabs appeared in one frame; so did "You're settled" in place of the figure | No transition for what turns up later | They fade in, once the screen has settled |
| 9 | The Settings tray grew while it was sliding in | A row that depends on an async answer (`storage.persisted`) arrived mid-slide | Asked ahead of time |
| 10 | **Simulator only:** the keyboard coming up sent the tray to the top of the screen, down again, and up | The visual viewport changes in steps (shrinks, pans, lets go), and the tray followed each step | The overlay glides between the measured heights while the keyboard is up. Not back to `100dvh`: Safari never finishes that transition and leaves the tray stranded, so going down it changes at once, behind the keyboard |
| 11 | **Simulator only:** the tray stood tall and empty for a moment, then snapped short | The pad left on focus, but WebKit doesn't repaint the page while the keyboard starts, so the height transition was over before a frame of it was drawn | The pad leaves when the keyboard is really up (`useKeyboardUp`). With a real keyboard it stays: nothing to make room for |
| 12 | A caret in the middle of "What for?" | A centred field with a placeholder | The placeholder goes while the field has the caret |

Checked and left alone: the tray's content is clipped at the bottom while the tray grows (that's the reveal); in the light and none tiers the tray takes its new height at once (on purpose).

### The checklist

Record, don't watch. For every interaction that moves, in every motion tier:

1. **Start and end.** Is the first frame the state before, and the last the state after, with no jump into or out of the animation?
2. **Nothing twice.** Anything that travels (a shared element, a flight) is on screen exactly once in every frame. Check what else can set the property you hide it with.
3. **Nothing left.** No clone, overlay, scrim or inert page after the last frame. Count them in the DOM.
4. **Layout holds still.** Does anything else move in the frame where content arrives? Async rows, fonts, images, a keyboard. Ask for async answers before the surface opens.
5. **Neighbours of an animated thing.** If a component animates its own inside (rolling digits), what's laid out next to it jumps. Move it too.
6. **Size and content together.** A container that changes height while its content changes: is the content ever cut off at rest, or does the old content sit on the new?
7. **Text.** No reflow mid-animation, no morph between strings that share nothing, numbers in tabular figures.
8. **Layout animations fire for one reason.** A per-element layout animation runs on *any* move. Tie it to the change you mean.
9. **Mount animations.** Does it replay when the screen comes back, a tab is revisited, or a parent re-renders? Trigger on the event, not the mount.
10. **Interrupt it.** Open and close at once; open, close, open; step forward and back within 100 ms; navigate and go back mid-transition. The end state must be right, and clean-up of the interrupted run must not touch the new one.
11. **Two animations for one gesture.** The system's own (iOS swipe-back, the keyboard) plus yours. Skip yours when the system has done it (`hasUAVisualTransition`).
12. **The keyboard, on a real WebKit.** Headless Chrome has none. In the simulator: does the surface follow the visual viewport in steps? Does anything animate while the page isn't being drawn? Does it come back down?
13. **Tiers.** At 30 fps and under reduced motion: nothing per-frame from script, nothing left half-way, the same end state.
14. **Stacking.** Does anything pop over or under something mid-way (a flight under a tray, a page over an overlay)?

## Round 5: languages, a computer, and what the kit was asked for (2026-11-26)

The animation audit has its own section above. The rest of the round, and what it means for the kit and the next apps:

### Languages and formats

English, German and Spanish, with `intl-messageformat` and one typed dictionary per language (`src/i18n/`).

- **Why not Lingui.** It wants a macro in the build (Babel or SWC), an extraction step and a compile step, to save a few kilobytes at run time. For 293 messages in three languages that is more machinery than message. What was asked for, and how it's met without it:
  - *ICU plurals and placeholders:* `intl-messageformat` is the reference implementation of ICU MessageFormat in JavaScript, on the browser's own `Intl.PluralRules`.
  - *Type-safe keys, missing translations caught:* `en.ts` is `as const`; `de.ts` and `es.ts` are `Record<keyof typeof en, string>`, so a missing or misspelt key doesn't compile, and `t("…")` only takes keys that exist. `i18n.test.ts` parses every message and checks that each translation has the same placeholders, plurals, choices and tags as the English, that every choice has an `other`, and that nothing was left in English.
  - *Small enough:* about 25 kB gzipped in a 191 kB bundle (the formatter about 13, the three dictionaries about 12), all in the main bundle, so they're precached with it. Lingui's compiled catalogues would save most of the 13.
- **A typed dictionary with only `Intl.PluralRules` was not enough.** "You paid" and "Bob paid" are two sentences in German ("Du hast … bezahlt", "Bob hat … bezahlt") and one word each in Spanish ("Pagaste", "Pagó"). Every sentence about a person is a `select` on who it's about; some are a `select` inside a `select`. That is what MessageFormat is for.
- **Language and formats are three things, not one** (`resolveLocale`): the language (first of `navigator.languages` the app speaks, else English, or the choice in Settings); numbers and money (the device's own locale, so a French phone gets English words and `7,50 €`); and anything with words in it, like dates (the app's language, in the device's region). The group's currency is a fourth, and has nothing to do with any of them: a dollar group on a German phone reads `25,50 $`.
- **The test caught a real one on its first run:** `'…'</code>` in a message. In MessageFormat an apostrophe before `<` or `{` starts a quotation. Worth a line in the kit's README if it ever ships an i18n recipe.
- **What stayed English:** the CLI, the CSV export's column names, and whatever the kit itself says in an error. The server's own refusals are English sentences; the app maps the ones it knows to a key (`REASONS` in `GroupScreen.tsx`) and shows the rest as they came. **For the kit:** a refusal should carry a code next to its sentence, so an app doesn't match on English.

### A computer

`apps/costsplit/docs/desktop.md` has the decisions. For the kit and the starter: nothing was needed from either, again. Two things for the starter's PWA base when it gets one (open item 1): `"standalone" in navigator` is true in Safari on a Mac as well, so it isn't a test for iOS; and Safari doesn't focus a button that's clicked, so "return focus to what opened this" has to remember what was pressed.

### Fields nobody knows

Closed: `docs/spec.md`, section 11. One finding for the kit: `canApply` is the only place an app can bound what goes into its log, and nothing in the README says an app should check for unknown fields. The todo example doesn't. One sentence, and one line in the example, would do.

### Everyone else's balance

Was a swipe to the side of your own figure, one person per page, a dot each. Taken out on 2026-11-27, with the paid-and-share line and the group's total that had gathered under the figure. The owner: "this is bad, it's too busy and weird details. Clean this up and make it simple again." The top of a group is now a label, the figure, and at most one line ("from Carol", "to 3 people"). What each person paid against their share is a quiet line per person under Balances, with the group's total once at the bottom (`Hero` and `Balances` in `GroupScreen.tsx`).

### The animal experiment

Behind a switch (Settings → About → hold the icon; or `?avatars=animals`), off by default. Screenshots of both: `apps/costsplit/docs/screens/avatars-*.png`.

**Where the animal lives: an app op, not the kit.** `avatar.set { animal }`, folded into `state.avatars` by who wrote it.

| | An app op (done) | Member metadata in the kit |
| --- | --- | --- |
| Kit changes | None | A field on `Member`, in the join call, the protocol, both example apps |
| Arrives | As the member's first op after joining: a moment with none | With the join; could show in the invite's preview |
| Placeholders (added by name) | Can't have one (it's the author's own) | Could be given one by whoever adds them |
| Who pays for it | This app | Every app on the kit carries a field most won't use |
| Reverting the experiment | Stop sending the op; old ones are ignored | A protocol field doesn't go away |

For an experiment the op is right. If animals stay, ask the kit for `member.info` (a small app-defined object, like `space.info`): it also gives open item 3 ("joining isn't an op") a second reason.

### Ideas, not built (the owner to decide)

Both lean on people having a colour or an animal of their own, so they only make sense if the animal experiment stays. Both risk making a calm app busy; neither is started.

- **A timeline.** The group's history as one line through time, left to right: each expense its object, placed on its day, sized by its amount, with the payer's animal under it. Scrub along it and the hero figure rolls to what the balance was that day. It answers "how did we get here?", which the activity list answers only in words. The honest doubt: most groups are a weekend or a trip, a dozen expenses, and the list already shows them in order.
- **A heat map of who paid when.** A row per person, a column per day, a cell as dark as what they paid that day, in the person's colour. On a long-running group (a flat, a year) it shows at a glance who has been carrying it lately, which a single net balance hides. The doubt: it's a chart in an app that has none, and "who has been carrying it" is one sentence ("Anna paid for most of November") that could be said under the hero instead, with no chart at all.
- A cheaper first step for either: that one sentence. If it earns its place, the picture can follow.

## Round 6: the phone in the owner's hand (2026-11-27)

Three things the owner hit on a real iPhone, two of them only in the app installed to the Home Screen. None showed in round 5's checks, because those drove Safari in the simulator and headless Chrome: **the installed app had never been opened in a simulator.** It is now, by the same throwaway XCUITest (Share → Add to Home Screen, then the icon), and all three reproduced there before anything was changed.

| What was seen | Cause | Fix |
| --- | --- | --- |
| Installed: a grey strip behind the clock, on every screen once a tray had been open | With the `default` status bar style iOS keeps the strip for itself and colours it from what's fixed at the top of the page. A tray's dimmed backdrop made it grey, and it stayed grey. (Round 3's fix, a gradient instead of a colour, only holds in Safari.) | `black-translucent`: the page reaches under the clock, so the strip *is* the page, in light and dark, and dims with it behind a tray. From iOS 26 the clock is drawn dark or light to suit. Before iOS 26 a translucent bar means white text, so there an inline script puts the style back to `default` |
| Installed: "Add expense" cut off by the bottom of the screen | `--app-height` was the screen's height (874), from an earlier app that is edge to edge. Here the page started under the system's strip and was 812 tall: the bottom 62 px of the app were off the screen, always | The screen's height only where the page really is edge to edge (there's a safe-area inset at the top, or the page is as tall as the screen); otherwise the page's own height |
| Installed: the tray didn't move for the keyboard; the field and "Next" were behind it | "Keyboard up" was `innerHeight - visualViewport.height - offsetTop > 80`. Installed, iOS shrinks `innerHeight` too and scrolls the page: 689 - 471 - 185 = 33 | The keyboard is up when a field has the caret and the visible area is clearly shorter than it was without one. Once up, it's up until the visible area is back |
| Safari: with the keyboard up the tray was taller than the room above it, and "Next" was cut off | The tray's content had one size. 370 px of it in the 361 an iPhone 17 Pro leaves (350 on the owner's, with two keyboard languages), 271 on an iPhone SE | A tray measures its room and gives way in steps until it fits (below) |
| A thick ring around the language row, off to one side, when its menu was tapped open | Safari counts a tapped `<select>` as `:focus-visible`; the ring was drawn on the label, which is narrower than the grey cell | A ring only while someone is using the keyboard (`data-keys` on `<html>`, set by Tab or a key outside a field, cleared by a touch or click). The row's ring is the row as it's seen: the cell's width, round where the cell is round |

### A tray that gives way

`fit` in `src/ui/tray.tsx` reads the room (the tray's computed `max-height`) and tries the steps in the page itself, nothing drawn in between, until the content fits: `tight-1` … `tight-5` in `src/styles/tight.css`. The object shrinks, then goes; the figure becomes a line; the title and spacing tighten; the pad's keys, the button and form rows get lower (never under 44 px). If that still isn't enough, a list inside the tray gets shorter and scrolls on its own, so the button stays in view. It runs for every tray, with or without a keyboard: the amount step on an iPhone SE in Safari needs four steps for its pad.

The layout changes at once. What's seen is each piece gliding from where it was to where it is (a transform, 270 ms, the same curve as the tray's height), started from wherever it is if it's already moving. In the light and none tiers it just changes.

What each phone gets, measured in the simulator:

| | Room above the keyboard | Steps taken |
| --- | --- | --- |
| iPhone SE (3rd gen), Safari | 271 | 3: no object, the figure as a line |
| iPhone SE, installed | 303 | 2: no object |
| iPhone 17 Pro, Safari | 361 (350 on the owner's) | 1: a smaller object |
| iPhone 17, installed | 455 | 0 |

### For the kit and the next apps

- **Test the installed app, not just Safari.** They are different browsers in what matters here: the viewport's height, what the keyboard does to it, and who owns the status bar.
- **`--app-height` from `screen.height` (an earlier app's fix) is only right edge to edge.** The starter's PWA base (open item 1) should carry the check, and `black-translucent`.
- **`vite preview` with the Cloudflare plugin doesn't see a rebuild.** A build under a running preview server is answered with `index.html` for the new script's address, and the browser caches that for a year. Restart it after every build.
- Not checked: any iOS before 26 (no simulator runtime here), and whether a copy already on a Home Screen picks up the new bar style on its own or has to be removed and added again. If the strip is still there after an update, re-adding it is the way.

## Round 7: people and their links, settling up, one name, one black button (2026-11-27)

What the owner asked for after using round 6 with friends, and what it meant for the kit.

### What changed in the app

- **A name is a placeholder until its person joins, and the link is how they join.** Adding someone by name offers their link at once ("Send Anna their link", with a quiet "Later"). The note says what opening it does. On the People screen, and nowhere else, someone who hasn't joined has a dashed, empty circle. A link can be sent again, and to someone who has already joined (a new phone), by anyone who can edit, with the note that the phone they use now is signed out.
- **"Already on the list?"** on the join screen of a link meant for a whole chat: the names nobody has joined as, to pick from, instead of becoming a second Anna.
- **Settling up is a flow of its own** (`src/ui/Settle.tsx`): the fewest payments, one at a time, the two people and the amount, "Paid" or "Not yet", the amount changeable for a part of it. It's opened from the figure at the top ("Pay Polo back") and from each line under Balances, works with no connection like an expense, and when the last debt is gone the mugs clink: the group's one moment.
- **Each person's card** under the figure says what the list doesn't: paid against share, and who the difference is settled with.
- **The day** is a step of the tray (`src/ui/dates.tsx`), never the browser's own picker: today, yesterday, the days before by name, then a month in the app's type and language.
- **The picture finds its word** in three languages (`src/pictures/objects.ts`, `objects.words.ts`): plurals, compounds, a word half typed, a slip of the finger, shops and brands. Whatever is unclear keeps the receipt.
- **Your name is one name** in every group (`src/identity/me.ts`): an app rule, on top of a kit that keeps a name per space.

### One black button a screen

The rule, written down because it will be broken by accident otherwise: **a screen, or a tray, has at most one black button, and it is what the screen is for.**

| Where | The black button | What isn't |
| --- | --- | --- |
| Home, no groups yet | New group | "I have an invite link" is a line of text |
| Home with groups | none: the screen is for opening a group | "New group" is a grey button under the list, on a phone and in the list pane of a wide window |
| A group | Add expense, always | Settling up is a wide grey button under the lines of the Balances tab, and a row in the group's settings, both only while something is open. (Round 7 had it by the figure; on a real phone it blew the top of the screen up for something that isn't needed all the time. The figure has no button.) |
| People | none | In a person's tray: "Send … their link" |
| A tray | its last step's action ("Add €12.00", "Paid €17.50", "Done") | "Later", "Not yet", "Delete": text |

Settling up doesn't take over from "Add expense" when a trip looks finished. The app can't know that it is, and a button that changes places is harder to find than one that is always grey and always by the figure. If the owner wants it to lead, the honest trigger is a deliberate one: round 8's "close the group".

The UI suite counts `.button.primary` that can be seen, per screen and per tray, on a phone and at 1440 px.

### For the kit

Three changes, in the CHANGELOG under "Unreleased", with tests in both apps' e2e:

| What the app needed | In the kit |
| --- | --- |
| Sending a link again must not leave two that work, the second of which would sign out whoever used the first | One claim link per member works at a time: a new one revokes the unused one before it |
| Editors re-send a link to someone who has joined | `config.claimRole` (default `"admin"`, as before). Never for the owner, yourself, or someone an admin removed |
| "Already on the list?" | The preview of an ordinary invite lists `placeholders`; `POST /join { as }` joins as one. Only a placeholder, only at or below the invite's role |

And what it didn't need, on purpose: **one name everywhere is the app's rule, not the kit's.** Another app may want people free to be someone else in each group. The app does it with what's there (`store.spaces()`, `peekSpace`, `dispatch("member.name")`, `onSpacesChanged`), about 90 lines. Two things it had to work out that a helper would have to as well, if a second app ever wants this:
- *Which name is the current one* when two of your devices disagree. The newest `member.name` you wrote in any group wins (ops carry their own time); this device's own stamp is only newer if the rename was made here.
- *A group that only lives on this device* is renamed by a queued op like any other, and the op goes out when the group is first shared.

New open items for the list above:

14. **Making a claim link right after `member.add` fails** ("no such member") when the op hasn't reached the server: the invite goes over HTTP, the op over the socket. In a group that was never shared it fails every time, because `publishSpace` returns before the queue is sent. The app waits (`client.whenSynced`) before asking. Seen only in the simulator; the headless suite always took the slow path. Wanted: `createInvite({ memberId })` that waits for that member's op itself, or item 6's `whenConfirmed(opId)`.
15. **A refusal has no code** (round 5 said so for ops): "that name has been taken meanwhile" from `POST /join` is matched by its status, 409, which also means "offer another member id". The client retries the second kind once, so the app sees only the first; it works by luck of the order.
16. **An invite's preview can't say who added a placeholder**, so "Alice already added you as Anna" is only said on a claim link, where the inviter is known.

### What the simulator showed

Installed to the Home Screen, software keyboard on, iOS 26.5, driven by a throwaway XCUITest (rebuilt: round 6's was thrown away, which cost an hour; it reads commands from a folder, so one build drives any flow. Worth keeping in `scripts/` next time).

- **The Home Screen label.** iPhone 17: "Open Cost Split", in full. iPhone SE: "OpenCostSplit": iOS takes the spaces out before it would cut the name short. Nothing was shortened on our side.
- **The white strip is gone** (item 10): with the keyboard up, the page between the tray and the bar over the keyboard is dimmed like the rest. The backdrop is `position: fixed` and reaches well past the layer, which with the keyboard up is only what the page thinks can be seen.
- **The bug in open item 14**, found by doing what the owner asked for (add, then send at once) in a group made a minute before.
- On an iPhone SE the three chips of an expense wrap to two rows once the day isn't "Today" ("Yesterday" is longer); round 6's tray gives way and everything still fits. The group's figure, its two lines, the total and the settle button fill most of an SE's first screen: the list starts at the fold.

### The animation checklist, used

`pnpm -F costsplit motion` now records the date step, "Later", and settling up through to the moment. It caught two things in new code that the eye had missed, both from item 2 and 3 of the checklist: the coin that crosses from payer to payee snapped back to the middle before the step changed (no `fill: forwards`), and where the balances were behind the tray it was launched towards a row that wasn't on screen and hung in the air for half a second (round 5's glitch 3 again). A third was a race, not a glitch: the balances update the instant a payment is stored, so the tray saw "nothing left to ask" and closed before the moment could be shown.

### What only production showed

The UI suite's phone read 30 frames a second where it draws 60, twice in two runs against production and never locally, and so went without its motion. `src/platform/tier.ts` took one reading 600 ms after the start and kept it for the whole visit; a first load over a real network was busy at just that moment. A slow reading is now taken again a second later before it's believed. On its own, opened fresh, production measured 60 every time, so this was a narrow window; but it was one unlucky moment away from a visit with no rolling digits, which is the opposite of what the tier is for.

## Copy: German and Spanish the way friends say it (2026-11-27)

A targeted pass, not a rewrite: the words that read like bookkeeping went, the rest stayed. English is unchanged. One word per concept, everywhere it applies:

| Concept | German | Spanish |
| --- | --- | --- |
| The balances (tab; "stays in them") | Stand; "bleibt in der Rechnung" | Cuentas; "sigue en las cuentas" |
| Whose figure (screen reader, the dots) | Wer bekommt, wer schuldet | Cómo va cada uno |
| The lines to settle (heading) | Wer zahlt wem | Quién paga a quién |
| Settling up | Quitt werden; "Alles quitt" also on the home list (was "ausgeglichen") | Saldar cuentas (unchanged) |
| Paying back (the tray, its button, the settle button, the feed) | Zurückzahlen; "{amount} zurückgezahlt"; "Ben hat dir 10 € zurückgezahlt" | Pagar a {name} (unchanged) |
| Writing down a payment between anyone | Zurückzahlen (the same tray) | Anotar un pago; "Anotar {amount}" ("anotar" works in Spain and Latin America; the empty home screen says "anota" now too) |
| A payment row's second line | Zurückgezahlt | Saldando cuentas (unchanged) |
| Undoing a payment | Löschen, as for an expense | Eliminar, as for an expense |
| Not sent yet | Noch nicht gesendet; "1 Änderung noch nicht gesendet" | Aún sin enviar; "1 cambio sin enviar" |
| A change refused | "… hat nicht geklappt" | "No se pudo …" |
| Amount, share, currency | Betrag, Anteil, Währung (the normal words) | cantidad (was importe), parte, Moneda |
| No accounts (tagline) | Kein Konto | Sin registro (was "Sin cuentas", which now reads as "no bills" next to the Cuentas tab) |

The UI suite measures the longest of these on an iPhone SE at 320 and 375 px, in all three languages: the quiet line under the balances, the tray's title beside its close button, and the button with a four-figure amount in it ("1.234,56 € zurückgezahlt").

## Our own objects, and you teach it (2026-11-27)

The Fluent emoji give way to our own 3D set (rendered outside the repo and brought in with `pnpm -F costsplit objects <folder>`). An expense stands for a **concept** ("coffee", 189 of them, `objects.concepts.ts`) drawn in one of its **variants** (two espressos, two cappuccinos, a moka pot…).

- **Assets.** `pnpm -F costsplit objects <masters>` turns the finished 1024 px PNGs (batch1/ … batchN/, a later batch replacing the same file in an earlier one) into WebP at 128 px (lists, the picker) and 256 px (the tray's big one), writes `objects.art.ts` (which variants each concept has, which concepts are `STILL_ON_FLUENT`, which have `NO_PICTURE_YET`) and removes Fluent pictures nothing uses any more. Run it again whenever more pictures arrive. 251 pictures for 147 concepts: 128 px 899 KB, 256 px 1.3 MB, Fluent left 95 KB. The 128s and the Fluent ones are precached (994 KB, under the 2 MB budget); the 256s didn't fit as well, so each is kept the first time it's shown, and until then the tray shows the 128.
- **Matching** (`objects.ts`): a brand or shop anywhere first (`objects.brands.ts`, taken out of the word table: "Coffee at Edeka" is groceries), then the word table, then a word half typed or misspelt. The word table points at the new concepts where the set has them (museum, gym, takeaway, tapas, holiday rental, streaming…).
- **Variants**: an ordinary word takes its variant from the expense id, so a list of coffees varies; a name (a brand, a picked or taught picture, an unknown place) from the normalised description, so every "Edeka" looks the same. Unknown names get one of the receipt's five variants the same way.
- **You teach it** (`taught.ts`): the picture on the tray is a button; the picker searches the concepts in all three languages, offers what the description could be and what you picked lately first, and says the pick is remembered ("“Kolo” gets the one you pick, from now on"). The pick becomes a rule from the description's name, the words that aren't ordinary ones ("kolo"), to the concept; forgiving (case, accents, one slip from five letters, a letter doubled), the longest rule first. A pick for a plain word ("Dinner") teaches the device nothing: it stays that expense's, and the group's. Rules live in IndexedDB (`costsplit-pictures`), apply in every group, survive updates, ride along in the transfer link as a `pics.…` part the kit ignores, and can be forgotten in Settings → Your pictures (the row shows only once there is one).
- **Order**: picked on the expense, your rules, the group's own hand picks for the same name (from its log, latest wins), brands, words, the receipt. The expense stores the concept (`icon`) when it was picked or taught, unless the group would show the same without it; old Fluent ids still read as their concept.

## After the new icon: colour, keys, chips, the day, numbers (2026-11-27)

Five things the owner sent the evening the cheesecake icon shipped, fixed in one go.

**"Why is the highlight color all of a sudden this orange?"** Not reproduced. Looked for in Chrome and WebKit on this Mac (light and dark: selected text, a selected field, the App icon picker by keyboard), in real Safari on the Mac (everything selected), and in the iOS 26.5 and iOS 27 simulators, in Safari and installed from production (typing, a selected word, a long-press on plain text, Settings, the picker). No orange anywhere. What was there: colours the browser and the system choose. iOS draws a selection's handles in the caret's colour inside a field (our green) and in the system tint over plain text (blue in the simulator); Chrome's selection is the Mac's highlight colour; Chrome fills an autofilled field blue. Any of these can take a tint that isn't ours on a device we can't see. Now none of them is left to choose: `caret-color` and `accent-color` are the label's colour on `:root`, `::selection` a faint label colour, autofill keeps the page's colours, and the tap highlight was already transparent. Checked on production in the installed app on iOS 27: a field's selection is black on grey now, but a long press on plain text still had blue handles, because iOS heeds neither `::selection` nor `caret-color` outside a field. So on a touch-only device plain text isn't selected by a long press (as in an app), and fields still are. The green is gone too (`--accent`): the amount's caret and the settled check are the label's colour, so the only colour in the app is the pictures'.

**"Keyboard number input also still does not work on desktop."** In headless tests it worked; in use it didn't, for reasons no test had tried:

| What | Why | Fixed |
| --- | --- | --- |
| A pad key clicked with the mouse, then Enter: the digit went in twice (`3`, Enter → `343`), and Enter didn't go on | Chrome gives a clicked button the focus; Enter and Space pressed it again | The pad's keys are `tabindex="-1"` and a mouse-down doesn't focus them; a screen reader still presses them |
| Backspace closed the tray (WebKit) | Backspace on a page with nothing focused is "back" in WebKit; the tray is an address of its own | The pad `preventDefault()`s every key it takes |
| The number pad's keys did nothing (sent as Home, End, arrows with Num Lock off) | Keys were read by `key` only | The number pad by `code`: `Numpad0`–`9`, `NumpadDecimal` |
| Delete did nothing | Not handled | Delete takes a digit off, like Backspace |
| Settling up: "Change the amount" clicked, digits typed, Enter: nothing was recorded | The clicked button kept the focus while its step faded out, and Enter pressed it again | When a tray changes step, whatever had the focus in the old step lets go of it (`tray.tsx`) |
| By amount, Tab or an arrow to someone, then digits: they went to whoever was chosen before | Only a click chose someone | Getting there by keyboard chooses them; Enter there is the tray's button |

The real Mac keyboard could only be driven through the browsers' own input (CDP in Chrome, Playwright's WebKit and Firefox): real Safari refuses WebDriver until "Allow remote automation" is switched on, and OS-level key events would land on whatever window is in front. Tests: 13 new checks per engine in `ui-smoke.ts` 17c ("keys:"), in Chrome, Firefox and WebKit. A phone is unchanged: the same pad, no field where the pad is, so no system keyboard.

**"This should not wrap on two lines."** The chips under the amount are one line, always (`.chips-line`): a first name ("Philip zahlt", the whole name when two people share a first name), "Du zahlst" / "You paid" / "Pagas tú" as before, and a short day ("Heute", "23. Nov.", "Nov 23", "23 nov"). Narrower than 400 px the line takes a little of the tray's margin and the chips are a size smaller. Measured at 375 px (iPhone SE) in all three languages with a payer called "Maximiliano Alejandro": it fits; "Bartholomew-Christopher" gives way with an ellipsis on the name alone. Nothing wraps or scrolls. The same for the payment tray's chips.

**"The date selector … should not give options for Tuesday Wednesday … leave out yesterday as well, keep it clean."** The day step is the month and nothing else. Today is still chosen and marked, nothing after today can be picked, and with a keyboard the chosen day has the focus as the step opens.

**"We should get the locale number formatting correct."** Money follows the app's language now, not the device: `Intl.NumberFormat` for "en", "de" or "es" (`€117.15`, `117,15 €`, `117,15 €`), through one formatter (`money` in `src/i18n`), including the amount being typed: its sign and the space before it come from the same format (`moneyStyle`). The decimal key shows the language's mark; typing takes `.` and `,` either way. Stored amounts, the protocol and the CSV (`117.15`) don't change. The CLI keeps the system's locale. The one hand-made amount left (`toFixed`, for a currency code Intl doesn't know) is gone too.

## From the owner's phones: the ×, button labels, a stutter, the keyboard tray (2026-11-30)

Four things the owner sent from their phones, and one from the permissions review, fixed in one go. Before and after screenshots and videos were kept locally, not in the repo.

**"The transition on mobile from the groups to the specific group gives a final stutter when in the group. Feels like it's rerendering when the transition finishes?"** It wasn't a render. Frame by frame in the owner's recording, and measured in the iOS 27 simulator (the figure's brightness per frame: 181, then 214 for one frame, then 181), everything arriving showed at about 60 % for one frame, the moment the view transition handed over to the page. Safari draws one stale frame of any animation still running at that handover, and the stagger (the last part 240 ms in, 340 ms long) outlasted the name's 340 ms flight. A 900 ms flight made it go away; the settled timer, the windowed list and the hero had nothing to do with it. The push into a group now holds its transition until the stagger is done (b9b0d49). The stagger itself, and when it plays, are as they were.

**"We can probably go without a hover effect here."** The install banner's × has no circle under a mouse and sits 16 px in, as the picture does on the left; hovering it doesn't light the banner (aece2d1).

**"I sometimes accidentally have the text on the button selectable."** Not reproduced in the iOS 27 simulator or on this Mac: buttons already had `user-select: none`. Labels, a segmented control's radios and anything with a role didn't, so the base stylesheet now makes every control unselectable by what it is, with no callout, and a double tap no longer zooms the page anywhere (on the amount in a tray it did, which put the next tap somewhere else) (99e6402). **Open:** if it happens again, a screenshot of where would tell us what else to look at.

**"This is also looking very tight … maybe one which looks closer to the final entry in the list?"** With the keyboard up, the new expense is its row in the list, a size up: picture, words with a quiet line under them, amount, then the button (b50122d). On the way two things already in production came out: the tray dropped out of sight for three frames whenever the keyboard came or went (it now rides with its layer on one curve), and its glides showed only their last third on a phone (WebKit's compositor and a long first frame).

**Spanish "Todo saldado" on two lines.** Sized to its line like an amount, with a UI check over every screen in Spanish and German at 375 and 360 px (4deabc7).

## Tests

As of round 7 and the copy pass after it (2026-11-27). Since our own objects (same day): 69 unit tests (13 for the matching and the pictures, 10 for teaching: the Kolo story, typos, precedence, a rule replaced, a rule removed, a reload and an update, offline, the group's picks, the transfer link) and 402 UI checks against a build (the Kolo story across two phones, after a reload and offline, and Settings → Your pictures), all passing.

| Suite | Checks | Local | Production |
| --- | --- | --- | --- |
| Unit tests (`pnpm -F costsplit test`): the core, the translations, and the picture match | 50 (36 core, 5 for the three dictionaries, 9 for the pictures: 713 descriptions and 147 that must stay the receipt) | pass | n/a |
| `scripts/e2e.ts`: protocol, server-side rules, the CLI, the kit's client in Node | 111 | pass | pass |
| `scripts/ui-smoke.ts`: as in round 6, plus round 7's section: links, "Already on the list?", settling up (offline, part payments, one by one, the moment), the cards, the date step, one name, one black button, rings, on English, German and Spanish phones | 371 against a build (8 of them the PWA checks; since the copy pass, 6 that measure the paying-back words on an iPhone SE) | pass | pass (371; one run of two lost the English avatar check "someone joining picks an animal" to a 10 s timeout, the second passed) |
| `scripts/motion-audit.ts`: 55 interactions recorded frame by frame in each motion tier | contact sheets to look at, plus numbers per frame | nothing flagged | n/a |
| iOS simulator, software keyboard, driven by a throwaway XCUITest, installed to the Home Screen: iPhone SE (3rd gen) and iPhone 17 on iOS 26.5 | by eye, from screenshots: `apps/costsplit/docs/screens/round7-se-*`, `round7-*-installed.png`, `round7-home-screen-label*.png` | done, against the local build | not repeated against production |
| `apps/todo` e2e (the kit's own rules) | 155 | pass | not deployed: the kit change ships with costsplit |
| `apps/todo` UI, `scripts/check-starter.sh` | unchanged | not rerun | not rerun |

What the new checks cover: one caret at a time (six states); German grouping, the comma key, the sign after the amount, money in the device's format whatever the group's currency, Spanish sentences, English for a language the app doesn't speak, the override in Settings; unknown fields refused and `x` kept through edits (unit and against the server); the total under the hero; everyone else's balance by swipe and by dot; the desktop layout, an expense by keyboard alone, focus, hover, paste, three window sizes; the avatar switch, both ways, across phones.

Two things only production's speed showed, both fixed: a tray step that's leaving kept its number pad mounted for 90 ms next to the new step's, so a key in that moment could be entered twice (`useIsPresent` in `keypad.tsx`); and what had the focus behind a tray kept it for a moment after becoming unreachable, so letters meant for the tray went nowhere (`held` in `tray.tsx`). And one only a German phone showed: three German chips didn't fit a row, and the second row pushed the tray's button under Safari's toolbar. The labels are shorter now, and when chips do wrap (a long name will do it in any language) the pad gives the height back.

Production PWA checks: the manifest (standalone, `id: "/"`, icons from 64 to 512 px, one maskable), the service worker taking control and caching the app's files (without announcing it), a reload with no network that still loads the app and the group and takes an expense, and an invite link opened offline that says so instead of showing a browser error page.

## Run it

```sh
pnpm -F costsplit test
pnpm -F costsplit exec vite --port 5175 --strictPort     # never 5173 (taken) or 5174 (todo)
BASE=http://localhost:5175 pnpm -F costsplit e2e
BASE=http://localhost:5175 SHOTS=1 pnpm -F costsplit ui  # SHOTS=1 rewrites apps/costsplit/docs/screens/
BASE=http://localhost:5175 pnpm -F costsplit motion      # frame-by-frame sheets in /tmp/split-motion; WIDTH=1440 HEIGHT=900 for a desktop, TIERS=full, ONLY=save
pnpm -F costsplit exec playwright-core install firefox webkit   # once, for the desktop checks in the other two engines
pnpm -F costsplit build && pnpm -F costsplit budget   # the size budget CI checks: script before first paint, precache
pnpm -F costsplit perf                                 # the speed measurements of review 2026-11-28 (scripts/perf/README.md)
pnpm -F costsplit run deploy
BASE=https://app.opencostsplit.app pnpm -F costsplit e2e
BASE=https://app.opencostsplit.app pnpm -F costsplit ui
```

For the PWA checks locally: `pnpm -F costsplit build && pnpm -F costsplit exec vite preview --port 5175 --strictPort`.

## Where the code is

`apps/costsplit/src/` since review 2026-11-28:

| Folder | What's in it |
| --- | --- |
| `core/` | Ops, the fold, the server's rules (`REFUSED`), money, balances, CSV. No React, no DOM; the Worker and the CLI import it too |
| `view/` | What the screens work out, as plain functions with Node tests: the rows of a group, the figure at the top, a refused change's lines, a group's line in the list, which way a balance goes (its colour) |
| `ui/` | The screens and trays. `ui/group/` is a group's screen and its tabs, `ui/people/` the People screen; the small shared pieces (`Screen`, `controls`, `Avatar`, `Thing`, `Money`, `Morph`, `share`, `install`) are one file each |
| `pictures/` | The picture matcher, its word tables, and taught pictures |
| `identity/` | One name and animal in every group |
| `platform/` | What any app on the kit would copy: the PWA, updates and the handover, viewport, motion tier, keys, the wide window, the store, the router, haptics, small motions, `local.ts` for localStorage. It imports nothing from the rest of the app |
| `styles/` | The stylesheet, one file per section, in cascade order from `index.css` |
| `i18n/` | The three dictionaries and the formatter |
