# Cost-split app spec: draft 0

Status: a first draft, written 2026-11-26 by reading the code. It describes what `apps/costsplit/src/core` does today, not what it should do. Where the code and this text disagree, the code is right and this text has a bug. Open questions are marked **Open:** and collected at the end.

This is the app-level half. The transport (identity, HTTP routes, the socket, the op envelope, members, roles, limits) is `docs/protocol.md` (`spaces.v1`) and is not repeated here.

MUST, SHOULD and MAY are used in the usual sense.

## 1. Model

| Thing | Where it lives | Source |
| --- | --- | --- |
| **Group** | One space. Its title is the space's title | kit |
| **Currency** | `space.info.currency`, an ISO 4217 code. Missing or malformed means `EUR`. Fixed once the group has an expense or payment (section 9) | `currencyOf` in `core/ops.ts` |
| **Usual split** | `space.info.split`: who a new expense leaves out by default. Missing means everyone (section 9.1) | `splitSettingOf`, `usualAmong` in `core/ops.ts` |
| **People** | The space's members: `{ id, name, role, status, joinedAt }`. Placeholders and people who left count as people | kit, `docs/protocol.md` |
| **Expense** | Made by `expense.add`, replaced by `expense.edit`, dropped by `expense.remove` | `core/ops.ts` |
| **Payment** | A settle-up: one person gave another money outside the app. Made by `payment.add`, dropped by `payment.remove` | `core/ops.ts` |
| **Balance** | Derived, never stored | `core/balances.ts` |

One group has one currency. There is no conversion and no per-expense currency.

State is the fold of the group's ops in `seq` order (`groupReducer` in `core/ops.ts`). A client applies its own unconfirmed ops on top, in the order it made them.

## 2. Primitive types

| Type | Rule | Source |
| --- | --- | --- |
| **Id** | `^[A-Za-z0-9_-]{8,64}$`. Member ids, expense ids and payment ids all have this shape | `isId` in `core/ops.ts` |
| **Amount** | A JSON number that is an integer, `0 ≤ n ≤ 100 000 000 000`. Minor units of the group's currency: cents for EUR, whole yen for JPY. Never a decimal | `isAmount`, `MAX_AMOUNT` in `core/money.ts` |
| **Date** | `YYYY-MM-DD`, a real calendar day (`2026-02-30` is refused). No time, no zone: the day as the author's device saw it | `isDate` in `core/ops.ts` |
| **Weight** | An integer from 1 to 10 000 | `MAX_WEIGHT` in `core/money.ts` |
| **Icon** | `^[a-z0-9-]{1,40}$` | `parseExpense` in `core/ops.ts` |

The amount cap keeps `amount × weight` below 2⁵³, so every step is exact in IEEE doubles and in 64-bit integers.

## 3. Ops

All five kinds are at body version 1 (`OP_VERSION` in `core/ops.ts`). `v` missing means 1.

| Kind | Body | Effect |
| --- | --- | --- |
| `expense.add` | Expense | Adds an expense. **The op's id is the expense's id** |
| `expense.edit` | Expense plus `id` | Replaces the expense with that id. Refused if someone else changed it after the edit's `seen` (section 5); otherwise the last edit in `seq` order wins |
| `expense.remove` | `{ id }` | Drops the expense |
| `payment.add` | Payment | Adds a payment. The op's id is the payment's id |
| `payment.remove` | `{ id }` | Drops the payment |
| `avatar.set` | `{ animal }` | **Experimental (2026-11-26).** Sets the author's own avatar to a picture id. See 3.5 |

There is no `payment.edit`: remove it and add another.

### 3.1 Expense body

```json
{
  "description": "Dinner",
  "amount": 10000,
  "payer": "anna0001",
  "date": "2026-11-20",
  "split": { "mode": "equal" },
  "owed": { "anna0001": 3333, "ben00002": 3333, "carl0003": 3334 },
  "icon": "taxi"
}
```

| Field | Required | Rule |
| --- | --- | --- |
| `description` | yes | A string, not blank, at most 140 Unicode code points (counted before trimming). Stored trimmed |
| `amount` | yes | An Amount above zero |
| `payer` | yes | An Id. The payer does not have to be in `owed` |
| `date` | yes | A Date |
| `split` | yes | An object with `mode`: `equal`, `exact` or `shares`. See 3.2 |
| `owed` | yes | An object from Id to Amount: what each participant owes of the total. 1 to 200 entries. **The values MUST sum to `amount`** |
| `icon` | no | An Icon. A picture someone chose by hand. Absent means the client picks one from the description |
| `x` | no | An Extension object: a client's own fields. See section 11 |

**No other field is allowed**, here or inside `split` (which has `mode`, and `weights` only for `shares`). A body with one is refused: `an expense has no field "note"; other data goes in "x"`.

`owed` is the truth. `split` records how it was made, so an edit form can redo it. Balances read only `payer`, `amount` and `owed`.

Source: `ExpenseBody`, `parseExpense`, `MAX_DESCRIPTION`, `MAX_PARTICIPANTS` in `core/ops.ts`.

### 3.2 Split modes

The participants are the keys of `owed`. The **seed** is the expense's id: the op's id for `expense.add`, the body's `id` for `expense.edit`.

| Mode | Extra fields | Rule checked on `owed` |
| --- | --- | --- |
| `equal` | none | `owed` MUST equal `split(amount, weight 1 for each participant, seed)` from section 4. A participant may owe 0 when there are more people than minor units |
| `exact` | none | Amounts as typed. Every value MUST be above zero |
| `shares` | `weights`: an object from Id to Weight | `weights` MUST have exactly the keys of `owed`. `owed` MUST equal `split(amount, weights, seed)` |

Any other mode is refused ("unknown kind of split; update the app").

A client that cannot edit a mode (the reference web app no longer offers `shares`, `docs/dogfood-spaces-kit.md`, round 3) MUST still fold and display it.

### 3.3 Payment body

```json
{ "from": "carl0003", "to": "anna0001", "amount": 2000, "date": "2026-11-22" }
```

`from` and `to` are different Ids, `amount` is an Amount above zero, `date` is a Date. An optional `x` (section 11) is the only other field allowed. Nothing ties the amount to what is owed: over-paying is allowed and simply flips the balance.

Source: `PaymentBody`, `parsePayment` in `core/ops.ts`.

### 3.5 Avatar (experimental)

`{ "animal": "fox" }`: a short id (`^[a-z0-9-]{1,40}$`) of a picture the author chose to stand for themselves. It is always the author's own; there is no field for someone else's. State gains `avatars`, an object from member Id to picture id, and the last op per author wins. It has no effect on balances and no line in the activity list.

The reference app shows it only when a per-device switch is on, and knows twenty ids (`src/identity/animals.ts`); a member with no avatar, or one the client doesn't know, gets a picture derived from their id. A client MAY ignore this kind entirely. It may be withdrawn: don't build on it.

Why an op and not a field of the member: the kit's member list has no place for app data, and joining happens over HTTP, not as an op. So the avatar follows as the member's first op after joining, and for a moment a new member has none. A member field in the kit would arrive with the join and be visible in an invite's preview; it would also be one more thing every kit app carries. If the experiment stays, that is the cleaner home (`docs/dogfood-spaces-kit.md`, round 5).

### 3.4 Remove and edit references

`{ "id": "<Id>" }` names an entry made earlier by an add op. For a removal that is the whole body: any other field is refused (`parseRemoval`). An edit's body is a full Expense body plus that `id`; it is a replacement, not a patch, with one exception:

- **Every field of the expense is replaced.** An edit without `icon` leaves the expense without one. (Decided 2026-11-26; until then the reference reducer kept the old icon, so a chosen picture could never be cleared.)
- **`x` is merged**, key by key, as section 11 says.

## 4. Dividing an amount

One algorithm serves `equal` and `shares`. Every client MUST produce these exact numbers, because the server refuses an `owed` that differs by one unit.

`split(total, weights, seed)` (`splitByWeights` in `core/money.ts`):

1. Sort the participant ids ascending by code unit (they are ASCII, so byte order: `-`, digits, uppercase, `_`, lowercase).
2. `sum` = the sum of the weights. `start = fnv1a32(seed) mod n`, where `n` is the number of participants.
3. Rotate the sorted list so that it begins at index `start`. Each id's place in the rotated list is its **position**.
4. For each id: `exact = total × weight`, `amount = floor(exact / sum)`, `remainder = exact mod sum`.
5. `left = total − Σ amount`. Give one extra unit each to the first `left` ids when ordered by `remainder` descending, then by position ascending.

`fnv1a32(text)`: start with `0x811c9dc5`; for each UTF-16 code unit, XOR it in, then multiply by `0x01000193` modulo 2³². For ASCII ids this is ordinary 32-bit FNV-1a over the bytes.

The seed makes the spare cent land on a different person for each expense while every device still agrees. It is why a client has to choose the expense's id before it can show the split (`dispatch(kind, body, { id })` in the kit).

Checked values, from running the core:

| `total` | weights | seed | result |
| --- | --- | --- | --- |
| 100 | `aaaaaaaa`, `bbbbbbbb`, `cccccccc`, each 1 | `a` | 33, 34, 33 |
| 100 | `aaaaaaaa`: 1, `bbbbbbbb`: 2 | empty | 33, 67 |
| 1 | `aaaaaaaa`, `bbbbbbbb`, `cccccccc`, each 1 | `exp00001` | 0, 0, 1 |
| 10000 | `anna0001`, `ben00002`, `carl0003`, each 1 | `exp00001` | 3333, 3333, 3334 |
| 5000 | `anna0001`: 2, `ben00002`: 1 | `exp00002` | 3333, 1667 |

`fnv1a32("")` = 2166136261, `fnv1a32("a")` = 3826002220, `fnv1a32("exp00001")` = 1615858139.

## 5. What the server accepts

`canApply` in `core/rules.ts`, called by the Durable Object (`worker/index.ts`) for every op whose kind does not start with `space.` or `member.`. It answers `true` or a sentence for the author. In order:

1. `v` (default 1) MUST be 1, else "unknown op version; update the app".
2. The author's role MUST be `editor` or higher. Viewers change nothing.
3. By kind:

| Kind | Accepted when |
| --- | --- |
| `expense.add` | The body passes 3.1 and 3.2 with the op's id as seed; `payer` and every key of `owed` are members of the space |
| `expense.edit` | `body.id` names an expense that was added and not removed; the author added it, or is the group's owner and whoever added it has left or was removed; the op's `seen`, if present, is not older than the last change to that expense by someone else; then as `expense.add`, with `body.id` as seed |
| `expense.remove` | The body is `{ id }` and nothing else; `body.id` names an expense that was ever added, by the author (or by someone gone, when the author is the owner); removing twice is accepted and does nothing |
| `payment.add` | The body passes 3.3; `from` and `to` are members |
| `payment.remove` | The body is `{ id }` and nothing else; `body.id` names a payment that was ever added, by the author (or by someone gone, when the author is the owner) |
| `avatar.set` | The body is `{ animal }` and nothing else, and `animal` is a short id |
| anything else | Refused: "unknown op kind; update the app" |

Notes:

- "Member" means any row in the member list: active, placeholder, left or removed. An expense can name someone who has left.
- **Only your own** (rule change, 2026-11-30). An expense or payment is changed or removed only by whoever added it: the member who wrote its `expense.add` or `payment.add`, not whoever paid, and not an admin. Anyone else's `expense.edit`, `expense.remove` or `payment.remove` is refused: "only whoever added this can change it". Member ids never change, so a member on a new device, someone who took over a spot added by name, or someone who left and came back through a claim link still has their own entries. Until 2026-11-30 any editor could change anyone's; the edits and removals the server took then stay in the log and are folded as before. Only new ops are refused.
- **The owner fixes what someone gone added** (owner, 2026-11-30). Once whoever added an entry has left or was removed (`status` `left` or `removed`), the member whose role is `owner` may change or remove it too, so a mistake doesn't stay in the group for good. Only the owner, the one member with that role; not an admin, and not anyone while the author is still in the group (a `placeholder` counts as in). It is decided when the op arrives: if the author comes back, or their spot is claimed (the same member id), the entry is theirs again and no longer the owner's. An owner who handed the group over (`space.owner`) and then left is like anyone gone: the new owner may fix what they added.
- To answer "does this id exist, and was it removed, and who changed it last", the server keeps a table `entries (id, type, removed, changed_seq, changed_by)` updated in `onApplied` (`entryChange` in `core/rules.ts`). It is not visible to clients. Who added an entry is not in it: an entry's id is its add op's id, so the server reads the author of that op from the log (the kit's `authorOf`), which holds for every group from its first op.
- A client SHOULD NOT offer changing or removing an entry it may not (`mayChange` in `core/rules.ts`, which takes the entry, who's asking with their role, and the member list), and MUST show a refused one like any refusal: a client built before the rule may have one waiting from offline. The fold keeps `createdBy` on every expense and payment, so a client knows who added each without asking.
- An edit of an expense that someone deleted in the meantime is refused: "this expense was deleted in the meantime".
- **Stale edits.** An op may carry `seen`, the highest `seq` its client had when it made it (`docs/protocol.md`, "Conflicts"). An `expense.edit` is refused with "someone else changed this expense in the meantime" when the expense was added or changed after `seen` by another member. The author's own changes don't count, so a run of offline edits goes through. Without `seen` the edit is accepted, and the last edit in `seq` order wins, as before. A client SHOULD send `seen`, and MUST show a refused edit rather than drop it; the newer version stays. Removing is not checked this way.
- **Settings.** The server checks `space.info` as well (the kit's `canApplySystem`): its fields are `currency`, `split` (section 9.1) and `x` and nothing else, `currency` is an ISO 4217 code, and it can't change once the group has an expense or payment that isn't removed (section 9).
- The kit applies its own checks first: op size (16 KB), rate, log caps, kind and id shape (`docs/protocol.md`).
- Because every body is checked field by field, what an app op can put in the log is bounded by this spec, not by the kit's 16 KB: a description of 140 code points, up to 200 participants, and 1 KB of `x`.

## 6. Folding

`groupReducer.apply` in `core/ops.ts`. State is `{ expenses, payments, activity }`; `expenses` and `payments` are in the order they were added.

A reducer MUST leave the state unchanged, and keep the op, when:

- the kind is unknown;
- `v` is not one it knows;
- the body fails 3.1, 3.2 or 3.3;
- an add reuses an id already present;
- an edit or remove names an id that is not present.

So **the reducer validates bodies itself** and does not rely on the server having done so. It does not check membership or roles; those are the server's.

| Kind | Fold |
| --- | --- |
| `expense.add` | Append the cleaned body with `id` = op id, `createdBy` = author, `createdAt` = `at` |
| `expense.edit` | Replace the body in place; keep `id`, `createdBy`, `createdAt`; set `editedBy`, `editedAt` |
| `expense.remove` | Delete it |
| `payment.add` | Append with `id`, `createdBy`, `createdAt` |
| `payment.remove` | Delete it |
| `avatar.set` | `avatars[op.author] = animal` |

Every entry carries `pending`: true while its op has no `seq`.

The kit's own ops (`member.add`, `member.remove`, `member.name`, `space.title`, `space.info`) change nothing in `expenses` or `payments`. The reference reducer turns them into activity lines only.

**Protocol addition (2026-11-28): joins and claims.** The server writes two more kit ops into the log itself, when someone comes in through a link (`docs/protocol.md`, "Joins and claims in the log"). The author is the member it's about; `by` is whoever made the link; `at` is when it was used.

| Kind | Body | Meaning | Reference line (EN) |
| --- | --- | --- | --- |
| `member.join` | `{ by }` | joined as a new member | "Anna joined, invited by Olivia" |
| `member.join` | `{ by, was: "placeholder" }` | took over the member added by name, and with it what was split with them | "Anna claimed their spot, invited by Olivia" |
| `member.join` | `{ by, was: "left" \| "removed" }` | came back | "Anna is back, invited by Olivia" |
| `member.claim` | `{ by }` | a member who had joined is on another device; the old one is signed out | "Bob is on a new device now, with Eve’s link" |

They change nothing in `expenses`, `payments` or `avatars`, and are **informational**: a client that doesn't know them skips them and its balances are still right. A client that tells its user some entries need a newer version (section 13) MUST NOT count them, and counts only kinds outside `space.` and `member.`. Groups from before 2026-11-28 have no such ops for the joins they had; a client may show those from the member list's `joinedAt`, as the reference feed does, and MUST NOT invent ops for them.

**Non-normative:** the activity feed (`Activity`, `activityFeed`), the CSV export (`core/csv.ts`), amount parsing and formatting (`parseAmount`, `formatMoney` in `core/money.ts`), and avatar initials (`core/names.ts`) are conveniences of the reference clients. Other clients may do these differently.

## 7. Balances

`balances` in `core/balances.ts`. A map from member id to a signed integer: above zero, the group owes them; below, they owe the group.

```
for each expense:  net[payer] += amount
                   for each (id, n) in owed:  net[id] −= n
for each payment:  net[from] += amount
                   net[to]   −= amount
```

- The values sum to zero.
- Members with no expenses and no payments are absent from the map (the same as 0).
- Pending entries are included.

**Clients MUST agree on balances.** This is the core of compatibility and follows from sections 3 to 6 by integer addition.

`totals` in the same file gives what the group spent and, per member, what they paid and what their share was. `effectOn` in `core/ops.ts` gives one expense's effect on one person.

## 8. Settle-up suggestions

`settle` in `core/balances.ts` turns balances into a list of `{ from, to, amount }` that brings everyone to zero in as few payments as it can.

1. Take everyone with a non-zero balance. Sort by balance ascending, then by id.
2. If there are 12 or fewer: partition them into the largest possible number of groups that each sum to zero, by a dynamic programme over all subsets (`zeroSumGroups`). With more than 12: one group.
3. Inside each group, repeatedly have the largest debtor pay the largest creditor the smaller of the two amounts; ties by id (`greedy`).

N people never need more than N − 1 payments; they need fewer exactly when they fall into several zero-sum groups.

**Suggestions are advice, not state.** Nothing is stored until someone records a `payment.add`, and any payment is valid. So:

- A client MAY compute suggestions differently (for example, preferring to keep existing pairwise debts).
- A client SHOULD use this algorithm, so that two friends looking at two apps see the same "Carl pays Anna 13.34".
- Whatever it uses, the suggested payments MUST bring every balance to exactly zero.

**Open:** whether to make the reference algorithm mandatory. The tie-breaking inside `zeroSumGroups` (which of several equally good partitions is found) is defined by the code's loop order; pinning it in prose is fiddly and only vectors would make it testable.

## 9. Currency

- `space.info` is `{ "currency": "EUR" }`, set when the group is made and changed with the kit's `space.info` op (admins only), while the group has no expense or payment. After that it is fixed: "the currency can't change once there are expenses". Converting amounts to another currency is not offered.
- The number of decimals comes from the runtime's `Intl` data (`currencyDigits` in `core/money.ts`): 2 for EUR, 0 for JPY, 3 for KWD.
- Decimals matter only for typing and showing amounts. All arithmetic is in minor units.

### 9.1 The group's usual split

Added 2026-12-05. `space.info` MAY also hold `split`, the split a new expense starts from in this group: `{ "currency": "EUR", "split": { "mode": "equal", "out": ["ben00002"] } }`.

| Field | Rule |
| --- | --- |
| `mode` | `"equal"`. The only mode for now: a new expense is split equally between everyone it isn't leaving out |
| `out` | An array of Ids, each at most once, at most 200: the people a new expense leaves out. Empty, or `split` missing, means everyone |

- It is a starting point and nothing else. It never changes an expense that exists, never affects balances, and a client MUST fold the log the same whatever it says. A person changes the split of one expense without changing it.
- Unlike the currency it MAY change at any time, also once the group has expenses (admins only, like all of `space.info`).
- A client starting a new expense SHOULD start from it: equally between the people there are, less those in `out`. Ids in `out` that aren't in the group any more are ignored, and if that would leave nobody, the expense is for everyone (`usualAmong` in `core/ops.ts`).
- A client that changes `space.info` (the currency, say) MUST send `split` along as it found it, as it does `x`.
- The server refuses a `split` that isn't this shape, like any other field it doesn't know (`splitSettingProblem` in `core/ops.ts`).

**Open:** two problems here.

1. `Intl` data differs between runtimes and changes over time. Two clients could read 1250 as 12.50 and as 1250. The spec should carry its own table (ISO 4217 minor units), or the group should store its digits in `info`.
2. ~~Changing the currency does not convert anything; every stored amount is reinterpreted.~~ **Decided** (2026-11-27): the currency is fixed once the group has an expense or payment that isn't removed. A deliberate conversion could come later as an op of its own.

## 10. Icons

`icon` is a concept id: what the expense is, not how it's drawn ("coffee", "train-tickets", "rent"). The reference app's 189 concepts are in `apps/costsplit/src/pictures/objects.concepts.ts`, with their names in English, German and Spanish; how a client draws a concept, and which variant, is its own business. The server checks only the shape. A client that does not know an id shows its own pick.

Expenses written before 2026-11-27 may hold the id of one of the 141 Fluent emoji the app used first ("hot-beverage", "clinking-beer-mugs"); each of those belongs to one concept (the `legacy` column of the same file), and a client should read it as that concept.

**Open:** the list of ids is not yet published where a second client can read it. Options: publish the list as a registry with the spec; switch the field to a Unicode emoji string, which every platform can draw; or declare it a hint with no shared meaning. An emoji string is the most portable.

## 11. Fields a client does not know

Decided 2026-11-26, and implemented in `core/ops.ts` (`parseExpense`, `parsePayment`, `parseRemoval`, `parseExtension`, `mergeExtension`) and `core/rules.ts`.

**A body has exactly the fields this spec lists.** Any other field, at the top level or inside `split`, is refused by the server and skipped by a reducer. Before this rule the server stored whatever it was sent, up to 16 KB per op, which made the log free storage for anyone with a member key, and an edit by one client silently dropped another client's fields.

**One field is set aside for everything else: `x`, an Extension object**, allowed on an Expense body (add and edit) and on a Payment body.

| Rule | |
| --- | --- |
| Shape | A JSON object. Not an array, not a string |
| Keys | `^[a-z0-9][a-z0-9._-]{0,39}$`. A client SHOULD prefix its keys with a name it owns: `acme.category`, `acme.receipt` |
| Values | Any JSON |
| Size | The object serialised as JSON (no extra whitespace) is at most **1024 bytes** of UTF-8, per op. More is refused: `"x" holds at most 1024 bytes` |
| Meaning | None to this spec. `x` never affects balances, and a client MUST fold an expense the same whatever is in it |

**`x` survives edits by clients that have never heard of it.** When a reducer folds an `expense.edit`, the expense's `x` becomes the old `x` with the edit's `x` laid over it, key by key; a key whose value in the edit is `null` is removed; an `x` that ends up empty is absent. So:

- an edit with no `x` (the reference web app's, the CLI's) leaves every entry as it was;
- a client changes or adds its own keys by sending just those;
- a client removes a key by sending it as `null`.

This is done in the fold, not asked of each client, so that no client can lose another's data by being simple. A client MUST NOT send keys it does not own, except to remove them at a person's request.

```json
{ "kind": "expense.edit",
  "body": { "id": "exp00001", "description": "Dinner", "amount": 10000, "payer": "anna0001", "date": "2026-11-21",
            "split": { "mode": "equal" }, "owed": { "anna0001": 3333, "ben00002": 3333, "carl0003": 3334 },
            "x": { "acme.category": "food", "acme.old": null } } }
```

Payments cannot be edited, so a payment's `x` is simply what it was added with.

What this does not bound: an expense edited many times can collect more than 1 KB of `x` in total (1 KB per edit, as many edits as the log's caps allow). The log's own limits are the bound.

## 12. Links

From `docs/protocol.md`; nothing here is specific to cost splitting.

| Link | Meaning |
| --- | --- |
| `<origin>/join/<spaceId>#<token>` | An invite, a claim link (join as an existing member, such as a placeholder), a device link, or a view link. `POST /preview` says which |
| `<origin>/transfer#<spaceId>.<token>,<spaceId>.<token>,…` | One device-link token per group, to bring the same member to another device or client |

The token is in the fragment and never reaches a server through the URL. Group settings for this app: view-link watchers get the member list, and editors may invite, add placeholders and make claim links, also for a member who has already joined (their new phone; the old one is signed out) (`config` in `worker/index.ts`). A new claim link for a member revokes the unused one before it. The preview of an ordinary invite lists the placeholders nobody has joined as, and `POST /join` with `as: <memberId>` joins as one of them.

**Open:** `<origin>` is both where the server is and where the reference app is served. A frontend on its own domain cannot make a link that names our server. Proposal: `https://<frontend>/join/<spaceId>#<token>@<server-host>`, where a missing `@…` means the link's own origin. Old links stay valid.

## 13. Versions

- A reducer skips ops whose `v` it does not know, and keeps them, so the fold picks them up after an update. Skipping an informational kit op (`member.join`, `member.claim`, section 6) loses nothing, and is never a reason to tell the user to update.
- The server refuses kinds and versions it does not know. Servers are updated before the clients that write a new version.
- A published body shape does not change. A new optional field MAY be added to a version only if old clients ignoring it still compute the same balances. Anything that changes balances needs a new `v`.

**A client MUST NOT drop the app's own ops silently.** When its fold skips a confirmed op of this app's kinds (any kind outside `space.` and `member.`) because the kind is unknown, `v` is one it doesn't know, or the body fails section 3, its balances may be wrong, since the server accepted that op and a newer client can read it. Such a client:

- MUST look for a newer version of itself straight away, and SHOULD switch to it at the next moment that doesn't interrupt the person (the reference app: a fresh start, or coming back after ten minutes away);
- MUST tell the person, in the group, when no newer version can be had. The reference app shows one quiet line: "A few entries need a newer version";
- MUST NOT count the informational kit ops (`member.join`, `member.claim`, section 6), and does not count its own unconfirmed ops, adds that reuse an id, or edits and removals of an id that isn't there: those leave nothing out.

The reference fold counts them as `unread` (`core/ops.ts`).

`icon` was added to version 1 this way: optional, and no effect on balances. So was `x`.

Since 2026-11-26 a body with a field the server does not know is refused, so "a new optional field" now takes a server update first, like a new kind. A client that wants a field of its own without waiting for one uses `x`.

**Open:** kinds are not namespaced. `expense.add` is fine on a server that only does cost splitting. If one server ever hosts several apps, or other apps publish specs, kinds should carry a prefix (`split.expense.add`, or a reverse-DNS name as AT Protocol does). Cheaper to decide before publishing than after.

## 14. A worked example

A group in EUR with three members: Anna `anna0001`, Ben `ben00002`, Carl `carl0003`. The numbers below come from running `apps/costsplit/src/core` on these ops.

**Op 1.** Anna paid 100.00 for dinner, split equally.

```json
{ "id": "exp00001", "kind": "expense.add", "v": 1, "at": 1795680000000,
  "body": { "description": "Dinner", "amount": 10000, "payer": "anna0001", "date": "2026-11-20",
            "split": { "mode": "equal" },
            "owed": { "anna0001": 3333, "ben00002": 3333, "carl0003": 3334 } } }
```

10000 / 3 is 3333 each with 1 left over. `fnv1a32("exp00001") mod 3 = 2`, so the rotated order is Carl, Anna, Ben; all remainders are equal, so Carl, first in that order, gets the extra cent.

**Op 2.** Ben paid 50.00 for a taxi; Anna counts double.

```json
{ "id": "exp00002", "kind": "expense.add", "at": 1795766400000,
  "body": { "description": "Taxi", "amount": 5000, "payer": "ben00002", "date": "2026-11-21",
            "split": { "mode": "shares", "weights": { "anna0001": 2, "ben00002": 1 } },
            "owed": { "anna0001": 3333, "ben00002": 1667 }, "icon": "taxi" } }
```

Anna: 5000 × 2 / 3 = 3333, remainder 1. Ben: 5000 × 1 / 3 = 1666, remainder 2. One unit is left and goes to the larger remainder: Ben owes 1667.

**Op 3.** Carl gave Anna 20.00.

```json
{ "id": "pay00001", "kind": "payment.add", "at": 1795852800000,
  "body": { "from": "carl0003", "to": "anna0001", "amount": 2000, "date": "2026-11-22" } }
```

**Balances**

| | Dinner | Taxi | Payment | Net |
| --- | --- | --- | --- | --- |
| Anna | +10000 − 3333 | − 3333 | − 2000 | **+1334** |
| Ben | − 3333 | +5000 − 1667 | | **0** |
| Carl | − 3334 | | +2000 | **−1334** |

**Settle-up:** `[{ "from": "carl0003", "to": "anna0001", "amount": 1334 }]`. Carl pays Anna 13.34 €.

**Refused by the server:** the same dinner with `owed` of 3334, 3333, 3333 ("that isn't an equal split": the cent is on the wrong person for this id); with `owed` summing to 9999 ("the split doesn't add up to the total"); with `"amount": 100.5`; with a payer who is not in the group; from a viewer. With Anna as the author of op 1, an `expense.edit` or `expense.remove` of the dinner by Ben or Carl ("only whoever added this can change it"), though both are in it.

## Open questions, collected

| # | Question | Section |
| --- | --- | --- |
| 1 | ~~Unknown fields: refuse, or allow a capped extension object that edits must preserve?~~ **Decided:** refused, with one 1 KB object `x` that the fold merges across edits | 11 |
| 2 | Currency digits: a table in the spec, or stored in the group's info? | 9 |
| 3 | ~~May a group's currency change once it has expenses?~~ **Decided:** no; while the group has none it may | 9 |
| 4 | Icons: a published registry, a Unicode emoji, or a hint with no shared meaning? | 10 |
| 5 | ~~An edit without `icon`: keep the old one or clear it?~~ **Decided:** it clears it; only `x` is merged | 3.4 |
| 6 | Settle-up: mandatory algorithm, or "any list that zeroes the balances"? | 8 |
| 7 | Namespacing of kinds before publication? | 13 |
| 8 | A link format that names the server separately from the frontend | 12 |
| 9 | Should `date` have bounds? Today any real day from year 0000 to 9999 passes | 2 |
| 10 | Should a payment or an expense be allowed to name someone who left? Today yes | 5 |
| 11 | ~~Entry ownership: may any editor delete anyone's expense?~~ **Decided** (owner, 2026-11-30): only whoever added an entry changes or removes it; once they have left or were removed, the group's owner may as well (no one else, and no override while they're in) | 5 |
| 12 | `description` is counted in code points before trimming; a client counting graphemes or bytes will disagree at the edge | 3.1 |
| 13 | ~~Joining is not an op, so "who joined when" cannot be folded from the log~~ **Decided:** the server writes `member.join` and `member.claim` (informational) since 2026-11-28; joins before that are only in the member list | 6 |
| 14 | Features that would each need a new version or kind: several currencies in one group, categories, receipts, recurring expenses, itemised bills, percentages as a mode of their own | 13 |
