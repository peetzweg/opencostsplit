import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_ICON, ICON_KEY, ICONS, iconFiles, prePaintScript } from "../../icons.config.ts";
import { applyIcon, icon, setIcon, stored } from "../icon.ts";

/** A <head> with the three links, as index.html has them. */
function head() {
  const links: Record<string, { href: string; getAttribute(n: string): string; setAttribute(n: string, v: string): void }> = {};
  for (const rel of ["manifest", "icon", "apple-touch-icon"]) {
    const link = { href: "", getAttribute: () => link.href, setAttribute: (_: string, v: string) => void (link.href = v) };
    links[rel] = link;
  }
  const files = iconFiles(DEFAULT_ICON);
  links.manifest!.href = files.manifest;
  links.icon!.href = files.favicon;
  links["apple-touch-icon"]!.href = files.touch;
  // Before the page has its manifest link, the head's script names the one for the icon chosen (the next script adds the link).
  const named: Record<string, string> = {};
  const documentElement = { setAttribute: (n: string, v: string) => void (named[n] = v), getAttribute: (n: string) => named[n] ?? null };
  const doc = { documentElement, querySelector: (selector: string) => links[/rel="([^"]+)"/.exec(selector)![1]!] ?? null };
  const hrefs = () => ({ manifest: named["data-manifest"] ?? links.manifest!.href, favicon: links.icon!.href, touch: links["apple-touch-icon"]!.href });
  return { doc, hrefs };
}
const storage = (value: string | null) => ({ getItem: (key: string) => (key === ICON_KEY ? value : null) });

test("Basque is the default: nothing kept, an icon that's gone, or storage that throws", () => {
  assert.equal(DEFAULT_ICON, "basque");
  assert.equal(stored(storage(null)), "basque");
  assert.equal(stored(storage("blueberry")), "basque");
  assert.equal(stored(storage("__proto__")), "basque");
  assert.equal(stored({ getItem: () => { throw new Error("SecurityError"); } }), "basque");
  assert.equal(stored(undefined), "basque");
  for (const id of ICONS) assert.equal(stored(storage(id)), id);
});

test("every icon has its own files, and the default keeps the manifest's usual address", () => {
  const urls = ICONS.flatMap((id) => Object.values(iconFiles(id)));
  assert.equal(new Set(urls).size, urls.length);
  assert.equal(iconFiles("basque").manifest, "/manifest.webmanifest");
  assert.equal(iconFiles("no-bake").manifest, "/manifest-no-bake.webmanifest");
  assert.equal(iconFiles("new-york").touch, "/icons/new-york/apple-touch-icon.png");
});

test("applying an icon points the manifest, the favicon and the touch icon at it", () => {
  const { doc, hrefs } = head();
  applyIcon("mandarin", doc as unknown as Document);
  const files = iconFiles("mandarin");
  assert.deepEqual(hrefs(), { manifest: files.manifest, favicon: files.favicon, touch: files.touch });
  applyIcon("basque", doc as unknown as Document);
  assert.deepEqual(hrefs(), { manifest: "/manifest.webmanifest", favicon: iconFiles("basque").favicon, touch: iconFiles("basque").touch });
});

test("picking one keeps it on this device, under the one key, and nowhere else", () => {
  const kept = new Map<string, string>();
  const before = globalThis.localStorage;
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) } });
  try {
    setIcon("new-york");
    assert.equal(icon(), "new-york");
    assert.deepEqual([...kept], [[ICON_KEY, "new-york"]]);
    assert.equal(stored(), "new-york");
  } finally {
    Object.defineProperty(globalThis, "localStorage", { configurable: true, value: before });
  }
});

test("before the page is drawn, the head's script puts back what was kept, and leaves the default alone", () => {
  const run = (value: string | null) => {
    const { doc, hrefs } = head();
    // ES5 the way a browser runs it: `document` and `localStorage` are globals.
    new Function("document", "localStorage", prePaintScript())(doc, storage(value));
    return hrefs();
  };
  const basque = iconFiles("basque");
  assert.deepEqual(run(null), { manifest: basque.manifest, favicon: basque.favicon, touch: basque.touch });
  assert.deepEqual(run("basque"), { manifest: basque.manifest, favicon: basque.favicon, touch: basque.touch });
  assert.deepEqual(run("toString"), { manifest: basque.manifest, favicon: basque.favicon, touch: basque.touch });
  for (const id of ICONS) {
    const files = iconFiles(id);
    assert.deepEqual(run(id), { manifest: files.manifest, favicon: files.favicon, touch: files.touch });
  }
  // Storage that throws (Safari with cookies blocked) leaves the page as it is.
  const { doc, hrefs } = head();
  new Function("document", "localStorage", prePaintScript())(doc, { getItem: () => { throw new Error("SecurityError"); } });
  assert.equal(hrefs().touch, basque.touch);
});
