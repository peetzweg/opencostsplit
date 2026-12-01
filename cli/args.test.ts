import assert from "node:assert/strict";
import { test } from "node:test";
import { canAsk, CliError, COMMANDS, EXIT, helpText, nameFrom, parseArgs } from "./args.ts";
import { mono } from "./ui.ts";

const code = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    return e instanceof CliError ? e.code : "not a CliError";
  }
  return "no error";
};

test("no command: the menu (in a terminal)", () => {
  assert.deepEqual(parseArgs([]), { command: undefined, args: [], flags: {} });
});

test("words after the command are its arguments, in order; flags anywhere, with a space or =", () => {
  assert.deepEqual(parseArgs(["add", "Lisbon trip", "12,50", "--paid-by", "bob", "Pastéis", "de", "nata", "--split=alice,bob", "--json"]), {
    command: "add",
    args: ["Lisbon trip", "12,50", "Pastéis", "de", "nata"],
    flags: { "paid-by": "bob", split: "alice,bob", json: true },
  });
});

test("- is a word (the link on stdin); a negative number is a word; after -- everything is", () => {
  assert.deepEqual(parseArgs(["link", "-"]).args, ["-"]);
  assert.deepEqual(parseArgs(["settle", "g", "anna", "bob", "-5"]).args, ["g", "anna", "bob", "-5"]);
  assert.deepEqual(parseArgs(["add", "g", "3", "--", "--not-a-flag"]).args, ["g", "3", "--not-a-flag"]);
});

test("short flags and aliases", () => {
  assert.deepEqual(parseArgs(["rm", "g", "x", "-y"]).flags, { yes: true });
  assert.equal(parseArgs(["-h"]).flags.help, true);
  assert.equal(parseArgs(["-v"]).flags.version, true);
  assert.equal(parseArgs(["list"]).command, "ls");
  assert.equal(parseArgs(["remove", "g", "x"]).command, "rm");
});

test("anything unknown or incomplete is a usage error (exit code 2)", () => {
  assert.equal(code(() => parseArgs(["frobnicate"])), EXIT.usage);
  assert.equal(code(() => parseArgs(["ls", "--wat"])), EXIT.usage);
  assert.equal(code(() => parseArgs(["ls", "-q"])), EXIT.usage);
  assert.equal(code(() => parseArgs(["add", "g", "3", "x", "--date"])), EXIT.usage);
  assert.equal(code(() => parseArgs(["add", "g", "--date", "--json"])), EXIT.usage);
  assert.equal(code(() => parseArgs(["ls", "--json=yes"])), EXIT.usage);
  // A flag that exists, on a command that doesn't take it.
  assert.equal(code(() => parseArgs(["ls", "--currency", "EUR"])), EXIT.usage);
  assert.equal(code(() => parseArgs(["new", "Trip", "--currency", "EUR", "--name", "Phil"])), "no error");
});

test("every command takes the global flags", () => {
  for (const name of Object.keys(COMMANDS)) assert.deepEqual(parseArgs([name, "--json", "--no-input"]).flags, { json: true, "no-input": true });
});

const terminal = { stdin: true, stdout: true, flags: {}, env: {} };

test("it asks only with a terminal on both ends", () => {
  assert.equal(canAsk(terminal), true);
  assert.equal(canAsk({ ...terminal, stdin: false }), false, "input piped in");
  assert.equal(canAsk({ ...terminal, stdout: undefined }), false, "output piped on");
});

test("--no-input, --json and CI mean never ask", () => {
  assert.equal(canAsk({ ...terminal, flags: { "no-input": true } }), false);
  assert.equal(canAsk({ ...terminal, flags: { json: true } }), false);
  assert.equal(canAsk({ ...terminal, env: { CI: "true" } }), false);
  assert.equal(canAsk({ ...terminal, env: { CI: "1" } }), false);
  // Set to say "not CI": still a person.
  assert.equal(canAsk({ ...terminal, env: { CI: "false" } }), true);
  assert.equal(canAsk({ ...terminal, env: { CI: "" } }), true);
});

test("the name it was called by: ocs for the short alias, costsplit otherwise", () => {
  assert.equal(nameFrom("node", "/Users/x/.local/bin/ocs"), "ocs");
  assert.equal(nameFrom("ocs", "/$bunfs/root/costsplit"), "ocs");
  assert.equal(nameFrom("/opt/homebrew/bin/ocs", undefined), "ocs");
  assert.equal(nameFrom("node", "/repo/apps/costsplit/cli/index.ts"), "costsplit");
  assert.equal(nameFrom("node", "/usr/local/bin/costsplit"), "costsplit");
  assert.equal(nameFrom("node", "/home/docs/bin/ocsv"), "costsplit");
});

test("help says the name it was called by, both names, the flags and every exit code", () => {
  const help = helpText(undefined, "ocs");
  assert.match(help, /Usage: ocs <command>/);
  assert.match(help, /costsplit and ocs are the same command/);
  for (const part of ["--json", "--no-input", "--version", "  0 ", "  1 ", "  2 ", "  130 "]) assert.ok(help.includes(part), part);
  for (const name of Object.keys(COMMANDS)) assert.match(help, new RegExp(`^  ${name} `, "m"));
  assert.match(helpText("add", "costsplit"), /^costsplit add \[<group> <amount> <description…>\]/);
});

test("the questions are drawn in black and white: colours out, grey as dim, bold and inverse kept", () => {
  assert.equal(mono("\x1b[90m│\x1b[39m  \x1b[36m◆\x1b[39m  \x1b[1mPick\x1b[22m"), "\x1b[2m│\x1b[22m  ◆  \x1b[1mPick\x1b[22m");
  assert.equal(mono("\x1b[32m✔\x1b[39m \x1b[7m space \x1b[27m \x1b[33mwarn\x1b[39m"), "✔ \x1b[7m space \x1b[27m warn");
});
