// The speed measurements of review 2026-11-28, rerun on demand: pnpm perf [what…]. Not a check: it prints
// numbers to compare with the review's tables. See README.md here for what each part measures.
//   pnpm perf                      everything (about 10 minutes)
//   pnpm perf bench bundle         the logic in Node; where the script's bytes come from
//   pnpm perf load data sizes churn  in Chrome, against builds served on 127.0.0.1:5193 and :5194
//   pnpm perf static               dead CSS classes and unused exports
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const app = join(import.meta.dirname, "../..");
const here = import.meta.dirname;
const out = join(tmpdir(), "costsplit-perf");
const ALL = ["bench", "bundle", "load", "data", "sizes", "churn", "static"] as const;
const asked = process.argv.slice(2);
const parts: readonly string[] = asked.length ? asked : ALL;
for (const p of parts) if (!(ALL as readonly string[]).includes(p)) throw new Error(`Unknown part "${p}": one of ${ALL.join(", ")}`);

const run = (cmd: string, args: string[]) => {
  console.log(`\n$ ${cmd} ${args.join(" ")}`);
  const r = spawnSync(cmd, args, { cwd: app, stdio: "inherit" });
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(" ")} failed`);
};
const build = (dir: string, ...extra: string[]) => run("pnpm", ["exec", "vite", "build", "--outDir", dir, "--emptyOutDir", "--logLevel", "warn", ...extra]);
const serve = async (dir: string, port: number) => {
  // Something else answering there would be measured instead of this build.
  if (await fetch(`http://127.0.0.1:${port}/`).then(() => true, () => false)) throw new Error(`Port ${port} is taken: stop what's serving there first`);
  const child = spawn("node", [join(here, "serve.mjs"), dir, String(port)], { stdio: "inherit" });
  for (let i = 0; i < 50; i++) {
    if (await fetch(`http://127.0.0.1:${port}/`).then((r) => r.ok, () => false)) return child;
    await new Promise((r) => setTimeout(r, 100));
  }
  child.kill();
  throw new Error(`serve.mjs didn't come up on ${port}`);
};
const servers: ChildProcess[] = [];
process.on("exit", () => servers.forEach((s) => s.kill()));

if (parts.includes("bench")) {
  run("pnpm", ["exec", "tsx", join(here, "bench.ts")]);
  run("pnpm", ["exec", "tsx", join(here, "index-build.ts")]);
}
if (parts.includes("bundle")) {
  const dir = join(out, "dist-map");
  build(dir, "--sourcemap");
  const entry = readdirSync(join(dir, "client/assets")).find((f) => /^index-.*\.js$/.test(f))!;
  run("node", [join(here, "attrib.mjs"), join(dir, "client/assets", entry)]);
}
if (parts.some((p) => p === "load" || p === "data" || p === "sizes" || p === "churn")) run("pnpm", ["exec", "tsx", join(here, "seed.ts")]);
if (parts.includes("load") || parts.includes("data") || parts.includes("sizes")) {
  const dir = join(out, "dist");
  build(dir);
  servers.push(await serve(join(dir, "client"), 5193));
  for (const mode of ["load", "data", "sizes"]) if (parts.includes(mode)) run("node", [join(here, "measure.mjs"), mode, "http://127.0.0.1:5193"]);
}
if (parts.includes("churn")) {
  // Unminified, so the renders are counted by component name.
  const dir = join(out, "dist-plain");
  build(dir, "--minify", "false");
  servers.push(await serve(join(dir, "client"), 5194));
  run("node", [join(here, "measure.mjs"), "churn", "http://127.0.0.1:5194"]);
}
if (parts.includes("static")) run("node", [join(here, "static.mjs")]);
process.exit(0);
