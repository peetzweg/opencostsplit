/**
 * The command line, read without side effects: which command, its words, its flags; and whether this run
 * may ask anything. Kept apart from the rest so it can be tested without a server or a terminal.
 */

/**
 * The name this run was called by, for usage lines and messages: `ocs` (the short alias) or `costsplit`.
 * Read from how it was started: the script's path under node (a link named `ocs`), argv[0] in a compiled
 * binary (a symlink named `ocs`). Anything else, `pnpm cli` included, is `costsplit`.
 */
export function nameFrom(...paths: (string | undefined)[]): "costsplit" | "ocs" {
  return paths.some((p) => p && /^ocs(\.[a-z]+)?$/i.test(p.split(/[\\/]/).pop()!)) ? "ocs" : "costsplit";
}

export const NAME = nameFrom(process.argv0, process.argv[1]);

/** How the CLI ends. Documented in `costsplit --help` and at the top of index.ts. */
export const EXIT = {
  ok: 0,
  /** It couldn't be done: the server refused it, the link no longer works, no such group or person, no connection. */
  failed: 1,
  /** The command line is wrong: an unknown command or flag, something missing that can't be asked for, a value that can't be read. */
  usage: 2,
  /** Ctrl-C, or Escape at a question. */
  cancelled: 130,
} as const;

/** A way for a command to end: the message goes to stderr, the code is the exit code. */
export class CliError extends Error {
  constructor(
    message: string,
    readonly code: number = EXIT.failed,
  ) {
    super(message);
  }
}

export const usage = (message: string) => new CliError(message, EXIT.usage);

/** Flags every command takes. */
const GLOBAL = ["json", "no-input", "help", "version"] as const;
/** Flags that are a switch; every other flag takes a value. */
const SWITCHES = new Set<string>([...GLOBAL, "yes", "delete"]);
const SHORT: Record<string, string> = { h: "help", y: "yes", v: "version" };

export interface Command {
  /** The words after the command, as shown in help. */
  args: string;
  flags: readonly string[];
  about: string;
}

/** Every command, in the order `--help` lists them. */
export const COMMANDS: Record<string, Command> = {
  link: { args: "[<url> | -]", flags: ["name", "as"], about: 'add your groups from the app ("Use on another device")' },
  join: { args: "[<url> | -]", flags: ["name", "as"], about: "accept an invite, a claim link or a view-only link" },
  ls: { args: "", flags: [], about: "your groups on this machine" },
  new: { args: "[<title>]", flags: ["currency", "name"], about: "start a group" },
  show: { args: "[<group>]", flags: [], about: "expenses, balances, who owes whom" },
  add: { args: "[<group> <amount> <description…>]", flags: ["paid-by", "split", "date"], about: "add an expense" },
  edit: { args: "[<group> <expense>]", flags: ["amount", "description", "paid-by", "split", "date"], about: "change an expense you added" },
  rm: { args: "[<group> <entry>]", flags: ["yes"], about: "delete an expense or a payment you added" },
  settle: { args: "[<group> [<from> <to> [<amount>]]]", flags: ["date"], about: "who should pay whom; with names, record that payment" },
  invite: { args: "[<group>]", flags: ["kind", "for"], about: "make an invite link" },
  device: { args: "[<group>]", flags: [], about: "make a link that adds your groups to your phone or another computer" },
  export: { args: "[<group>]", flags: [], about: "the group as CSV (--json: everything, as JSON)" },
  watch: { args: "[<group>]", flags: [], about: "print changes as they happen, until Ctrl-C" },
  leave: { args: "[<group>]", flags: ["yes", "delete"], about: "leave a group, on every device of yours" },
  forget: { args: "[<group>]", flags: ["yes"], about: "remove a group from this machine only" },
};

export const ALIASES: Record<string, string> = { list: "ls", remove: "rm", delete: "rm", pay: "settle" };

export interface Parsed {
  /** Undefined: no command at all (the menu, in a terminal). */
  command?: string;
  args: string[];
  flags: Record<string, string | true>;
}

/** Read argv (without `node` and the script). Throws a usage error for anything it doesn't know. */
export function parseArgs(argv: readonly string[]): Parsed {
  const args: string[] = [];
  const flags: Record<string, string | true> = {};
  let command: string | undefined;
  let rest = false;
  for (let i = 0; i < argv.length; i++) {
    const word = argv[i]!;
    if (rest || word === "-" || !word.startsWith("-") || /^-\d/.test(word)) {
      // A negative number is a word (an amount), not a flag.
      if (command === undefined && !rest && word !== "-") command = word;
      else args.push(word);
      continue;
    }
    if (word === "--") {
      rest = true;
      continue;
    }
    const long = word.startsWith("--");
    const [rawName = "", inline] = long ? splitOnce(word.slice(2), "=") : [SHORT[word.slice(1)] ?? word.slice(1), undefined];
    const name = rawName.toLowerCase();
    if (!long && !SHORT[word.slice(1)]) throw usage(`Unknown option ${word}. See: ${NAME} --help`);
    if (SWITCHES.has(name)) {
      if (inline !== undefined) throw usage(`--${name} takes no value`);
      flags[name] = true;
      continue;
    }
    if (!Object.values(COMMANDS).some((c) => c.flags.includes(name))) throw usage(`Unknown option --${name}. See: ${NAME} --help`);
    const value = inline ?? argv[++i];
    if (value === undefined || (inline === undefined && value.startsWith("--"))) throw usage(`--${name} needs a value`);
    flags[name] = value;
  }
  if (command !== undefined) command = ALIASES[command] ?? command;
  if (command !== undefined && command !== "help" && !COMMANDS[command]) throw usage(`Unknown command "${command}". See: ${NAME} --help`);
  const spec = command && COMMANDS[command];
  if (spec) {
    const other = Object.keys(flags).find((f) => !(GLOBAL as readonly string[]).includes(f) && !spec.flags.includes(f));
    if (other) throw usage(`${command} has no --${other}. See: ${NAME} ${command} --help`);
  }
  return { command, args, flags };
}

function splitOnce(text: string, by: string): [string, string | undefined] {
  const at = text.indexOf(by);
  return at < 0 ? [text, undefined] : [text.slice(0, at), text.slice(at + 1)];
}

/** A flag's value as text; a switch given where a value was expected can't happen (parseArgs). */
export const flagText = (flags: Parsed["flags"], name: string) => (typeof flags[name] === "string" ? (flags[name] as string) : undefined);

/**
 * Whether this run may ask questions: only with a person at a terminal on both ends, and never when told
 * not to (`--no-input`), in CI, or when the output is for a program (`--json`). Otherwise anything missing
 * is a usage error, at once: a script never hangs on a question nobody will answer.
 */
export function canAsk({ stdin, stdout, flags, env }: { stdin: boolean | undefined; stdout: boolean | undefined; flags: Parsed["flags"]; env: Record<string, string | undefined> }): boolean {
  if (!stdin || !stdout) return false;
  if (flags["no-input"] || flags.json) return false;
  const ci = env.CI;
  if (ci !== undefined && ci !== "" && ci !== "0" && ci.toLowerCase() !== "false") return false;
  return true;
}

/** `costsplit --help` (or `ocs --help`), or the help for one command, in the name it was called by. */
export function helpText(command?: string, name: string = NAME): string {
  const spec = command ? COMMANDS[command] : undefined;
  const flagHelp: Record<string, string> = {
    name: "--name <you>         your name in the group (only when you join as someone new)",
    as: "--as <name>          join as someone already on the list by name",
    currency: "--currency <code>    a three-letter code (default EUR)",
    "paid-by": "--paid-by <name>     who paid (default: me)",
    split: '--split <how>        "anna,bob" equally between them; "anna=12.50,bob=7.50" exact amounts; "anna:2,bob:1" by shares (default: equally between everyone)',
    date: "--date YYYY-MM-DD    the day (default: today)",
    amount: "--amount <amount>    a new total",
    description: "--description <text> new words for it",
    kind: "--kind <kind>        personal (works once, the default), group (anyone, for a day) or view (look, don't change)",
    for: "--for <name>         a personal link for someone on the list: they join as that person",
    yes: "--yes, -y            don't ask to confirm",
    delete: "--delete             you own the group: delete it for everyone",
  };
  if (spec) {
    return [
      `${name} ${command} ${spec.args}`.trimEnd(),
      `  ${spec.about}`,
      ...(spec.flags.length ? ["", ...spec.flags.map((f) => `  ${flagHelp[f]}`)] : []),
      "",
      "  --json               machine-readable output on stdout",
      "  --no-input           never ask: fail with exit code 2 if something is missing",
    ].join("\n");
  }
  const width = Math.max(...Object.entries(COMMANDS).map(([word, c]) => `${word} ${c.args}`.length));
  return [
    "Open Cost Split, in a terminal. Run it with nothing after it for a menu.",
    "",
    `Usage: ${name} <command> [arguments] [flags]`,
    "       costsplit and ocs are the same command",
    "",
    ...Object.entries(COMMANDS).map(([word, c]) => `  ${`${word} ${c.args}`.padEnd(width)}  ${c.about}`),
    "",
    `  <group>   its title, or the start of its id (see: ${name} ls)`,
    "  <name>    a member's name, or the start of it; \"me\" is you",
    `  <entry>   an expense's description, or the start of an id (see: ${name} show <group> --json)`,
    `  <url> -   read the link from stdin, e.g. pbpaste | ${name} link -`,
    "",
    "Flags",
    "  --json        machine-readable output on stdout (ls, show, add, edit, rm, settle, new, invite, device, link, join, export, watch, leave, forget)",
    "  --no-input    never ask; anything missing fails with exit code 2. Also when stdin or stdout isn't a terminal, with --json, or when CI is set",
    `  --help, -h    this, or the help for one command: ${name} add --help`,
    "  --version, -v the version",
    "",
    "Exit codes",
    "  0    done",
    "  1    it couldn't be done: refused by the server, a link that no longer works, no such group or person, no connection",
    "  2    the command line is wrong: unknown command or flag, something missing, a value that can't be read",
    "  130  cancelled (Ctrl-C, or Escape at a question)",
    "",
    "Data lives in ~/.costsplit (or $SPACES_DIR). The server comes from the first link you add, or $SPACES_URL.",
  ].join("\n");
}
