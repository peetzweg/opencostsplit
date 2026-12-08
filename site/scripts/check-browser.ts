/**
 * The built landing page in a real browser (`pnpm site:build && pnpm site:check` runs this after check.ts): what
 * only shows on a screen. The lessons of opendisplay.app's redesign, so they hold here too:
 *
 * - First paint: the page's script is held back, so the first frame is the page as the HTML and stylesheet draw
 *   it. Everything on screen then must still be there after the script has run (nothing shows and then hides),
 *   look the same (nothing restyles), and stay put (no layout shift). At the top, after a reload mid-page and on
 *   a #link; phone and desktop; with and without less motion; and with a slow CPU.
 * - No layout shift loading or scrolling through, nothing wider than the screen, no script errors, in light and
 *   dark.
 * - Text readable: every line at least 4.5:1 against what's behind it (3:1 for large text), light and dark.
 * - Ko-fi: the pill, its toast (shows past the pill, away over Support, swipe or Esc to hide for the page view,
 *   nothing stored), the quick trip down to Support, and Ko-fi's cup waking as a mouse comes near.
 *
 * Uses Chrome: $CHROME_PATH, the usual place on a Mac, or Playwright's "chrome" channel (GitHub's runners have it).
 * The outside world (analytics) is cut off, so a run measures only the page. Exits 1 if anything failed.
 */
import { existsSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { dirname, extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright-core";

/** The built page; SITE_DIST points it at another build (to compare one with another). */
const DIST = process.env.SITE_DIST ?? join(dirname(fileURLToPath(import.meta.url)), "..", "dist");
let failed = 0;
const check = (what: string, ok: boolean, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${what}${detail && !ok ? ` (${detail})` : ""}`);
  if (!ok) failed++;
};

const TYPES: Record<string, string> = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".png": "image/png",
  ".webp": "image/webp",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".txt": "text/plain",
  ".xml": "application/xml",
};
const server = createServer((req, res) => {
  let path = decodeURIComponent(new URL(req.url ?? "/", "http://x").pathname);
  if (path.endsWith("/")) path += "index.html";
  const file = join(DIST, path);
  if (!file.startsWith(DIST) || !existsSync(file) || statSync(file).isDirectory()) return res.writeHead(404).end();
  res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" }).end(readFileSync(file));
});
await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;

const MAC_CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const chrome = process.env.CHROME_PATH ?? (existsSync(MAC_CHROME) ? MAC_CHROME : undefined);
const browser: Browser = await chromium.launch(
  chrome ? { executablePath: chrome, headless: true } : { channel: "chrome", headless: true },
);
console.log(`– browser: ${chrome ?? 'channel "chrome"'} (${browser.version()})`);

const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const ANDROID =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";

type Run = {
  width: number;
  scheme?: "light" | "dark";
  reducedMotion?: "reduce" | "no-preference";
  android?: boolean;
  height?: number;
};

async function open({ width, scheme = "light", reducedMotion = "no-preference", android = false, height }: Run) {
  const phone = width < 600;
  const ctx = await browser.newContext({
    viewport: { width, height: height ?? (phone ? 844 : 900) },
    colorScheme: scheme,
    reducedMotion,
    isMobile: phone,
    hasTouch: phone,
    ...(phone ? { userAgent: android ? ANDROID : IPHONE } : {}),
  });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (route) => route.abort());
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  // The page's own errors; a request to the outside cut off above isn't one.
  page.on("console", (m) => {
    if (m.type() === "error" && (m.location().url ?? "").startsWith(url)) errors.push(m.text());
  });
  // tsx names the functions it compiles with a helper (__name) that the page doesn't have.
  await page.addInitScript({ content: "globalThis.__name = (f) => f;" });
  await page.addInitScript(() => {
    const w = window as unknown as { __cls: number; __pm: number };
    w.__cls = 0;
    w.__pm = 0;
    new PerformanceObserver((list) => {
      for (const e of list.getEntries() as (PerformanceEntry & { value: number; hadRecentInput: boolean })[])
        if (!e.hadRecentInput) w.__cls += e.value;
    }).observe({ type: "layout-shift", buffered: true });
    // Pointer listeners on the window, counted: Ko-fi's cup listens only while it can matter.
    const add = window.addEventListener.bind(window);
    const remove = window.removeEventListener.bind(window);
    window.addEventListener = ((type: string, ...rest: unknown[]) => {
      if (type === "pointermove") w.__pm++;
      return (add as (...a: unknown[]) => void)(type, ...rest);
    }) as typeof window.addEventListener;
    window.removeEventListener = ((type: string, ...rest: unknown[]) => {
      if (type === "pointermove") w.__pm--;
      return (remove as (...a: unknown[]) => void)(type, ...rest);
    }) as typeof window.removeEventListener;
  });
  return { ctx, page, errors };
}

const settle = (page: Page, ms: number) => page.waitForTimeout(ms);
const scrollToEl = (page: Page, selector: string, offset = 0) =>
  page.evaluate(
    ([sel, off]) => {
      const el = document.querySelector(sel as string)!;
      scrollTo({ top: el.getBoundingClientRect().top + scrollY - (off as number), behavior: "instant" });
    },
    [selector, offset],
  );
/** Through the whole page, as a visitor would, so everything has risen into view. */
const scrollThrough = (page: Page) =>
  page.evaluate(async () => {
    for (let y = 0; y < document.documentElement.scrollHeight; y += innerHeight * 0.6) {
      scrollTo({ top: y, behavior: "instant" });
      await new Promise((r) => setTimeout(r, 90));
    }
  });

// ---------- Loading and scrolling through: no shift, nothing sideways, no errors ----------
for (const width of [390, 1440]) {
  for (const scheme of ["light", "dark"] as const) {
    const tag = `${width}px ${scheme}`;
    const { ctx, page, errors } = await open({ width, scheme });
    await page.goto(url, { waitUntil: "load" });
    await settle(page, 1500);
    const loadCls = await page.evaluate(() => (window as unknown as { __cls: number }).__cls);
    await scrollThrough(page);
    await settle(page, 1200);
    const r = await page.evaluate(() => ({
      cls: (window as unknown as { __cls: number }).__cls,
      wide: document.documentElement.scrollWidth - innerWidth,
      bg:
        getComputedStyle(document.body).backgroundColor === "rgba(0, 0, 0, 0)"
          ? getComputedStyle(document.documentElement).backgroundColor
          : getComputedStyle(document.body).backgroundColor,
    }));
    check(`${tag}: no layout shift while loading (CLS ${loadCls.toFixed(4)})`, loadCls < 0.005);
    check(
      `${tag}: no layout shift scrolling through, the install guide included (CLS ${r.cls.toFixed(4)})`,
      r.cls < 0.005,
    );
    check(`${tag}: nothing sticks out sideways`, r.wide <= 0, `${r.wide}px`);
    check(
      `${tag}: the page is ${scheme === "dark" ? "black" : "white"}`,
      r.bg === (scheme === "dark" ? "rgb(0, 0, 0)" : "rgb(255, 255, 255)"),
      r.bg,
    );
    check(`${tag}: no script errors`, errors.length === 0, errors.join(" | "));

    // ---------- Readable text: every line at least 4.5:1 (3:1 when large) against what's behind it ----------
    const low = await page.evaluate(() => {
      type RGBA = [number, number, number, number];
      const parse = (c: string): RGBA | null => {
        const m = c.match(/rgba?\(([^)]+)\)/);
        if (!m) return null;
        const [r, g, b, a = "1"] = m[1]!.split(/[,\s/]+/).filter(Boolean);
        return [Number(r), Number(g), Number(b), Number(a)];
      };
      const over = (top: RGBA, bottom: RGBA): RGBA => {
        const a = top[3];
        return [
          top[0] * a + bottom[0] * (1 - a),
          top[1] * a + bottom[1] * (1 - a),
          top[2] * a + bottom[2] * (1 - a),
          1,
        ];
      };
      const lum = ([r, g, b]: RGBA) => {
        const f = (v: number) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
        return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
      };
      const ratio = (a: RGBA, b: RGBA) => {
        const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p) as [number, number];
        return (x + 0.05) / (y + 0.05);
      };
      const backdrop = (el: Element): RGBA | null => {
        const chain: Element[] = [];
        for (let e: Element | null = el; e; e = e.parentElement) chain.push(e);
        let bg: RGBA = parse(getComputedStyle(document.documentElement).backgroundColor) ?? [255, 255, 255, 1];
        if (bg[3] < 1) bg = over(bg, [255, 255, 255, 1]);
        for (const e of chain.reverse()) {
          const s = getComputedStyle(e);
          if (s.backgroundImage !== "none") return null; // a picture or gradient: not judged here
          const c = parse(s.backgroundColor);
          if (c && c[3] > 0) bg = over(c, bg);
        }
        return bg;
      };
      const out: string[] = [];
      for (const el of document.querySelectorAll("body *")) {
        if (el.closest(".support-toast, svg, [hidden]")) continue;
        const text = [...el.childNodes]
          .filter((n) => n.nodeType === 3 && n.textContent!.trim())
          .map((n) => n.textContent!.trim())
          .join(" ");
        // Words and figures; a lone glyph (the terminal's quiet "$") isn't read, as in Lighthouse's own check.
        if (!/[\p{L}\p{N}]/u.test(text)) continue;
        const r = el.getBoundingClientRect();
        const s = getComputedStyle(el);
        if (r.width < 1 || r.height < 1 || s.visibility !== "visible") continue;
        const fg = parse(s.color);
        const bg = backdrop(el);
        if (!fg || !bg) continue;
        const size = parseFloat(s.fontSize);
        const large = size >= 24 || (size >= 18.66 && Number(s.fontWeight) >= 700);
        const k = ratio(over(fg, bg), bg);
        if (k < (large ? 3 : 4.5))
          out.push(
            `${el.tagName.toLowerCase()}.${(el.className || "").toString().split(" ")[0]} "${text.slice(0, 24)}" ${k.toFixed(2)}:1`,
          );
      }
      return out;
    });
    check(
      `${tag}: every line of text is readable (4.5:1, or 3:1 when large)`,
      low.length === 0,
      `${low.length}: ${low.slice(0, 6).join(" | ")}`,
    );
    await ctx.close();
  }
}

// ---------- First paint: nothing shows and then hides ----------
// The page's own script (assets/main-*.js) is held back 2 s, so the first frame is the page before it. What's on
// screen then must still be painted after, look the same (colour, type) and stay where it is.
{
  const HOLD = 2000;
  const snapshot = (first: boolean) => {
    type Shown = { el: Element; look: string; name: string };
    const w = window as unknown as { __fp: { shown: Shown[]; y: number; bar: string; font: boolean } };
    const painted = (el: Element) => {
      if (!el.isConnected) return "removed";
      const r = el.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) return "no size";
      const c = getComputedStyle(el);
      if (c.visibility !== "visible") return `visibility ${c.visibility}`;
      let o = 1;
      for (let e: Element | null = el; e && e !== document.documentElement; e = e.parentElement) {
        const s = getComputedStyle(e);
        if (s.display === "none") return "display none";
        o *= Number(s.opacity);
      }
      return o > 0.05 ? "" : `opacity ${o.toFixed(2)}`;
    };
    const look = (el: Element) => {
      const c = getComputedStyle(el);
      return [c.color, c.backgroundColor, c.fontFamily, c.fontSize, c.fontWeight, c.letterSpacing].join(" | ");
    };
    const name = (el: Element) =>
      `${el.tagName.toLowerCase()}.${(el.getAttribute("class") ?? "").split(" ")[0]} "${(el.textContent ?? "").trim().slice(0, 28)}"`;
    // Things that change on purpose once they're in view: step 3 settles up (it plays), the toast, and the Home
    // Screen guide, which draws itself into the box its placeholder holds (the same size, so no shift, and the same
    // grey: the placeholder's background moves into the guide's own drawing).
    const moving = "[data-settle], .support-toast, install-guide";
    const root = document.documentElement;
    const bar = ["data-cta-here", "data-scrolled"].filter((a) => root.hasAttribute(a)).join(" ");
    const font = document.fonts.check('800 40px "Bricolage Grotesque"');
    if (first) {
      const shown: Shown[] = [];
      for (const el of document.querySelectorAll("body *")) {
        if (el.closest(moving) || ["SCRIPT", "STYLE", "BR"].includes(el.tagName)) continue;
        if (painted(el)) continue;
        const r = el.getBoundingClientRect();
        if (r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth)
          shown.push({ el, look: look(el), name: name(el) });
      }
      w.__fp = { shown, y: scrollY, bar, font };
      return {
        count: shown.length,
        hidden: [] as string[],
        restyled: [] as string[],
        y: scrollY,
        firstY: scrollY,
        bar,
        firstBar: bar,
        font,
        firstFont: font,
      };
    }
    const fp = w.__fp;
    const hidden: string[] = [];
    const restyled: string[] = [];
    for (const s of fp.shown) {
      const why = painted(s.el);
      if (why) hidden.push(`${s.name}: ${why}`);
      else if (look(s.el) !== s.look) restyled.push(`${s.name}: ${s.look} → ${look(s.el)}`);
    }
    return {
      count: fp.shown.length,
      hidden,
      restyled,
      y: scrollY,
      firstY: fp.y,
      bar,
      firstBar: fp.bar,
      font,
      firstFont: fp.font,
    };
  };

  type FirstPaint = {
    width: number;
    where: "top" | "mid" | "hash";
    reducedMotion?: "reduce" | "no-preference";
    throttle?: number;
    android?: boolean;
  };
  const firstPaint = async ({
    width,
    where,
    reducedMotion = "no-preference",
    throttle = 0,
    android = false,
  }: FirstPaint) => {
    const { ctx, page, errors } = await open({ width, reducedMotion, android });
    let hold = false;
    await ctx.route(/\/assets\/main-[\w-]+\.js$/, async (route) => {
      if (hold) await new Promise((r) => setTimeout(r, HOLD));
      await route.continue();
    });
    if (throttle) {
      const cdp = await ctx.newCDPSession(page);
      await cdp.send("Emulation.setCPUThrottlingRate", { rate: throttle });
    }
    if (where === "mid") {
      // Scrolled to the open protocol, then reloaded: the browser restores the spot.
      await page.goto(url, { waitUntil: "load" });
      await settle(page, 300);
      await scrollToEl(page, "#open", 120);
      await settle(page, 400);
      hold = true;
      await page.reload({ waitUntil: "commit" });
    } else {
      hold = true;
      await page.goto(url + (where === "hash" ? "#install" : ""), { waitUntil: "commit" });
    }
    await page.waitForFunction(() => document.readyState !== "loading" && document.querySelector("footer"));
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    const ran = await page.evaluate(() => document.documentElement.hasAttribute("data-main"));
    const first = await page.evaluate(snapshot, true);
    await page.waitForLoadState("load");
    await settle(page, throttle ? 3500 : 1800);
    const after = await page.evaluate(snapshot, false);
    const cls = await page.evaluate(() => (window as unknown as { __cls: number }).__cls);
    const guide = await page.evaluate(() => ({
      on: document.documentElement.getAttribute("data-guide") ?? "ios",
      line: [...document.querySelectorAll<HTMLElement>(".steps-line")]
        .filter((p) => p.offsetHeight > 0)
        .map((p) => p.dataset.for)
        .join(" "),
      selected: document.querySelector('[role=tab][aria-selected="true"]')?.getAttribute("data-platform"),
    }));
    await ctx.close();
    return { first, after, cls, errors, ran, guide };
  };

  const runs: FirstPaint[] = [];
  for (const width of [1440, 390])
    for (const where of ["top", "mid", "hash"] as const)
      for (const reducedMotion of ["no-preference", "reduce"] as const) runs.push({ width, where, reducedMotion });
  runs.push(
    { width: 390, where: "top", throttle: 6 },
    { width: 1440, where: "mid", throttle: 6 },
    { width: 390, where: "hash", android: true },
  );
  for (const run of runs) {
    const r = await firstPaint(run);
    const tag = `first paint ${run.width}px ${run.where}${run.reducedMotion === "reduce" ? " less motion" : ""}${run.throttle ? ` CPU ÷${run.throttle}` : ""}${run.android ? " Android" : ""}`;
    check(
      `${tag}: the page's script was held, so this is the page before it (${r.first.count} things on screen)`,
      !r.ran && r.first.count > 5,
      `${r.first.count}${r.ran ? ", the script had run" : ""}`,
    );
    check(
      `${tag}: nothing on screen at first paint hides after`,
      r.after.hidden.length === 0,
      r.after.hidden.slice(0, 4).join(" | "),
    );
    check(
      `${tag}: nothing restyles (colour, type)`,
      r.after.restyled.length === 0,
      r.after.restyled.slice(0, 3).join(" | "),
    );
    check(`${tag}: no layout shift (CLS ${r.cls.toFixed(4)})`, r.cls < 0.005);
    check(`${tag}: no script errors`, r.errors.length === 0, r.errors.join(" | "));
    if (r.after.y === r.after.firstY)
      check(
        `${tag}: the bar was already right at first paint (${r.after.firstBar || "scrolled, its button out"})`,
        r.after.bar === r.after.firstBar,
        `${r.after.firstBar} → ${r.after.bar}`,
      );
    if (!run.throttle) check(`${tag}: the display face is there in the first frame (preloaded)`, r.first.firstFont);
    if (run.android)
      check(
        `${tag}: the install guide is on Android from the first frame: its tab and steps`,
        r.guide.on === "android" && r.guide.line === "android" && r.guide.selected === "android",
        JSON.stringify(r.guide),
      );
  }
}

// ---------- Less motion: nothing moves ----------
for (const width of [390, 1440]) {
  const { ctx, page } = await open({ width, reducedMotion: "reduce" });
  await page.goto(url, { waitUntil: "load" });
  await settle(page, 600);
  await scrollThrough(page);
  await settle(page, 600);
  const r = await page.evaluate(() => ({
    running: document
      .getAnimations()
      .filter((a) => a.playState === "running")
      .map((a) => (a as CSSAnimation).animationName ?? "?"),
    typed: document.querySelector(".typed")?.textContent,
    want: document.querySelector<HTMLElement>(".typed")?.dataset.type,
  }));
  check(
    `less motion ${width}px: nothing animates, through the whole page`,
    r.running.length === 0,
    r.running.join(", "),
  );
  check(`less motion ${width}px: step 1's name is simply there`, r.typed === r.want, `${r.typed}`);
  await ctx.close();
}

// ---------- Ko-fi: the pill, the toast, the trip down ----------
type ToastState = { visible: boolean; top: number; hash: string; focus: string; y: number; stored: number };
const toastState = (page: Page) =>
  page.evaluate((): ToastState => {
    const t = document.querySelector(".support-toast");
    return {
      visible: !!t?.hasAttribute("data-visible") && getComputedStyle(t).visibility === "visible",
      top: Math.round(document.querySelector("#support")!.getBoundingClientRect().top),
      hash: location.hash,
      focus: document.activeElement?.id ?? "",
      y: Math.round(scrollY),
      stored: localStorage.length + sessionStorage.length,
    };
  });
const barBottom = (page: Page) =>
  page.evaluate(() => Math.round(document.querySelector(".bar")!.getBoundingClientRect().bottom));

for (const width of [320, 360, 390, 1440]) {
  const { ctx, page } = await open({ width });
  await page.goto(url, { waitUntil: "load" });
  await settle(page, 500);
  const pill = await page.evaluate(() => {
    const n = document.querySelector<HTMLElement>(".support-nudge")!;
    const t = document.querySelector<HTMLElement>(".support-toast .kofi-pill");
    const clean = (el: HTMLElement) => el.innerHTML.replace(/ transform="[^"]*"/g, "");
    const r = n.getBoundingClientRect();
    const kids = [...n.children].filter((c) => (c as HTMLElement).offsetWidth > 0) as HTMLElement[];
    const first = kids[0]!.getBoundingClientRect();
    const last = kids.at(-1)!.getBoundingClientRect();
    return {
      same: !!t && clean(t) === clean(n),
      h: Math.round(r.height),
      cupLast: kids.at(-1)!.classList.contains("kofi-pill-cup"),
      left: Math.round(first.left - r.left),
      right: Math.round(r.right - last.right),
    };
  });
  check(`Ko-fi pill ${width}px: the inline nudge and the toast are the same markup`, pill.same);
  check(
    `Ko-fi pill ${width}px: one line, Ko-fi's cup last${width >= 600 ? `, even padding (${pill.left}/${pill.right})` : ""}`,
    pill.cupLast && pill.h <= 56 && (width < 600 || Math.abs(pill.left - pill.right) <= 2),
    JSON.stringify(pill),
  );
  await ctx.close();
}

for (const width of [390, 1440]) {
  const tag = `Ko-fi toast ${width}px`;
  const { ctx, page } = await open({ width });
  await page.goto(url, { waitUntil: "load" });
  await settle(page, 600);
  const atTop = await toastState(page);
  await scrollToEl(page, "#install", 100);
  await settle(page, 700);
  const past = await toastState(page);
  await scrollToEl(page, "#support", 100);
  await settle(page, 700);
  const overSupport = await toastState(page);
  const covers = await page.evaluate(() => {
    const t = document.querySelector(".support-toast");
    const b = document.querySelector(".support-button")!.getBoundingClientRect();
    if (!t?.hasAttribute("data-visible")) return false;
    const r = t.getBoundingClientRect();
    return r.top < b.bottom && r.bottom > b.top;
  });
  await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
  await settle(page, 600);
  const back = await toastState(page);
  check(
    `${tag}: hidden at the top, up once past the pill, away over the Support section`,
    !atTop.visible && past.visible && !overSupport.visible && !back.visible,
    JSON.stringify({ atTop: atTop.visible, past: past.visible, overSupport: overSupport.visible, back: back.visible }),
  );
  check(`${tag}: never covers the Support button`, !covers);

  // From deep in the page, a tap on the toast goes down to Support: quickly, the heading focused, the toast away.
  // "Quickly" is against a glide through every section (seconds), with room for a slow CI machine.
  await scrollToEl(page, "#how", 100);
  await settle(page, 700);
  const t0 = Date.now();
  if (width < 600) await page.tap(".support-toast .kofi-pill");
  else await page.click(".support-toast .kofi-pill");
  await page
    .waitForFunction(
      () => {
        const s = document.querySelector("#support")!.getBoundingClientRect().top;
        return Math.abs(s - document.querySelector(".bar")!.getBoundingClientRect().bottom) < 40 || Math.abs(s) < 40;
      },
      null,
      { timeout: 3000 },
    )
    .catch(() => {});
  const ms = Date.now() - t0;
  await settle(page, 700);
  const landed = await toastState(page);
  const bar = await barBottom(page);
  check(
    `${tag}: a ${width < 600 ? "tap" : "click"} from How it works lands on Support in ${ms} ms (#support, its heading focused, the toast away, nothing to Ko-fi)`,
    ms < 1500 &&
      landed.hash === "#support" &&
      landed.focus === "support-title" &&
      !landed.visible &&
      Math.abs(landed.top - bar) < 60 &&
      page.url().startsWith(url),
    JSON.stringify({ ...landed, bar }),
  );

  // A drag: a short one springs back; one past the threshold sends it away for the rest of the page view.
  await scrollToEl(page, "#install", 100);
  await settle(page, 700);
  const box = (await page.locator(".support-toast").boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  const drag = async (dy: number) => {
    if (width < 600) {
      const cdp = await ctx.newCDPSession(page);
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
      for (let i = 1; i <= 8; i++) {
        await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y + (dy * i) / 8 }] });
        await page.waitForTimeout(16);
      }
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    } else {
      await page.mouse.move(x, y);
      await page.mouse.down();
      for (let i = 1; i <= 8; i++) {
        await page.mouse.move(x, y + (dy * i) / 8);
        await page.waitForTimeout(16);
      }
      await page.mouse.up();
    }
  };
  const before = await toastState(page);
  await drag(14);
  await settle(page, 700);
  const sprang = await toastState(page);
  check(
    `${tag}: a short drag springs back, and doesn't follow the link`,
    sprang.visible && sprang.hash === before.hash && Math.abs(sprang.y - before.y) < 4,
    JSON.stringify({ before, sprang }),
  );
  await drag(90);
  await settle(page, 800);
  const swiped = await toastState(page);
  await page.evaluate(() => scrollBy({ top: 400, behavior: "instant" }));
  await settle(page, 500);
  const stillGone = await toastState(page);
  check(
    `${tag}: a drag down past the threshold swipes it away, for the rest of the page view, without following the link`,
    !swiped.visible && !stillGone.visible && swiped.hash === before.hash,
    JSON.stringify({ swiped, stillGone }),
  );
  check(`${tag}: nothing stored for it (localStorage, sessionStorage)`, swiped.stored === 0);

  // Reloaded, it's back; Esc sends it away.
  await page.reload({ waitUntil: "load" });
  await settle(page, 400);
  await scrollToEl(page, "#install", 100);
  await settle(page, 700);
  const reloaded = await toastState(page);
  await page.focus(".support-toast .kofi-pill");
  await page.keyboard.press("Escape");
  await settle(page, 600);
  const escaped = await toastState(page);
  check(
    `${tag}: back after a reload; Esc sends it away`,
    reloaded.visible && !escaped.visible,
    JSON.stringify({ reloaded: reloaded.visible, escaped: escaped.visible }),
  );
  await ctx.close();
}

// The pill after the hero, and less motion: straight there.
for (const reducedMotion of ["no-preference", "reduce"] as const) {
  const { ctx, page } = await open({ width: 390, reducedMotion });
  await page.goto(url, { waitUntil: "load" });
  await settle(page, 500);
  await scrollToEl(page, ".support-nudge", 300);
  await settle(page, 300);
  const ys: number[] = [];
  const watch = setInterval(
    () =>
      void page
        .evaluate(() => Math.round(scrollY))
        .then((y) => ys.push(y))
        .catch(() => {}),
    30,
  );
  const t0 = Date.now();
  await page.tap(".support-nudge");
  await settle(page, 800);
  clearInterval(watch);
  const ms = Date.now() - t0;
  const landed = await toastState(page);
  const bar = await barBottom(page);
  const steps = new Set(ys).size;
  check(
    `Ko-fi nudge 390px${reducedMotion === "reduce" ? " less motion" : ""}: a tap goes down to Support (${reducedMotion === "reduce" ? "one jump" : "a short settle"}), #support, its heading focused`,
    landed.hash === "#support" &&
      landed.focus === "support-title" &&
      Math.abs(landed.top - bar) < 60 &&
      (reducedMotion === "reduce" ? steps <= 2 : steps >= 2) &&
      ms < 1500,
    JSON.stringify({ landed, bar, steps }),
  );
  await ctx.close();
}

// ---------- Ko-fi's cup: it notices a mouse, leans, boops on hover, and rests ----------
const cupTurn = (page: Page, sel: string) =>
  page.evaluate((s) => {
    const t = document.querySelector(`${s} [data-kf="cup"]`)?.getAttribute("transform") ?? "";
    return Math.abs(Number(t.match(/rotate\(([-\d.]+)/)?.[1] ?? 0));
  }, sel);
for (const reducedMotion of ["no-preference", "reduce"] as const) {
  const tag = `Ko-fi cup 1440px${reducedMotion === "reduce" ? " less motion" : ""}`;
  const { ctx, page } = await open({ width: 1440, reducedMotion });
  await page.goto(url, { waitUntil: "load" });
  await settle(page, 500);
  // At the top of a desktop the pill is still below the fold, and the toast isn't up: no mark on screen.
  const listenersAway = await page.evaluate(() =>
    document.querySelector(".support-nudge")!.getBoundingClientRect().top < innerHeight
      ? -1
      : (window as unknown as { __pm: number }).__pm,
  );
  await scrollToEl(page, "#support", 120);
  await settle(page, 900);
  const b = (await page.locator(".support-button").boundingBox())!;
  const cx = b.x + b.width / 2;
  const cy = b.y + b.height / 2;
  await page.mouse.move(cx - 300, cy + 150);
  await settle(page, 100);
  for (let i = 1; i <= 10; i++) {
    await page.mouse.move(cx - 300 + (240 / 10) * i, cy + 150 - (150 / 10) * i);
    await settle(page, 40);
  }
  const lean = await cupTurn(page, ".support-button");
  // Onto it: the boop. The largest turn over a few frames, so a slow machine can't miss it.
  await page.mouse.move(cx, cy);
  let boop = 0;
  for (let i = 0; i < 12; i++) {
    boop = Math.max(boop, await cupTurn(page, ".support-button"));
    await settle(page, 20);
  }
  const listening = await page.evaluate(() => (window as unknown as { __pm: number }).__pm);
  await page.mouse.move(cx + 700, cy - 400);
  await settle(page, 2200);
  const rest = await cupTurn(page, ".support-button");
  const moved = await page.evaluate(() => document.querySelectorAll(".support-button [transform]").length);
  if (reducedMotion === "reduce") {
    check(
      `${tag}: stays still as the mouse comes, hovers and goes (no listener)`,
      lean === 0 && boop === 0 && listening === 0 && moved === 0,
      JSON.stringify({ lean, boop, listening, moved }),
    );
  } else {
    check(`${tag}: no pointer listener while no Ko-fi mark is on screen`, listenersAway === 0, `${listenersAway}`);
    check(
      `${tag}: the cup leans towards a mouse coming near (${lean.toFixed(1)}°), with one listener`,
      lean > 0.3 && listening === 1,
      JSON.stringify({ lean, listening }),
    );
    check(`${tag}: it boops on hover (the cup turns ${boop.toFixed(1)}°)`, boop > 4);
    check(
      `${tag}: it lets go as the mouse leaves, and comes to rest with nothing moved`,
      rest === 0 && moved === 0,
      JSON.stringify({ rest, moved }),
    );
  }
  await ctx.close();
}

await browser.close();
server.close();
process.exit(failed ? 1 : 0);
