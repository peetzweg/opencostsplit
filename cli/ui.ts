/**
 * Talking to a person, or to a program. Questions are @clack/prompts (small, kept up, and Escape and
 * Ctrl-C both cancel a question out of the box), drawn in black and white like the app: its colours are
 * taken out on the way to the terminal, its grey kept as dim. Results go to stdout, as text or as JSON;
 * anything said along the way goes to stderr.
 */
import { Writable } from "node:stream";
import { styleText } from "node:util";
import * as p from "@clack/prompts";
import { CliError, EXIT, usage } from "./args.ts";

/** Clack's colours, gone; its grey (the guide down the left) as dim; bold, dim and inverse kept. */
export function mono(text: string): string {
  return text
    .replace(/\x1b\[90m([^\x1b]*)\x1b\[39m/g, "\x1b[2m$1\x1b[22m")
    .replace(/\x1b\[(?:3[0-8]|39|9[0-7]|4[0-8]|49|10[0-7])m/g, "");
}

/** The terminal, through `mono`. Clack asks its output for its size and whether it's a terminal. */
class MonoStream extends Writable {
  readonly isTTY = true;
  constructor(private readonly out: NodeJS.WriteStream) {
    super();
    out.on("resize", () => this.emit("resize"));
  }
  get columns() {
    return this.out.columns;
  }
  get rows() {
    return this.out.rows;
  }
  override _write(chunk: Buffer | string, _: BufferEncoding, done: (error?: Error | null) => void) {
    this.out.write(mono(chunk.toString()), done);
  }
}

let output: MonoStream | undefined;
const out = () => (output ??= new MonoStream(process.stdout));

/** The run's mode: set once in index.ts from the command line and the terminal. */
export const mode = { ask: false, json: false };
/** Whether the frame of questions (the line down the left) has been started. */
let framed = false;

function frame() {
  if (framed) return;
  framed = true;
  p.intro(styleText("bold", "Open Cost Split"), { output: out() });
}

/** The end of the frame, if one was started. */
export function close(message = "") {
  if (framed) p.outro(message, { output: out() });
  framed = false;
}

/** A question answered, or the run cancelled: exit code 130, no stack trace. */
function answered<T>(value: T): Exclude<T, symbol> {
  if (p.isCancel(value)) {
    if (framed) p.cancel("Cancelled.", { output: out() });
    framed = false;
    throw new CliError("", EXIT.cancelled);
  }
  return value as Exclude<T, symbol>;
}

export type Choice<T> = { value: T; label: string; hint?: string };

export const ask = {
  async text(message: string, { initial, placeholder, defaultValue, validate }: { initial?: string; placeholder?: string; defaultValue?: string; validate?: (value: string) => string | undefined } = {}) {
    frame();
    return answered(await p.text({ message, initialValue: initial, placeholder, defaultValue, validate: validate && ((v) => validate((v ?? "").trim() || defaultValue || "")), output: out() })).trim() || defaultValue || "";
  },
  async select<T>(message: string, options: Choice<T>[], initial?: T): Promise<T> {
    frame();
    return answered<T | symbol>(await p.select<T>({ message, options: options as never, initialValue: initial, maxItems: 12, output: out() }));
  },
  async multiselect<T>(message: string, options: Choice<T>[], initial: T[]): Promise<T[]> {
    frame();
    return answered<T[] | symbol>(await p.multiselect<T>({ message, options: options as never, initialValues: initial, required: true, output: out() }));
  },
  async confirm(message: string, initial = false) {
    frame();
    return answered(await p.confirm({ message, initialValue: initial, output: out() }));
  },
};

/**
 * What a command needs: given on the command line, asked for in a terminal, or else a usage error that
 * says how to give it. `ask` only runs in a terminal.
 */
export async function need<T>(given: T | undefined, question: () => Promise<T>, missing: string): Promise<T> {
  if (given !== undefined) return given;
  if (!mode.ask) throw usage(missing);
  return question();
}

/** The result of a command, for a person: in the frame if questions were asked, else plain on stdout. */
export function say(text: string) {
  if (mode.json) return;
  if (framed) p.log.message(text, { output: out() });
  else console.log(text);
}

/** Something done, for a person. */
export function done(text: string) {
  if (mode.json) return;
  if (framed) p.log.success(text, { output: out() });
  else console.log(text);
}

/** Something on the way (offline, a copy on this machine): never on stdout, which is for results. */
export function aside(text: string) {
  if (framed) p.log.warn(text, { output: out() });
  else console.error(text);
}

/** A mistake shown in the menu, which then carries on. */
export function problem(text: string) {
  if (framed) p.log.error(text, { output: out() });
  else console.error(text);
}

/** The machine-readable result, when --json was given. */
export function data(value: unknown) {
  if (mode.json) process.stdout.write(JSON.stringify(value, null, 2) + "\n");
}

/** Waiting on the server, in a terminal: a quiet line that goes away when it's done. */
export async function waiting<T>(message: string, work: Promise<T>): Promise<T> {
  if (!framed) return work;
  const s = p.spinner({ output: out() });
  s.start(message);
  try {
    return await work;
  } finally {
    s.clear();
  }
}

/** The frame is up: in the menu, or after a question. */
export const inFrame = () => framed;
export const startFrame = frame;

/** What Ctrl-C does outside a question: end the run (index.ts), or, while something listens here, only that. */
let interrupted: (() => void) | undefined;
export function onInterrupt(fn: () => void) {
  interrupted = () => {
    interrupted = undefined;
    fn();
  };
}
/** Ctrl-C outside a question: true if something took it (watching, in the menu). */
export function interrupt(): boolean {
  if (!interrupted) return false;
  interrupted();
  return true;
}
