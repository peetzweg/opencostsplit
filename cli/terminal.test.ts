// The CLI in a real (pseudo-)terminal and out of one, with no server: when it asks, and how it ends.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { drive, KEY } from "./test/terminal.ts";

const dir = mkdtempSync(join(tmpdir(), "ocs-cli-test-"));
after(() => rmSync(dir, { recursive: true, force: true }));
// Nowhere to reach: nothing here may need a server.
const env: NodeJS.ProcessEnv = { ...process.env, SPACES_DIR: dir, SPACES_URL: "http://127.0.0.1:9", LC_ALL: "en_US.UTF-8" };
delete env.CI;

/** The CLI with stdin and stdout as pipes: a script. */
function script(args: string[], extra: NodeJS.ProcessEnv = {}) {
  return new Promise<{ code: number; out: string; err: string }>((resolve) => {
    const child = execFile(join(import.meta.dirname, "../node_modules/.bin/tsx"), [join(import.meta.dirname, "index.ts"), ...args], { env: { ...env, ...extra }, timeout: 30_000 }, (error, out, err) =>
      resolve({ code: error ? (typeof error.code === "number" ? error.code : 1) : 0, out, err }),
    );
    child.stdin?.end();
  });
}

test("at a terminal, no command opens the menu; Escape ends it with 130 and no stack trace", async () => {
  const run = await drive([], [{ see: "Join with an invite", keys: KEY.escape }], env);
  assert.equal(run.code, 130, run.screen);
  assert.match(run.screen, /No groups on this machine yet/);
  assert.match(run.screen, /Add groups from a link/);
  assert.match(run.screen, /Cancelled\./);
  assert.doesNotMatch(run.screen, /\n\s+at /, "no stack trace");
});

test("the menu is black and white: no colour codes reach the terminal", async () => {
  const run = await drive([], [{ see: "Quit", keys: KEY.ctrlC }], env);
  assert.equal(run.code, 130);
  assert.doesNotMatch(run.raw, /\x1b\[(3[0-79]|9[0-7])m/);
});

test("link at a terminal asks for the link instead of failing; Ctrl-C cancels", async () => {
  const run = await drive(["link"], [{ see: "Paste the link", keys: "not a link" + KEY.enter }, { see: "isn't a link from the app", keys: KEY.ctrlC }], env);
  assert.equal(run.code, 130, run.screen);
});

test("a script is never asked: what's missing fails at once with 2, saying how to give it", async () => {
  const piped = await script(["link"]);
  assert.equal(piped.code, 2);
  assert.match(piped.err, /pbpaste \| costsplit link -/);
  assert.equal(piped.out, "", "stdout is for results only");
  const add = await script(["add"]);
  assert.equal(add.code, 2);
  assert.match(add.err, /Which group\? costsplit add <group>/);
  const none = await script([]);
  assert.equal(none.code, 2);
  assert.match(none.err, /the menu needs a terminal/);
});

test("--no-input and CI keep a terminal from asking too", async () => {
  const flag = await drive(["link", "--no-input"], [], env);
  assert.equal(flag.code, 2, flag.screen);
  assert.match(flag.screen, /Give the link/);
  const ci = await drive(["link"], [], { ...env, CI: "true" });
  assert.equal(ci.code, 2, ci.screen);
});

test("--version, --help, and usage errors", async () => {
  assert.match((await script(["--version"])).out, /^\d+\.\d+\.\d+\n$/);
  const help = await script(["--help"]);
  assert.equal(help.code, 0);
  assert.match(help.out, /Exit codes/);
  const wrong = await script(["ls", "--currency", "EUR"]);
  assert.equal(wrong.code, 2);
  assert.match(wrong.err, /ls has no --currency/);
});

test("link - reads the link from stdin", async () => {
  const run = await new Promise<{ code: number; err: string }>((resolve) => {
    const child = execFile(join(import.meta.dirname, "../node_modules/.bin/tsx"), [join(import.meta.dirname, "index.ts"), "link", "-"], { env, timeout: 30_000 }, (error, _out, err) => resolve({ code: error ? (error.code as number) : 0, err }));
    child.stdin!.end("this is not a link\n");
  });
  assert.equal(run.code, 2);
  assert.match(run.err, /isn't a link from the app/);
});
