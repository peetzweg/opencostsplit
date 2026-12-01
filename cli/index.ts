// Open Cost Split from a terminal: the same groups, the same core (`src/core`), the same server-side rules as
// the web app. For a person at a terminal, and for scripts and bots. The whole story: docs/cli.md.
//
//   pnpm cli                                    a menu: your groups, a group, what to do in it
//   pnpm cli <command> [arguments] [flags]      see: pnpm cli --help
//   costsplit …   or   ocs …                    the same, once linked (see "Installing" below); usage
//                                               lines and messages use the name it was called by (NAME, args.ts)
//
// Commands: link, join, ls, new, show, add, edit, rm, settle, invite, device, export, watch, leave, forget.
// The full list with their arguments is `helpText` in args.ts, which is what --help prints.
//
// Two ways to use it, decided by `canAsk` (args.ts):
// - A person: stdin and stdout are terminals. Anything missing is asked for (a group picker, the amount,
//   who paid, the split, …) with @clack/prompts, in black and white (ui.ts). Escape or Ctrl-C cancel:
//   exit code 130, no stack trace.
// - A script: stdin or stdout isn't a terminal, or --no-input, --json, or $CI. Nothing is ever asked:
//   anything missing fails at once with exit code 2. --json prints machine-readable results on stdout
//   (amounts in minor units, cents); everything said along the way goes to stderr. Deleting, leaving and
//   forgetting need --yes.
//
// Exit codes: 0 done; 1 it couldn't be done (refused by the server, a link that no longer works, no such
// group or person, no connection); 2 the command line is wrong; 130 cancelled.
//
// Another device of yours: in the app, Settings → "Use on another device" makes a link that works once,
// for an hour. `costsplit link -` takes it from stdin (`pbpaste | costsplit link -`), or run `costsplit link`
// and paste it: no fighting the shell over the `#`. This machine becomes one more device of the same
// member; the phone stays signed in. The other way round, `costsplit device` makes such a link here.
//
// Data and keys live in ~/.costsplit (or $SPACES_DIR). The server is $SPACES_URL, else the one this
// machine already uses, else the one the first link points at, else the app's own (app.config.ts).
//
// Installing: `pnpm cli` from apps/costsplit runs it with tsx. As `costsplit` and `ocs` on your PATH (both
// `bin` entries in package.json point at cli/costsplit.mjs), from apps/costsplit:
//   ln -sf "$PWD/cli/costsplit.mjs" ~/.local/bin/costsplit && ln -sf "$PWD/cli/costsplit.mjs" ~/.local/bin/ocs
// This file is the one entry, and nothing at runtime needs tsx or a path into the repo, so it compiles
// into one executable: `pnpm cli:compile` (Bun) makes cli/build/costsplit and an `ocs` symlink. A
// Homebrew formula would install the same two names. Findings: docs/cli.md, "A single executable".
import pkg from "../package.json" with { type: "json" };
import { canAsk, CliError, EXIT, helpText, parseArgs } from "./args.ts";
import { run } from "./commands.ts";
import { menu } from "./menu.ts";
import { close, interrupt, mode, problem } from "./ui.ts";

/** Ctrl-C outside a question (a question handles its own): stop watching in the menu, else end. */
process.on("SIGINT", () => {
  if (interrupt()) return;
  close();
  exit(EXIT.cancelled);
});

/** End once stdout has taken everything: on macOS a pipe is written asynchronously, and exit would cut a long export short. */
function exit(code: number): never {
  process.stdout.write("", () => process.exit(code));
  return undefined as never;
}

async function main(): Promise<number> {
  const { command, args, flags } = parseArgs(process.argv.slice(2));
  if (flags.version) {
    console.log(pkg.version);
    return EXIT.ok;
  }
  if (flags.help || command === "help") {
    console.log(helpText(command === "help" ? args[0] : command));
    return EXIT.ok;
  }
  mode.json = Boolean(flags.json);
  mode.ask = canAsk({ stdin: process.stdin.isTTY, stdout: process.stdout.isTTY, flags, env: process.env });
  if (!command) {
    if (!mode.ask) throw new CliError(`${helpText()}\n\nNo command given (the menu needs a terminal).`, EXIT.usage);
    await menu();
    return EXIT.ok;
  }
  await run(command, args, flags);
  close();
  return EXIT.ok;
}

main().then(exit, (e: unknown) => {
  close();
  if (e instanceof CliError) {
    if (e.message) problem(e.message);
    return exit(e.code);
  }
  // Anything else is unexpected: the message, and the stack only when asked for.
  const error = e as Error & { cause?: { code?: string } };
  const offline = error?.message === "fetch failed" || /ECONNREFUSED|ENOTFOUND|EAI_AGAIN/.test(String(error?.cause?.code ?? ""));
  problem(offline ? "Couldn't reach the server. Check the connection and try again." : (error?.message ?? String(e)));
  if (process.env.COSTSPLIT_DEBUG) console.error(error?.stack);
  return exit(EXIT.failed);
});
