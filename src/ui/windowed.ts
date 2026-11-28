import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";

/**
 * Windowing for a long list inside a screen's scroll (review 2026-11-28, 3d): only the rows on screen,
 * and about a screen above and below, are in the page. The rest is room: padding above and below that
 * is as tall as the rows would be, so the scroll bar, the scroll position and going back to a spot work
 * as they did with every row there.
 *
 * Why our own and not a library: the rows stay where they always were, in the page's flow, inside their
 * own sections (a day's heading, then its list), so the headings, the hairlines between rows, the
 * stagger and what VoiceOver reads are the same; the libraries place each row on its own, absolutely.
 * And nothing here ever sets the scroll position while a finger or a fling is moving it: on iOS that
 * stops the momentum dead.
 *
 * - **Heights** are measured as rows are drawn, and kept for the session by the row's key, so coming
 *   back to a group lands on the same row. Rows not drawn yet count as the average so far.
 * - **What's on screen stays put** when something above it changes: a row there turns out taller than
 *   counted, an entry is added or removed above. The padding above takes the difference at once (in the
 *   same frame); the padding and the scroll position are evened out once the scrolling has stopped.
 *   At the top of the list nothing is held: a new row pushes the others down, as it always did.
 * - **The row with the keyboard focus stays in the page** while it's scrolled away, so focus is never
 *   lost and Tab goes on from where it was.
 */
export interface WindowItem {
  key: string;
  /** Starts a section (a day's heading): the list's gap comes before it. */
  head?: boolean;
}

/** Rows drawn beyond the visible area, in screens: above, below. The window moves when less than `EDGE` is left. */
const ABOVE = 1;
const BELOW = 1.5;
const EDGE = 0.25;
/** What's drawn before anything is known: about two tall screens. */
const FIRST = 40;
/** A focused row further than this from the window is let go. */
const FOCUS_REACH = 200;
/** No scroll event for this long and no finger down: the scrolling has stopped. */
const IDLE_MS = 160;

type Kept = { width: number; locale: string; sizes: Map<string, number>; rows: [number, number]; heads: [number, number]; version: number };
const lists = new Map<string, Kept>();
/** This list's measured heights, for the session. Forgotten when the width or the language changes: the rows wrap differently then. */
function keptFor(name: string, locale: string): Kept {
  let kept = lists.get(name);
  if (!kept || kept.locale !== locale) lists.set(name, (kept = { width: kept?.width ?? 0, locale, sizes: new Map(), rows: [0, 0], heads: [0, 0], version: 0 }));
  return kept;
}
const average = ([sum, n]: [number, number], otherwise: number) => (n ? sum / n : otherwise);

export function useWindow<E extends HTMLElement>(items: readonly WindowItem[], { name, locale }: { name: string; locale: string }) {
  const ref = useRef<E | null>(null);
  const lastItems = useRef(items);
  const kept = keptFor(name, locale);
  const [range, setRange] = useState(() => ({ start: 0, end: Math.min(items.length, FIRST) }));
  const live = useRef({
    range,
    /** What the padding above holds beyond the rows' own heights, so what's on screen didn't move. Evened out when the scrolling stops. */
    shift: 0,
    /** The first row on screen, and where it was (in the list's own coordinates): it stays there. */
    anchor: undefined as { key: string; y: number } | undefined,
    touching: false,
    lastScroll: 0,
    focused: undefined as string | undefined,
    gap: 0,
  });
  live.current.range = range;

  // Where each row starts, from the heights known so far: worked out again only when a height or the rows change.
  const index = useMemo(() => new Map(items.map((it, i) => [it.key, i])), [items]);
  const cached = useRef<{ items: readonly WindowItem[]; kept: Kept; version: number; gap: number; value: { top: Float64Array; size: Float64Array } } | undefined>(undefined);
  const model = () => {
    const c = cached.current;
    if (c && c.items === items && c.kept === kept && c.version === kept.version && c.gap === live.current.gap) return c.value;
    const value = layout();
    cached.current = { items, kept, version: kept.version, gap: live.current.gap, value };
    return value;
  };
  const layout = () => {
    const { sizes } = kept;
    const [row, head] = [average(kept.rows, 61), average(kept.heads, 22)];
    const top = new Float64Array(items.length + 1);
    const size = new Float64Array(items.length);
    let y = 0;
    for (let i = 0; i < items.length; i++) {
      const it = items[i]!;
      if (i > 0 && it.head) y += live.current.gap;
      top[i] = y;
      size[i] = sizes.get(it.key) ?? (it.head ? head : row);
      y += size[i]!;
    }
    top[items.length] = y;
    return { top, size };
  };

  // New in the list, or moved to another section, since it was last drawn: only these rise into place, as
  // any row put into the page used to. A row that comes into the window as the list scrolls was always there.
  const seen = useRef<Map<string, string> | undefined>(undefined);
  const fresh = useRef(new Set<string>());
  if (seen.current?.size === undefined || lastItems.current !== items) {
    const now = new Map<string, string>();
    let section = "";
    for (const it of items) {
      if (it.head) section = it.key;
      now.set(it.key, section);
      if (seen.current && seen.current.get(it.key) !== section) fresh.current.add(it.key);
    }
    seen.current = now;
    lastItems.current = items;
  }

  const scroller = () => ref.current?.closest<HTMLElement>(".scroll") ?? null;
  /** The visible area, in the list's own coordinates (0 is the top of its first row). */
  const view = (el: HTMLElement, sc: HTMLElement) => {
    const origin = el.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop;
    const top = sc.scrollTop - origin - live.current.shift;
    return { top, bottom: top + sc.clientHeight, height: sc.clientHeight };
  };
  /** The rows that cover [from, to). */
  const span = (top: Float64Array, size: Float64Array, from: number, to: number) => {
    const n = items.length;
    let lo = 0;
    let hi = n;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (top[mid]! + size[mid]! <= from) lo = mid + 1;
      else hi = mid;
    }
    let end = lo;
    while (end < n && top[end]! < to) end++;
    return { start: Math.min(lo, n), end: Math.max(end, Math.min(lo + 1, n)) };
  };
  /** The window for where the list is scrolled now: what must be there, and what to draw. */
  const wanted = () => {
    const [el, sc] = [ref.current, scroller()];
    if (!el || !sc) return undefined;
    const { top, size } = model();
    const v = view(el, sc);
    const need = span(top, size, v.top - EDGE * v.height, v.bottom + EDGE * v.height);
    const visible = span(top, size, v.top, v.bottom);
    let draw = span(top, size, v.top - ABOVE * v.height, v.bottom + BELOW * v.height);
    // Never end on a heading: it would stand under nothing.
    if (draw.end < items.length && items[draw.end - 1]?.head) draw = { ...draw, end: draw.end + 1 };
    const focused = live.current.focused === undefined ? undefined : index.get(live.current.focused);
    if (focused !== undefined && focused >= draw.start - FOCUS_REACH && focused < draw.end + FOCUS_REACH) draw = { start: Math.min(draw.start, focused), end: Math.max(draw.end, focused + 1) };
    return { need, visible, draw, v, top, size };
  };
  const covers = (r: { start: number; end: number }, n: { start: number; end: number }) => r.start <= n.start && r.end >= n.end;
  /** The window, within the rows there are now (some may have gone since it was set). */
  const clamp = (r: { start: number; end: number }) => {
    const start = Math.min(r.start, Math.max(0, items.length - 1));
    return { start, end: Math.min(Math.max(r.end, start + 1), items.length) };
  };
  const place = (top: Float64Array, size: Float64Array, v: { top: number }) => {
    // The first row on screen, once the list's top has scrolled away. At the top, nothing is held.
    if (v.top <= 0) return (live.current.anchor = undefined);
    const { start } = span(top, size, v.top, v.top + 1);
    const it = items[start];
    live.current.anchor = it && { key: it.key, y: top[start]! };
  };

  // After every drawing: measure what was drawn, keep what's on screen where it was, and move the window if it falls short.
  useLayoutEffect(() => {
    const [el, sc] = [ref.current, scroller()];
    if (!el || !sc) return;
    const L = live.current;
    L.gap = parseFloat(getComputedStyle(el).rowGap) || 0;
    el.style.overflowAnchor = "none";
    if (kept.width !== el.clientWidth) {
      kept.width = el.clientWidth;
      kept.sizes.clear();
      kept.rows = [0, 0];
      kept.heads = [0, 0];
      kept.version++;
    }
    for (const node of el.querySelectorAll<HTMLElement>("[data-w]")) {
      const key = node.dataset.w!;
      const i = index.get(key);
      if (i === undefined) continue;
      // (Heights from the layout box: a row that's rising into place or springing is moved, not resized.)
      const height = node.getBoundingClientRect().height + (items[i]!.head ? parseFloat(getComputedStyle(node).marginBottom) || 0 : 0);
      const was = kept.sizes.get(key);
      if (was === height) continue;
      const tally = items[i]!.head ? kept.heads : kept.rows;
      if (was === undefined) (tally[0] += height), tally[1]++;
      else tally[0] += height - was;
      kept.sizes.set(key, height);
      kept.version++;
    }
    for (const key of fresh.current) if (!el.querySelector(`[data-w="${CSS.escape(key)}"]`)) fresh.current.delete(key);
    const { top, size } = model();
    // What's on screen stays where it was, whatever changed above it.
    const anchor = L.anchor && index.get(L.anchor.key);
    if (L.anchor && anchor !== undefined) L.shift -= top[anchor]! - L.anchor.y;
    const { start, end } = clamp(L.range);
    let before = top[start]! + L.shift;
    // Back at the top with something still held, or more held than there's room for: even it out now.
    if ((start === 0 || before < 0) && L.shift !== 0) {
      sc.scrollTop -= L.shift;
      L.shift = 0;
      before = top[start]!;
    }
    const after = top[items.length]! - (end > 0 ? top[end - 1]! + size[end - 1]! : 0);
    el.style.paddingTop = `${before}px`;
    el.style.paddingBottom = `${Math.max(0, after)}px`;
    place(top, size, view(el, sc));
    // Not enough drawn for where the list is (it just appeared, or the screen put the scroll back where it was):
    // at once, before anything is painted. (A microtask: after the screen's own layout effects.)
    queueMicrotask(() => {
      const w = wanted();
      if (!w || covers(clamp(live.current.range), w.need)) return;
      flushSync(() => setRange(w.draw));
    });
  });

  // Scrolling: move the window when it runs short; even the padding out once it stops.
  useLayoutEffect(() => {
    const [el, sc] = [ref.current, scroller()];
    if (!el || !sc) return;
    const L = live.current;
    let idle: ReturnType<typeof setTimeout> | undefined;
    const settle = () => {
      if (L.touching || performance.now() - L.lastScroll < IDLE_MS) return void (idle = setTimeout(settle, IDLE_MS));
      if (!L.shift) return;
      // The padding gives back what it held and the scroll position moves by as much: nothing on screen moves.
      const { top } = model();
      const shift = L.shift;
      L.shift = 0;
      el.style.paddingTop = `${top[clamp(L.range).start]!}px`;
      sc.scrollTop -= shift;
    };
    const onScroll = () => {
      L.lastScroll = performance.now();
      clearTimeout(idle);
      idle = setTimeout(settle, IDLE_MS);
      const w = wanted();
      if (!w) return;
      place(w.top, w.size, w.v);
      const r = clamp(L.range);
      if (covers(r, w.need)) return;
      // Nothing of what's drawn is on screen (a jump, a fast fling): drawn before the next paint. Otherwise as soon as React gets to it.
      const blank = r.end <= w.visible.start || r.start >= w.visible.end;
      if (blank) flushSync(() => setRange(w.draw));
      else setRange(w.draw);
    };
    const down = () => (L.touching = true);
    const up = () => ((L.touching = false), (L.lastScroll = performance.now()));
    const focusIn = (e: FocusEvent) => (L.focused = (e.target as HTMLElement).closest<HTMLElement>("[data-w]")?.dataset.w);
    const focusOut = (e: FocusEvent) => !el.contains(e.relatedTarget as Node | null) && (L.focused = undefined);
    // The width changing (a phone turned, a window resized), a font arriving: rows change height without anything being drawn again.
    let width = el.clientWidth;
    const resized = new ResizeObserver(() => {
      if (el.clientWidth === width) return;
      width = el.clientWidth;
      setRange((r) => ({ ...r }));
    });
    resized.observe(el);
    sc.addEventListener("scroll", onScroll, { passive: true });
    sc.addEventListener("touchstart", down, { passive: true });
    sc.addEventListener("touchend", up, { passive: true });
    sc.addEventListener("touchcancel", up, { passive: true });
    el.addEventListener("focusin", focusIn);
    el.addEventListener("focusout", focusOut);
    return () => {
      clearTimeout(idle);
      resized.disconnect();
      sc.removeEventListener("scroll", onScroll);
      sc.removeEventListener("touchstart", down);
      sc.removeEventListener("touchend", up);
      sc.removeEventListener("touchcancel", up);
      el.removeEventListener("focusin", focusIn);
      el.removeEventListener("focusout", focusOut);
    };
    // (Everything it reads is current through `live` and the functions made on each render.)
  }, [items, kept]);

  const { start, end } = clamp(range);
  return {
    ref,
    start,
    end,
    /** Whether a row just arrived in the list (not just in the window): it rises into place. */
    isNew: (key: string) => fresh.current.has(key),
  };
}
