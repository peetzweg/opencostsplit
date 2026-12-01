// Attributes a bundle's minified bytes to its sources through the sourcemap. Usage: node attrib.mjs <file.js>
// (with <file.js>.map beside it: pnpm exec vite build --sourcemap). Run by `pnpm perf bundle`.
import { readFileSync } from "node:fs";
import { gzipSync, brotliCompressSync } from "node:zlib";
const file = process.argv[2];
/** A sourcemap's mappings, line by line: [column, source, line, column] per segment (base64 VLQ). */
const decode = (mappings) => {
  const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  const state = [0, 0, 0, 0, 0];
  return mappings.split(";").map((line) => {
    state[0] = 0;
    return line ? line.split(",").map((seg) => {
      const out = [];
      for (let i = 0, shift = 0, value = 0; i < seg.length; i++) {
        const digit = B64.indexOf(seg[i]);
        value += (digit & 31) << shift;
        if (digit & 32) shift += 5;
        else { const n = value & 1 ? -(value >>> 1) : value >>> 1; state[out.length] += n; out.push(state[out.length]); value = 0; shift = 0; }
      }
      return out;
    }) : [];
  });
};
const code = readFileSync(file, "utf8");
const map = JSON.parse(readFileSync(file + ".map", "utf8"));
const lines = code.split("\n");
const decoded = decode(map.mappings);
const bytes = new Map();
let unmapped = 0;
decoded.forEach((segs, li) => {
  const line = lines[li] ?? "";
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    const end = i + 1 < segs.length ? segs[i + 1][0] : line.length;
    const n = end - s[0];
    if (s.length < 4) { unmapped += n; continue; }
    const src = map.sources[s[1]];
    bytes.set(src, (bytes.get(src) ?? 0) + n);
  }
  if (segs.length && segs[0][0] > 0) unmapped += segs[0][0];
});
const group = (src) => {
  const m = src.match(/node_modules\/\.pnpm\/([^/]+)\//);
  if (m) return "npm:" + m[1].replace(/@[\d.]+.*$/, "").replace("+", "/");
  const p = src.replace(/^(\.\.\/)+/, "");
  if (p.includes("packages/spaces") || p.includes("@peetzweg/spaces-kit")) return "kit";
  if (p.includes("packages/install-guide") || p.includes("@peetzweg/install-guide")) return "install-guide";
  return "app:" + p.replace(/.*apps\/costsplit\//, "").replace(/^src\//, "");
};
const g = new Map();
for (const [s, n] of bytes) g.set(group(s), (g.get(group(s)) ?? 0) + n);
const total = code.length;
console.log("total", total, "gzip", gzipSync(code).length, "brotli", brotliCompressSync(code).length, "unmapped", unmapped);
for (const [k, n] of [...g].sort((a, b) => b[1] - a[1]).slice(0, 60)) console.log(String(n).padStart(8), (100 * n / total).toFixed(1).padStart(5) + "%", k);
