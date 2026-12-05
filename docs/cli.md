# The command line: `costsplit`, or `ocs` for short

Open Cost Split in a terminal: the same groups, the same core (`src/core`) and the same server-side rules as the app. It works for a person at a terminal, who gets a menu and is asked for whatever is missing, and for scripts and bots, which are never asked anything. `costsplit` and `ocs` are the same command; usage lines and messages use the name you typed.

## Run it

Installed: `brew install peetzweg/tap/opencostsplit` (see [Homebrew and releases](#homebrew-and-releases)), then `costsplit` or `ocs`.

From a checkout of this repo, after `pnpm install`:

```sh
pnpm cli                     # the menu
pnpm cli add --help          # any command
```

As commands on your PATH, both names, from this checkout (any directory on your PATH works in place of `~/.local/bin`):

```sh
ln -sf "$PWD/cli/costsplit.mjs" ~/.local/bin/costsplit && ln -sf "$PWD/cli/costsplit.mjs" ~/.local/bin/ocs
```

`package.json` has both as `bin` entries, pointing at the same file. Nothing is published to npm. `cli/costsplit.mjs` runs `cli/index.ts` through tsx, like `pnpm cli`. A release doesn't use it: see [A single executable](#a-single-executable).

## Next to your phone

You stay signed in on the phone; the computer becomes one more device of the same member.

1. In the app on the phone: **Settings** (the button on the list of groups) **→ Use on another device → Make a link**, then **Copy link** (or **Share** it to the computer). For one group only, open the group → **People → Use on another device**.
2. On the computer, within the hour (the link works once):

   ```sh
   pbpaste | costsplit link -
   ```

   Or run `costsplit link` and paste it when asked; either way the shell can't eat the part after the `#`.

The other way round, `costsplit device` makes such a link on the computer for the phone (or a second computer).

## At a terminal

With stdin and stdout both terminals, anything missing is asked for:

- `costsplit` alone: your groups (with your balance in each), then a group: show, add expense, settle up, record payment, change or delete, invite someone, export CSV, watch, leave. Also: new group, add groups from a link, join with an invite, use on another device.
- `link` / `join` ask you to paste the link, and for a name only when you join as someone new (or which of the names already on the list is you).
- `add` asks for the group, amount, description, who paid (you), the split (equally between everyone; or some of them, exact amounts, shares) and the day (today). Enter takes the default.
- `settle <group>` shows who should pay whom and offers to record one of those payments.
- `edit`, `rm`, `invite`, `leave` and `forget` pick and confirm the same way.

Escape or Ctrl-C cancels: exit code 130, no stack trace. In the menu, Ctrl-C while watching goes back to the menu. The questions are [@clack/prompts](https://github.com/bombshell-dev/clack), drawn in black and white (`cli/ui.ts` takes its colours out).

## In a script

It never asks when stdin or stdout isn't a terminal, with `--no-input`, with `--json`, or when `CI` is set. Anything missing then fails at once with exit code 2 and a line on stderr saying how to give it.

- `--json` (every command) prints the result as JSON on stdout. Amounts are whole minor units (cents) of the group's `currency`; `show` and `export` say `minorUnits`. `watch --json` prints one JSON object per line.
- stdout carries results only; anything said along the way (offline, a link's note) goes to stderr.
- `rm`, `leave` and `forget` need `--yes`; deleting a group you own needs `leave --delete --yes`.
- `link -` and `join -` read the link from stdin.
- **Unused groups.** A shared group that nobody joins and nothing is added to is removed by the server 30 days after it was shared (the protocol's "Unused spaces"). `new` says so; `ls` and `show` say when, while it's unused; `ls --json`, `show --json` and `new --json` have `expiresAt` (ISO 8601, `null` once it's used or for a group only on this machine). Once removed, `ls` says "removed: nobody used it", `standing` is `removed`, and `forget` lets it go.
- **New groups from one address: 3 an hour.** Over it, `new` still makes the group, on this machine (exit 0, `shared: false`, `waitMinutes` in `--json`), and says "You can make another group in 23 minutes"; it goes to the server with its first `invite`. An `invite` before then exits 1 with the same wait.

| Exit code | Means |
|---|---|
| 0 | done |
| 1 | it couldn't be done: refused by the server, a link that no longer works, no such group or person, no connection |
| 2 | the command line is wrong: unknown command or flag, something missing, a value that can't be read |
| 130 | cancelled (Ctrl-C, or Escape at a question) |

```sh
ocs new "Lisbon trip" --currency EUR --name Phil --json
ocs invite "Lisbon trip" --kind group          # the link on stdout, a note on stderr
ocs add "Lisbon trip" 42.50 Dinner --split anna,phil --json
ocs edit "Lisbon trip" Dinner --amount 45
ocs settle "Lisbon trip" --json | jq '.settle'
ocs settle "Lisbon trip" anna phil             # record the suggested payment
ocs rm "Lisbon trip" Dinner --yes
ocs export "Lisbon trip" > lisbon.csv
```

## Commands

`costsplit --help` is the full list; `costsplit <command> --help` the flags of one.

| Command | Does |
|---|---|
| `link [<url> \| -]` | add your groups from the app's "Use on another device" link |
| `join [<url> \| -] [--name] [--as]` | accept an invite, a claim link or a view-only link |
| `ls` | your groups on this machine |
| `new [<title>] [--currency] [--name]` | start a group (on the server at once, so it can be shared) |
| `show [<group>]` | expenses, balances, who owes whom |
| `add [<group> <amount> <description…>] [--paid-by] [--split] [--date]` | add an expense. Without `--split` it's the group's usual split: everyone, unless the group's settings leave someone out |
| `edit [<group> <expense>] [--amount] [--description] [--paid-by] [--split] [--date]` | change an expense you added |
| `rm [<group> <entry>] [--yes]` | delete an expense or a payment you added |
| `settle [<group> [<from> <to> [<amount>]]] [--date]` | who should pay whom; with names, record that payment |
| `invite [<group>] [--kind personal\|group\|view] [--for <name>]` | make an invite link (`--for`: for someone on the list by name) |
| `device [<group>]` | a link that adds your groups to another device of yours |
| `export [<group>]` | the group as CSV; with `--json`, everything with its activity |
| `watch [<group>]` | print changes as they happen, until Ctrl-C |
| `leave [<group>] [--yes] [--delete]` | leave a group, on every device of yours |
| `forget [<group>] [--yes]` | remove a group from this machine only |

Only whoever added an expense or payment may change or delete it; the group's owner may too once that person has left or was removed (`mayChange` in `src/core/rules.ts`, the same rule the server applies). A payment can be deleted, not changed, as in the app. Leaving signs out every device of that member, the phone too: to take a group off one computer only, use `forget`.

Data and keys live in `~/.costsplit` (or `$SPACES_DIR`). The server is `$SPACES_URL`, else the one this machine already uses (`~/.costsplit/server.txt`), else the one the first link points at, else the app's own, https://app.opencostsplit.app. The app's old address (`OLD_HOSTS` in `app.config.ts`) is the same server (one Worker answers at both): a `server.txt` that still says it is rewritten to the new one the next time the CLI runs, and links from either address are this machine's server. Nothing else changes: keys and groups are kept per directory and group, never per address (`currentServer` in `cli/groups.ts`, `cli/server.test.ts`).

## A single executable

The CLI is written to bundle into one file: one entry (`cli/index.ts`), no tsx and no paths into the repository at runtime (the version comes from `package.json` at build time, the server's address from `app.config.ts`), and a prompt library with no native parts. Both ways of making a binary were tried on 2026-12-01 (macOS, Apple silicon), and both passed all of `scripts/e2e-cli.ts` against a local server, the terminal parts included (`CLI_BIN=<binary> BASE=… tsx scripts/e2e-cli.ts`):

| | Command | Size | gzipped |
|---|---|---|---|
| **Bun** (1.3.14) | `pnpm cli:compile` (`bun build cli/index.ts --compile --minify`) | 61 MB | 24 MB |
| Node SEA (24.22) | bundle to one CJS file (`bun build --target=node --format=cjs`, 131 KB), `node --experimental-sea-config`, copy `node`, `postject` the blob in, `codesign --sign -` | 116 MB | 39 MB |

Bun is the one to ship: one step, half the size, and it cross-compiles (`--target=bun-darwin-arm64`, `bun-darwin-x64`, `bun-linux-x64`, `bun-linux-arm64`) from one machine. Node's way needs a bundler first, a Node binary per platform, and re-signing on macOS. Nothing blocks either. `--version` prints `version` from `package.json` (1.0.0 at the first release), read at build time.

## Homebrew and releases

```sh
brew install peetzweg/tap/opencostsplit
```

That installs the binary as `costsplit` and `ocs` as a symlink to it (`bin.install "costsplit"; bin.install_symlink "costsplit" => "ocs"`). The name check reads argv[0], so `ocs` usage lines say `ocs`. The formula is in the owner's tap, [peetzweg/homebrew-tap](https://github.com/peetzweg/homebrew-tap), not homebrew-core: a plain `brew install opencostsplit` would need homebrew-core, whose notability rules a new project doesn't meet yet.

A release is a version tag. Set `version` in `package.json`, commit, then `git tag v1.2.3 && git push origin v1.2.3`. `.github/workflows/release.yml` then:

1. checks that the tag is `package.json`'s version, and runs the typecheck and unit tests;
2. builds four binaries with `packaging/build.sh` (Bun, `--compile --minify`): `darwin-arm64` and `darwin-x64` on macOS, signed ad hoc there, `linux-x64` and `linux-arm64` on Linux (the x64 ones for Bun's `baseline` CPUs, so older machines run them too), and runs each one it can;
3. attaches `costsplit-<version>-<platform>.tar.gz` (the binary and `LICENSE`) and `SHA256SUMS` to a GitHub Release;
4. fills in `packaging/homebrew/opencostsplit.rb` with the version and checksums (`packaging/formula.mjs`) and commits it to the tap as `Formula/opencostsplit.rb`, with the repository secret `HOMEBREW_TAP_TOKEN` (a fine-grained token with Contents read and write on `peetzweg/homebrew-tap` only). Without the secret the Release is still made, and the run prints the formula to commit by hand.

Homebrew downloads the archives from the Release without a token, so `brew install` works only once this repository is public. The formula was checked on 2026-12-01 by installing it from a local tap with `file://` archives built by `packaging/build.sh`: `brew style` is clean, `costsplit` and `ocs` land on the PATH, and `brew test` passes.
