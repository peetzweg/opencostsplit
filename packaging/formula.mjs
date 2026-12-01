#!/usr/bin/env node
// Fills in packaging/homebrew/opencostsplit.rb for one release and prints the formula on stdout:
//   node packaging/formula.mjs 1.0.0 SHA256SUMS > opencostsplit.rb
// SHA256SUMS is the release's checksum file (`sha256sum costsplit-*.tar.gz`). Every platform the template
// names must be in it, or this fails: a formula with a hole in it is never written.
import { readFileSync } from "node:fs";
import { join } from "node:path";

const [version, sumsFile] = process.argv.slice(2);
if (!version || !/^\d+\.\d+\.\d+(-[\w.]+)?$/.test(version) || !sumsFile) {
  console.error("usage: node packaging/formula.mjs <version, e.g. 1.0.0> <SHA256SUMS>");
  process.exit(2);
}
const sums = new Map();
for (const line of readFileSync(sumsFile, "utf8").split("\n")) {
  const m = line.trim().match(/^([0-9a-f]{64})\s+\*?costsplit-(.+)-([a-z]+-[a-z0-9]+)\.tar\.gz$/);
  if (m && m[2] === version) sums.set(m[3], m[1]);
}
const template = readFileSync(join(import.meta.dirname, "homebrew/opencostsplit.rb"), "utf8");
// The template's own header comment is about the template; the tap gets a short note instead.
const body = template.slice(template.indexOf("class Opencostsplit"));
const missing = [];
const formula = body
  .replaceAll("{{VERSION}}", version)
  .replace(/\{\{SHA256:([a-z0-9-]+)\}\}/g, (_, platform) => sums.get(platform) ?? (missing.push(platform), ""));
if (missing.length) {
  console.error(`no checksum for costsplit-${version}-{${missing.join(",")}}.tar.gz in ${sumsFile}`);
  process.exit(1);
}
process.stdout.write(`# Written by the release workflow of https://github.com/peetzweg/opencostsplit\n# (packaging/formula.mjs). Don't edit here.\n${formula}`);
