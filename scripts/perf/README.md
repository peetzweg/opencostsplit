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
| `sizes` | One group each of 200, 1,000, 3,000 and 5,000 entries, each in a page of its own at ×4: opening it, the tabs, a fling down the list (slow frames, the worst, rows on screen when it stops), tapping a row, the Add tray, worst key and letter, save, back; rows in the page, DOM nodes and heap | `measure.mjs sizes` |
| `churn` | Component renders per action in the 1,000-op group, counted from React's commit hook in an unminified build; then renders and rows rendered per action at each of the four sizes | `measure.mjs churn` |
| `static` | CSS classes and data attributes nothing mentions; exports used nowhere, only in their own file, or only by tests | `static.mjs` |

- `load`, `data`, `sizes` and `churn` build into `$TMPDIR/costsplit-perf/` and serve it with `serve.mjs` on 127.0.0.1:5193 and :5194 (brotli and the app's cache headers, standing in for Cloudflare; `/api/*` answers 404, so shared groups sit at "offline"). If either port is taken, it stops rather than measure whatever answers there. The groups come from `seed.ts` (`seed.json`: the review's four; `seed-sizes.json`: the four sizes), written straight into the kit's IndexedDB shape.
- Headless Chrome at 375 × 667, 2× (an iPhone SE). ×4 is Chrome's CPU throttle: pessimistic for an iPhone SE, fair for a cheap Android. Nothing here runs on a phone.
- On a busy machine (an Xcode build, say) the Chrome numbers wander. Run twice and take the quieter run.
- The times are wall clock from the tap to the next frame with the change on screen, the harness's own click and frame waits included: a tab that draws almost nothing reads 45 to 50 ms at ×4. The browser's Event Timing isn't used for these: React draws a change of screen after the first paint that follows the tap, so it reads 30 ms for a tab change that took 600.
- Stage 3's before and after are in `docs/review-2026-11-28.md` ("Stage 3, measured").
