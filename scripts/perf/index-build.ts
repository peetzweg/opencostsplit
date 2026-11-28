// How long the picture matcher's word index takes to build (module evaluation of pictures/objects.ts), transform excluded.
import { performance } from "node:perf_hooks";
await import("../../src/pictures/objects.ts");
const ts: number[] = [];
for (let i = 0; i < 7; i++) { const s = performance.now(); await import(`../../src/pictures/objects.ts?run=${i}`); ts.push(performance.now() - s); }
console.log("objects.ts evaluation, 7 fresh runs (ms):", ts.map((t) => t.toFixed(1)).join(" "));
