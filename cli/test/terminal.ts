/**
 * Drive the CLI as a person would: in a pseudo-terminal (terminal.py), waiting for words on the screen
 * and then pressing keys. Used by cli/terminal.test.ts and scripts/e2e-cli.ts.
 */
import { spawn } from "node:child_process";
import { join } from "node:path";

const APP = join(import.meta.dirname, "../..");

export const KEY = { enter: "\r", down: "\x1b[B", up: "\x1b[A", escape: "\x1b", ctrlC: "\x03", space: " " };

/** The screen as text: escape sequences out, carriage returns gone. */
export const plain = (screen: string) => screen.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "").replace(/\r/g, "");

/**
 * Run `costsplit <args>` in a terminal. Each step waits for `see` to be on the screen (since the last step
 * matched), then types `keys`. Resolves with the exit code and the whole screen.
 */
export function drive(args: string[], steps: { see: string | RegExp; keys: string }[], env: NodeJS.ProcessEnv): Promise<{ code: number | null; screen: string; raw: string }> {
  // $CLI_BIN: a compiled binary instead of the source.
  const cli = process.env.CLI_BIN ? [process.env.CLI_BIN] : [join(APP, "node_modules/.bin/tsx"), join(APP, "cli/index.ts")];
  const child = spawn("python3", ["-I", join(APP, "cli/test/terminal.py"), ...cli, ...args], { env: { ...env, TERM: "xterm-256color" } });
  let raw = "";
  let from = 0;
  let step = 0;
  const timer = setTimeout(() => child.kill("SIGKILL"), 60_000);
  const next = () => {
    while (step < steps.length) {
      const { see, keys } = steps[step]!;
      const screen = plain(raw.slice(from));
      const at = typeof see === "string" ? screen.indexOf(see) : screen.search(see);
      if (at < 0) return;
      from = raw.length;
      step++;
      // A moment for the prompt to finish drawing and start listening.
      setTimeout(() => child.stdin.write(keys), 150);
      return;
    }
  };
  child.stdout.on("data", (chunk: Buffer) => {
    raw += chunk.toString();
    next();
  });
  return new Promise((resolve) =>
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code, screen: plain(raw), raw });
    }),
  );
}
