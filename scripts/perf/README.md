# Speed measurements

The scripts behind the numbers in `docs/review-2026-11-28.md`, so they can be taken again after a change and compared. Nothing here is a check: `pnpm budget` (`scripts/budget.ts`) is the one that fails a build, and CI runs it.

```sh
pnpm -F costsplit perf                 # everything, about 10 minutes
pnpm -F costsplit perf bench bundle    # just the parts named
```

| Part | What it prints | Script |
| --- | --- | --- |
| `bench` | Fold, one more op, balances, settling, pictures for every expense and the list's sort, at 100 to 10,000 ops; the matcher per keystroke; building its index | `bench.ts`, `index-build.ts` |
| `bundle` | Where the entry script's bytes come from, by package and by file (a build with sourcemaps) | `attrib.mjs` |
| `load` | First and repeat visits, empty app, no throttle and Fast/Slow 4G at ×4 and ×6 CPU: paint, long tasks, bytes, the precache | `measure.mjs load` |
| `data` | Four seeded groups (20, 1,000 shared, 1,000 never shared, 3,000 ops): opening, tabs, the Add tray, worst key and letter, save, heap | `measure.mjs data` |
| `churn` | Component renders per action in the 1,000-op group, counted from React's commit hook in an unminified build | `measure.mjs churn` |
| `static` | CSS classes and data attributes nothing mentions; exports used nowhere, only in their own file, or only by tests | `static.mjs` |

- `load`, `data` and `churn` build into `$TMPDIR/costsplit-perf/` and serve it with `serve.mjs` on 127.0.0.1:5193 and :5194 (brotli and the app's cache headers, standing in for Cloudflare; `/api/*` answers 404, so shared groups sit at "offline"). The groups come from `seed.ts`, written straight into the kit's IndexedDB shape.
- Headless Chrome at 375 × 667, 2× (an iPhone SE). ×4 is Chrome's CPU throttle: pessimistic for an iPhone SE, fair for a cheap Android. Nothing here runs on a phone.
- On a busy machine (an Xcode build, say) the Chrome numbers wander. Run twice and take the quieter run.
