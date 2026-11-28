// Dead CSS classes and unused exports in apps/costsplit. Usage: node static.mjs [repo root]. Run by `pnpm perf static`.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
const repo = process.argv[2] ?? join(import.meta.dirname, "../../../..");
const root = repo + "/apps/costsplit";
const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? (f === "node_modules" || f === "dist" || f === "public" ? [] : walk(p)) : [p]; });
const files = walk(root).filter((f) => /\.(tsx?|html|mts)$/.test(f));
const src = Object.fromEntries(files.map((f) => [f, readFileSync(f, "utf8")]));
const guide = walk(repo + "/packages/install-guide/src").map((f) => readFileSync(f, "utf8")).join("\n");
const app = Object.entries(src).filter(([f]) => f.includes("/src/") || f.endsWith("index.html")).map(([, s]) => s).join("\n");
const cssFiles = walk(root + "/src").filter((f) => f.endsWith(".css"));
const css = cssFiles.map((f) => readFileSync(f, "utf8")).join("\n");
const noComments = css.replace(/\/\*[\s\S]*?\*\//g, "");
const classes = new Set([...noComments.matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)].map((m) => m[1]).filter((c) => !/^\d/.test(c)));
const selectorsOnly = noComments.replace(/\{[^{}]*\}/g, "{}");
const real = new Set([...selectorsOnly.matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)].map((m) => m[1]));
const dead = [...real].filter((c) => !new RegExp(`(?<![\\w-])${c.replace(/[-]/g, "\\-")}(?![\\w-])`).test(app + guide)).sort();
const attrs = new Set([...selectorsOnly.matchAll(/\[(data-[\w-]+)/g)].map((m) => m[1]));
const camel = (a) => a.replace(/^data-/, "").replace(/-(\w)/g, (_, c) => c.toUpperCase());
const deadAttrs = [...attrs].filter((a) => !app.includes(a) && !app.includes("dataset." + camel(a)) && !app.includes(`"${camel(a)}"`)).sort();
console.log(`${cssFiles.length} stylesheet(s): ${css.split("\n").length} lines, ${real.size} classes in selectors, ${attrs.size} data-attributes`);
console.log(`classes with no mention in src/ or install-guide (${dead.length}):`, dead.join(" "));
console.log(`data-attributes with no mention (${deadAttrs.length}):`, deadAttrs.join(" "));
// custom properties defined but never read
const defined = new Set([...noComments.matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]));
const all = noComments + app;
const unusedVars = [...defined].filter((v) => !new RegExp(`var\\(\\s*${v}(?![\\w-])`).test(all) && (app.match(new RegExp(v + "(?![\\w-])", "g")) ?? []).length === 0);
console.log(`custom properties set in CSS but read nowhere (${unusedVars.length}):`, unusedVars.join(" "));
// unused exports
const exp = [];
for (const [f, s] of Object.entries(src)) {
  if (!f.includes("/src/") || /\.test\./.test(f)) continue;
  for (const m of s.matchAll(/^export (?:async )?(?:const|function|class|interface|type|let) (\w+)/gm)) exp.push([f, m[1]]);
}
const out = { nowhere: [], testsOnly: [], ownFileOnly: [] };
for (const [f, name] of exp) {
  const re = new RegExp(`(?<![\\w.])${name}(?![\\w])`, "g");
  let elsewhere = 0, tests = 0;
  for (const [g, s] of Object.entries(src)) { if (g === f) continue; const n = (s.match(re) ?? []).length; if (/\.test\.|\/scripts\//.test(g)) tests += n; else elsewhere += n; }
  const own = (src[f].match(re) ?? []).length - 1;
  const short = f.replace(root + "/", "");
  if (!elsewhere && !tests && !own) out.nowhere.push(`${short}:${name}`);
  else if (!elsewhere && !tests) out.ownFileOnly.push(`${short}:${name}`);
  else if (!elsewhere) out.testsOnly.push(`${short}:${name}`);
}
console.log(`\nexports: ${exp.length}`);
console.log(`used nowhere at all (${out.nowhere.length}):`, out.nowhere.join(", "));
console.log(`exported but used only in their own file (${out.ownFileOnly.length}):`, out.ownFileOnly.join(", "));
console.log(`used only by tests/scripts (${out.testsOnly.length}):`, out.testsOnly.join(", "));
