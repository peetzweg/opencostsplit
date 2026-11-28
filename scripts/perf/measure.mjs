// Load, interaction and memory measurements in headless Chrome at an iPhone SE viewport.
// Usage: node measure.mjs <load|data|churn|sizes> [baseUrl]. Needs serve.mjs running; seed.json and seed-sizes.json from seed.ts.
import { readFileSync } from "node:fs";
import { chromium } from "playwright-core";
import { tmpdir } from "node:os";
import { join } from "node:path";
const mode = process.argv[2];
const BASE = process.argv[3] ?? "http://127.0.0.1:5193";
const SE = { viewport: { width: 375, height: 667 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 26_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.5 Mobile/15E148 Safari/604.1" };
const NET = { "Slow 4G": { offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 }, "Fast 4G": { offline: false, latency: 40, downloadThroughput: (9 * 1024 * 1024) / 8, uploadThroughput: (1.5 * 1024 * 1024) / 8 } };
const INIT = () => {
  window.__m = { lcp: 0, long: [], events: [], shown: 0 };
  new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__m.lcp = e.startTime; }).observe({ type: "largest-contentful-paint", buffered: true });
  new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__m.long.push([e.startTime, e.duration]); }).observe({ type: "longtask", buffered: true });
  new PerformanceObserver((l) => { for (const e of l.getEntries()) if (e.interactionId) window.__m.events.push([e.name, e.duration, e.processingStart - e.startTime, e.processingEnd - e.processingStart]); }).observe({ type: "event", durationThreshold: 16, buffered: true });
  const seen = () => { if (!window.__m.shown && document.querySelector(".large-title, .empty h2")) window.__m.shown = performance.now(); };
  new MutationObserver(seen).observe(document, { childList: true, subtree: true });
};
const loadMetrics = (page) => page.evaluate(() => {
  const nav = performance.getEntriesByType("navigation")[0];
  const fcp = performance.getEntriesByName("first-contentful-paint")[0]?.startTime;
  const res = performance.getEntriesByType("resource");
  const fcpAt = fcp ?? 0;
  const tbt = window.__m.long.reduce((a, [, d]) => a + Math.max(0, d - 50), 0);
  return { ttfb: Math.round(nav.responseStart), dcl: Math.round(nav.domContentLoadedEventEnd), load: Math.round(nav.loadEventEnd), fcp: Math.round(fcpAt), lcp: Math.round(window.__m.lcp), appShown: Math.round(window.__m.shown), tbt: Math.round(tbt), longTasks: window.__m.long.map(([s, d]) => `${Math.round(d)}@${Math.round(s)}`).join(" "), requests: res.length + 1, transferKB: Math.round((res.reduce((a, r) => a + r.transferSize, 0) + nav.transferSize) / 1024), fromSW: nav.workerStart > 0 };
});
const browser = await chromium.launch({ channel: "chrome", headless: true });

async function throttled(context, page, { net, cpu }) {
  const cdp = await context.newCDPSession(page);
  if (net) { await cdp.send("Network.enable"); await cdp.send("Network.emulateNetworkConditions", NET[net]); }
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: cpu });
  return cdp;
}

if (mode === "load") {
  for (const profile of [{ net: undefined, cpu: 1 }, { net: "Fast 4G", cpu: 4 }, { net: "Slow 4G", cpu: 4 }, { net: "Slow 4G", cpu: 6 }]) {
    const runs = { first: [], repeat: [] };
    let precache;
    for (let i = 0; i < 3; i++) {
      const context = await browser.newContext(SE);
      await context.addInitScript(INIT);
      const page = await context.newPage();
      await throttled(context, page, profile);
      await page.goto(BASE + "/", { waitUntil: "load" });
      await page.waitForSelector(".large-title, .empty h2");
      await page.waitForTimeout(1500);
      runs.first.push(await loadMetrics(page));
      // The service worker's precache: until every entry is in.
      const t0 = Date.now();
      precache = await page.evaluate(async () => {
        const reg = await navigator.serviceWorker.ready;
        for (let i = 0; i < 600; i++) { if (reg.active?.state === "activated" && navigator.serviceWorker.controller) break; await new Promise((r) => setTimeout(r, 100)); }
        let n = 0, bytes = 0;
        for (const name of await caches.keys()) { const c = await caches.open(name); const keys = await c.keys(); n += keys.length; for (const k of keys) bytes += (await (await c.match(k)).blob()).size; }
        return { entries: n, MB: +(bytes / 1048576).toFixed(2) };
      });
      precache.msAfterFirstPaintWait = Date.now() - t0;
      await page.reload({ waitUntil: "load" });
      await page.waitForSelector(".large-title, .empty h2");
      await page.waitForTimeout(1500);
      runs.repeat.push(await loadMetrics(page));
      await context.close();
    }
    const med = (rows, k) => rows.map((r) => r[k]).sort((a, b) => a - b)[1];
    for (const kind of ["first", "repeat"]) console.log(`${profile.net ?? "no throttle"} cpu×${profile.cpu} ${kind}:`, Object.fromEntries(["ttfb", "fcp", "lcp", "appShown", "dcl", "load", "tbt", "requests", "transferKB"].map((k) => [k, med(runs[kind], k)])), "fromSW", runs[kind][0].fromSW, "| long tasks (run 1):", runs[kind][0].longTasks);
    console.log("  precache:", precache);
  }
}

async function seeded(context, groups = JSON.parse(readFileSync(join(tmpdir(), "costsplit-perf", "seed.json"), "utf8"))) {
  const page = await context.newPage();
  await page.goto(BASE + "/", { waitUntil: "load" });
  await page.waitForSelector(".empty h2");
  await page.evaluate(async (groups) => {
    const db = await new Promise((res, rej) => { const r = indexedDB.open("spaces-kit"); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    const tx = db.transaction(["spaces", "ops", "meta"], "readwrite");
    for (const g of groups) { tx.objectStore("spaces").put(g.space); for (const op of g.ops) tx.objectStore("ops").put(op); }
    tx.objectStore("meta").put(9_000_000, "n");
    await new Promise((res, rej) => { tx.oncomplete = res; tx.onerror = () => rej(tx.error); });
    db.close();
    localStorage.setItem("split.language", "en");
  }, groups);
  return { page, groups };
}
const frame = (page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0))));
const heap = async (cdp) => { await cdp.send("HeapProfiler.collectGarbage"); const { usedSize } = await cdp.send("Runtime.getHeapUsage"); return +(usedSize / 1048576).toFixed(1); };
const longSince = (page, t) => page.evaluate((t) => { const l = window.__m.long.filter(([s]) => s >= t); return { n: l.length, total: Math.round(l.reduce((a, [, d]) => a + d, 0)), max: Math.round(Math.max(0, ...l.map(([, d]) => d))) }; }, t);
const now = (page) => page.evaluate(() => performance.now());

if (mode === "data") {
  for (const cpu of [1, 4]) {
    const context = await browser.newContext({ ...SE, serviceWorkers: "block" });
    await context.addInitScript(INIT);
    const { page, groups } = await seeded(context);
    const cdp = await throttled(context, page, { cpu });
    const out = { cpu };
    // Home with four groups: until every row says where you stand.
    let t = Date.now();
    await page.reload({ waitUntil: "load" });
    await page.waitForFunction(() => { const rows = [...document.querySelectorAll(".group-line")]; return rows.length === 4 && rows.every((r) => r.textContent.trim().length > 1); });
    out.homeReadyMs = Date.now() - t;
    out.homeLong = await longSince(page, 0);
    out.heapHomeMB = await heap(cdp);
    for (const g of groups) {
      const id = g.space.id;
      const t0 = await now(page);
      t = Date.now();
      await page.click(`li[data-group="${id}"] a`);
      await page.waitForSelector("ul.list.expenses li");
      await frame(page); await frame(page);
      const ms = Date.now() - t;
      await page.waitForTimeout(1200);
      const info = await page.evaluate(() => ({ rows: document.querySelectorAll("ul.list.expenses li").length, dom: document.querySelectorAll("*").length, imgs: document.querySelectorAll("img.thing").length }));
      out[g.space.title] = { openMs: ms, long: await longSince(page, t0), ...info, heapMB: await heap(cdp) };
      // Tabs
      for (const tab of ["Balances", "Activity", "Expenses"]) {
        const t1 = await now(page); const s = Date.now();
        await page.click(`.segments [role=tab]:has-text("${tab}")`);
        await frame(page); await frame(page);
        out[g.space.title]["tab" + tab] = { ms: Date.now() - s, long: (await longSince(page, t1)).total };
        await page.waitForTimeout(500);
      }
      // Add an expense: the tray, four digits, a description, save.
      const tAdd = await now(page); let s = Date.now();
      await page.click(".dock button.primary");
      await page.waitForSelector(".keypad .key");
      await frame(page);
      const trayMs = Date.now() - s;
      await page.waitForTimeout(700);
      await page.evaluate(() => (window.__m.events = []));
      for (const k of ["4", "2", "5", "0"]) { await page.tap(`.keypad [data-key="${k}"]`); await page.waitForTimeout(250); }
      const pad = await page.evaluate(() => window.__m.events.splice(0));
      await page.tap("input.what");
      await page.waitForTimeout(400);
      for (const ch of "Pizza abend") { await page.keyboard.type(ch); await page.waitForTimeout(120); }
      const typed = await page.evaluate(() => window.__m.events.splice(0));
      const worst = (ev) => Math.max(0, ...ev.map(([, d]) => d));
      const tSave = await now(page); s = Date.now();
      const before = info.rows;
      await page.click(".tray button.primary.big, #overlays button.primary.big");
      await page.waitForFunction((n) => document.querySelectorAll("ul.list.expenses li").length > n, before, { timeout: 60000 });
      await frame(page);
      const saveMs = Date.now() - s;
      await page.waitForTimeout(1500);
      out[g.space.title].add = { trayOpenMs: trayMs, keypadWorstEventMs: worst(pad), keypadEvents: pad.length, typingWorstEventMs: worst(typed), typingEvents: typed.length, saveToRowMs: saveMs, longDuringSave: await longSince(page, tSave), longWholeFlow: await longSince(page, tAdd) };
      // Back to the list of groups.
      s = Date.now();
      await page.click(".nav-back");
      await page.waitForSelector(`li[data-group="${id}"]`);
      await frame(page);
      out[g.space.title].backMs = Date.now() - s;
      await page.waitForTimeout(1200);
    }
    out.heapAfterAllMB = await heap(cdp);
    console.log(JSON.stringify(out, null, 1));
    await context.close();
  }
}

const sizedGroups = () => JSON.parse(readFileSync(join(tmpdir(), "costsplit-perf", "seed-sizes.json"), "utf8"));

/** Counts every component function that ran, per commit, from React's DevTools hook (an unminified build keeps their names). */
const COUNT_RENDERS = () => {
  const counts = (window.__renders = { commits: 0, by: {} });
  const name = (f) => (typeof f.type === "function" ? f.type.displayName || f.type.name : f.type?.render?.name || f.type?.type?.name) || undefined;
  const walk = (f) => {
    for (; f; f = f.sibling) {
      const alt = f.alternate;
      const fn = f.tag === 0 || f.tag === 1 || f.tag === 11 || f.tag === 14 || f.tag === 15;
      if (fn && (alt === null || f.flags & 1)) { const n = name(f) ?? "?"; counts.by[n] = (counts.by[n] ?? 0) + 1; }
      if (alt === null || f.child !== alt.child) walk(f.child);
    }
  };
  window.__REACT_DEVTOOLS_GLOBAL_HOOK__ = { supportsFiber: true, renderers: new Map(), inject: () => 1, checkDCE() {}, onCommitFiberUnmount() {}, onPostCommitFiberRoot() {}, onCommitFiberRoot(_id, root) { counts.commits++; try { walk(root.current.child); } catch (e) { counts.error = String(e); } } };
};
/** What rendered since the last call: commits, component renders, rows (each row draws one RowThing), and the busiest components. */
const takeRenders = (page) => page.evaluate(() => { const r = window.__renders; const total = Object.values(r.by).reduce((a, b) => a + b, 0); const out = { commits: r.commits, renders: total, rows: r.by.RowThing ?? 0, top: Object.entries(r.by).sort((a, b) => b[1] - a[1]).slice(0, 14).map(([k, v]) => `${k}×${v}`).join(" "), error: r.error }; window.__renders.commits = 0; window.__renders.by = {}; return out; });

if (mode === "churn") {
  const context = await browser.newContext({ ...SE, serviceWorkers: "block" });
  await context.addInitScript(INIT);
  await context.addInitScript(COUNT_RENDERS);
  const { page, groups } = await seeded(context);
  await page.reload({ waitUntil: "load" });
  await page.waitForFunction(() => document.querySelectorAll(".group-line").length === 4);
  await page.waitForTimeout(1500);
  const take = async (label) => { const r = await takeRenders(page); return `${label}: ${r.commits} commits, ${r.renders} component renders | ${r.top}${r.error ? " ERROR " + r.error : ""}`; };
  console.log(await take("start: load + home with 4 groups"));
  await page.waitForTimeout(5000);
  console.log(await take("home, idle 5 s"));
  const big = groups[1].space.id, small = groups[0].space.id;
  await page.click(`li[data-group="${big}"] a`); await page.waitForSelector("ul.list.expenses li"); await page.waitForTimeout(1500);
  console.log(await take("open Shared 1000"));
  await page.waitForTimeout(5000);
  console.log(await take("group, idle 5 s"));
  await page.click(`.segments [role=tab]:has-text("Balances")`); await page.waitForTimeout(800);
  console.log(await take("tab → Balances"));
  await page.click(`.segments [role=tab]:has-text("Expenses")`); await page.waitForTimeout(800);
  console.log(await take("tab → Expenses"));
  await page.click(".dock button.primary"); await page.waitForSelector(".keypad .key"); await page.waitForTimeout(900);
  console.log(await take("open the add tray"));
  for (const k of ["4", "2", "5", "0"]) { await page.tap(`.keypad [data-key="${k}"]`); await page.waitForTimeout(300); console.log(await take(`  keypad "${k}"`)); }
  await page.tap("input.what"); await page.waitForTimeout(500);
  console.log(await take("focus the description"));
  for (const ch of "Pizza") { await page.keyboard.type(ch); await page.waitForTimeout(300); console.log(await take(`  letter "${ch}"`)); }
  await page.click("#overlays button.primary.big"); await page.waitForTimeout(2500);
  console.log(await take("save (tray closes, row lands)"));
  await page.click(".nav-back"); await page.waitForSelector(`li[data-group="${small}"]`); await page.waitForTimeout(1500);
  console.log(await take("back to the list"));
  await page.click(`li[data-group="${small}"] a`); await page.waitForSelector("ul.list.expenses li"); await page.waitForTimeout(1500);
  console.log(await take("open Small trip"));
  await context.close();

  // The same at each size, one group per page: renders and rows per action, as a table.
  const table = {};
  for (const g of sizedGroups()) {
    const context = await browser.newContext({ ...SE, serviceWorkers: "block" });
    await context.addInitScript(INIT);
    await context.addInitScript(COUNT_RENDERS);
    const { page } = await seeded(context, [g]);
    await page.reload({ waitUntil: "load" });
    await page.waitForSelector(".group-line");
    await page.waitForTimeout(1500);
    await takeRenders(page);
    const row = (table[g.ops.length] = {});
    const note = async (label) => { const r = await takeRenders(page); row[label] = `${r.renders} / ${r.rows}`; };
    await page.click(`li[data-group="${g.space.id}"] a`); await page.waitForSelector("ul.list.expenses li"); await page.waitForTimeout(1500);
    await note("open");
    await page.waitForTimeout(3000);
    await note("idle 3 s");
    await page.click(`.segments [role=tab]:has-text("Activity")`); await page.waitForTimeout(800);
    await note("→ Activity");
    await page.click(`.segments [role=tab]:has-text("Expenses")`); await page.waitForTimeout(800);
    await note("→ Expenses");
    await page.click(".dock button.primary"); await page.waitForSelector(".keypad .key"); await page.waitForTimeout(900);
    await note("Add tray");
    await page.tap(`.keypad [data-key="4"]`); await page.waitForTimeout(300);
    await note("key");
    await page.tap("input.what"); await page.waitForTimeout(400); await takeRenders(page);
    await page.keyboard.type("P"); await page.waitForTimeout(300);
    await note("letter");
    await page.click("#overlays button.primary.big"); await page.waitForTimeout(2500);
    await note("save");
    await context.close();
  }
  console.log("\nComponent renders / rows rendered, per action, by entries in the group:");
  console.table(table);
}

if (mode === "sizes") {
  // Each size in a page of its own at ×4: every tap's time to the next frame, a fling down the list, heap and DOM.
  const table = {};
  for (const g of sizedGroups()) {
    const context = await browser.newContext({ ...SE, serviceWorkers: "block" });
    await context.addInitScript(INIT);
    const { page } = await seeded(context, [g]);
    const cdp = await throttled(context, page, { cpu: 4 });
    await page.reload({ waitUntil: "load" });
    await page.waitForSelector(".group-line");
    await page.waitForTimeout(2500);
    const row = (table[g.ops.length] = {});
    const timed = async (label, act, ready) => { const s = Date.now(); await act(); await ready(); await frame(page); row[label] = Date.now() - s; };
    const t0 = await now(page);
    await timed("open", () => page.click(`li[data-group="${g.space.id}"] a`), () => page.waitForSelector("ul.list.expenses li"));
    await page.waitForTimeout(1500);
    row["long tasks after open"] = (await longSince(page, t0)).max;
    Object.assign(row, await page.evaluate(() => ({ rows: document.querySelectorAll("ul.list.expenses > li").length, dom: document.querySelectorAll("*").length })));
    row.heapMB = await heap(cdp);
    for (const tab of ["Activity", "Balances", "Expenses"]) {
      await timed(`→ ${tab}`, () => page.click(`.segments [role=tab]:has-text("${tab}")`), async () => {});
      await page.waitForTimeout(600);
    }
    // A fling down the list: frames over 50 ms, the worst, and whether rows are on screen when it stops.
    await page.evaluate(() => { window.__frames = []; let last = performance.now(); const tick = (t) => { window.__frames.push(t - last); last = t; if (window.__frames.length < 2000) requestAnimationFrame(tick); }; requestAnimationFrame(tick); });
    await cdp.send("Input.synthesizeScrollGesture", { x: 180, y: 520, yDistance: -6000, speed: 6000, gestureSourceType: "touch", repeatCount: 1 });
    await page.waitForTimeout(400);
    const fling = await page.evaluate(() => { const f = window.__frames.splice(0); window.__frames.length = 0; const el = document.elementFromPoint(187, 400); return { slow: f.filter((d) => d > 50).length, worst: Math.round(Math.max(...f)), blank: !el?.closest("li"), scrolled: Math.round(document.querySelector(".scroll").scrollTop) }; });
    Object.assign(row, { "fling: frames > 50 ms": fling.slow, "fling: worst frame": fling.worst, "fling: blank after": fling.blank, "fling: scrolled to": fling.scrolled });
    // A row tapped far down: its tray.
    await timed("tap a row", () => page.locator("ul.list.expenses .row-link").nth(3).click(), () => page.waitForSelector("#overlays .tray"));
    await page.waitForTimeout(700);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(800);
    await page.evaluate(() => (document.querySelector(".scroll").scrollTop = 0));
    await page.waitForTimeout(300);
    await timed("Add tray", () => page.click(".dock button.primary"), () => page.waitForSelector(".keypad .key"));
    await page.waitForTimeout(700);
    await page.evaluate(() => (window.__m.events = []));
    for (const k of ["4", "2", "5"]) { await page.tap(`.keypad [data-key="${k}"]`); await page.waitForTimeout(250); }
    row["worst key"] = Math.max(0, ...(await page.evaluate(() => window.__m.events.splice(0))).map(([, d]) => d));
    await page.tap("input.what");
    await page.waitForTimeout(400);
    await page.evaluate(() => (window.__m.events = []));
    for (const ch of "Pizza") { await page.keyboard.type(ch); await page.waitForTimeout(120); }
    row["worst letter"] = Math.max(0, ...(await page.evaluate(() => window.__m.events.splice(0))).map(([, d]) => d));
    const before = await page.evaluate(() => document.querySelector("ul.list.expenses .row-title")?.textContent);
    await timed("save to row", () => page.click("#overlays button.primary.big"), () => page.waitForFunction((b) => document.querySelector("ul.list.expenses .row-title")?.textContent !== b, before, { timeout: 60000 }));
    await page.waitForTimeout(1500);
    await timed("back to list", () => page.click(".nav-back"), () => page.waitForSelector(`li[data-group="${g.space.id}"]`));
    await context.close();
  }
  console.log("\nAt ×4, by entries in the group (ms, to the next frame):");
  console.table(table);
}
await browser.close();
