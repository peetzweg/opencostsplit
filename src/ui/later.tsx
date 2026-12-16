import { Component as ReactComponent, createElement, lazy, Suspense, type ComponentType, type ReactNode } from "react";

/**
 * What the first screen doesn't need is loaded after it (review 2026-11-28, stage 4): the trays and the
 * `motion` library they move with, People, Settings, the install guide, the QR code. Each is fetched
 * when the page is idle after its first paint (`preloadLater`), so a tray never waits for the network
 * when it's opened; and every chunk is in the service worker's precache, so all of it opens offline.
 *
 * `later(load)` is such a component. Once its chunk is in, it's the component itself, drawn at once;
 * only before that does it wait (in a `<Later>`, which shows `fallback` meanwhile).
 */
const loads: (() => Promise<unknown>)[] = [];

export function later<P extends object>(load: () => Promise<ComponentType<P>>): ComponentType<P> & { preload: () => Promise<unknown> } {
  let loaded: ComponentType<P> | undefined;
  let pending: Promise<ComponentType<P>> | undefined;
  const preload = () =>
    (pending ??= load().then(
      (component) => (loaded = component),
      (error) => {
        pending = undefined;
        throw error;
      },
    ));
  // Wanted now and not to be had: see `stale`. (A preload that fails just tries again when it's wanted.)
  const Lazy = lazy(() => preload().then((component) => ({ default: component }), (error) => (stale(error), Promise.reject(error))));
  const Component = (props: P) => createElement((loaded ?? Lazy) as ComponentType<P>, props);
  loads.push(preload);
  return Object.assign(Component, { preload });
}

/**
 * Where something loaded `later` may still be on its way: nothing (or `fallback`) until it's there. If
 * it can't be loaded at all (offline before the first visit had kept everything, say), it's left out,
 * and the rest of the app goes on: one tray that doesn't open, not a blank screen.
 */
export const Later = ({ children, fallback = null }: { children: ReactNode; fallback?: ReactNode }) => (
  <Missing fallback={fallback}>
    <Suspense fallback={fallback}>{children}</Suspense>
  </Missing>
);

class Missing extends ReactComponent<{ children: ReactNode; fallback: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError = () => ({ failed: true });
  override render = () => (this.state.failed ? this.props.fallback : this.props.children);
}

/** Fetch everything that's loaded later, once the page has painted and has a moment. Resolves once all of it has come (or failed). */
export function preloadLater(): Promise<unknown> {
  return new Promise((resolve) => {
    const all = () => void Promise.allSettled(loads.map((load) => load())).then(resolve);
    if ("requestIdleCallback" in window) requestIdleCallback(all, { timeout: 2500 });
    else setTimeout(all, 1200);
  });
}

/**
 * A chunk that won't load: this page is from before a deploy, and its files have gone (they answer 404,
 * worker/index.ts). The new version is what the server has now, so load it, once: if the reload brings
 * the same failure, the error stands rather than reloading for ever.
 */
const STALE_KEY = "split.staleReload";
function stale(error: unknown) {
  console.warn("A part of the app didn't load.", error);
  // Offline it's not a matter of versions: nothing to reload into.
  if (!navigator.onLine) return;
  try {
    if (Date.now() - Number(sessionStorage.getItem(STALE_KEY)) < 30_000) return;
    sessionStorage.setItem(STALE_KEY, String(Date.now()));
  } catch {
    return;
  }
  location.reload();
}
// The same for what a chunk brings along (its CSS, the chunks it imports), which Vite preloads.
addEventListener("vite:preloadError", (event) => {
  event.preventDefault();
  stale((event as Event & { payload?: unknown }).payload);
});
