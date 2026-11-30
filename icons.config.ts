/**
 * The app's icons: four cheesecakes, Basque by default. Which one a device shows is that device's own
 * choice (Settings → App icon, kept in localStorage); it never leaves the device.
 *
 * Every file is made from the 1024 px master in icons/ by `pnpm icons` (scripts/icons.ts) and committed
 * under public/icons/<id>/. The page's <link>s point at the default set; an inline script in index.html
 * points them at the chosen one before anything is drawn (src/icon.ts does the same at run time).
 */
export const ICONS = ["basque", "mandarin", "new-york", "no-bake"] as const;
export type IconId = (typeof ICONS)[number];
export const DEFAULT_ICON: IconId = "basque";
export const isIcon = (id: unknown): id is IconId => typeof id === "string" && (ICONS as readonly string[]).includes(id);

/** The Wikipedia squircle, x⁴ + y⁴ = r⁴, in a 0–1 box: wherever we clip the icon ourselves (handbook design/icons.md). */
export const SQUIRCLE =
  "M0.500000,1.000000 C0.719097,1.000000,0.840896,1.000000,0.920448,0.920448 C1.000000,0.840896,1.000000,0.719097,1.000000,0.500000 C1.000000,0.280903,1.000000,0.159104,0.920448,0.079552 C0.840896,0.000000,0.719097,0.000000,0.500000,0.000000 C0.280903,0.000000,0.159104,0.000000,0.079552,0.079552 C0.000000,0.159104,0.000000,0.280903,0.000000,0.500000 C0.000000,0.719097,0.000000,0.840896,0.079552,0.920448 C0.159104,1.000000,0.280903,1.000000,0.500000,1.000000Z";

/** Where the choice is kept on this device. */
export const ICON_KEY = "split.icon";

/** Every file of one icon. The manifests share `id`, `start_url` and `scope`: to the browser it's one app either way. */
export const iconFiles = (id: IconId) => ({
  /** Full bleed, opaque: iOS rounds the corners itself. */
  touch: `/icons/${id}/apple-touch-icon.png`,
  any192: `/icons/${id}/192.png`,
  any512: `/icons/${id}/512.png`,
  /** The cake made smaller on its own background, for Android's masks. */
  maskable: `/icons/${id}/maskable.png`,
  /** Clipped to the squircle, transparent around it. */
  favicon: `/icons/${id}/favicon.png`,
  /** Clipped to the squircle: what the app shows of itself (About, the install tray, the picker). */
  app: `/icons/${id}/app.png`,
  manifest: id === DEFAULT_ICON ? "/manifest.webmanifest" : `/manifest-${id}.webmanifest`,
});

/**
 * The few lines in index.html's <head>, right after the <link>s: they point the favicon and the touch
 * icon at this device's choice before the page is drawn (and before "Add to Home Screen" can read them),
 * and name its manifest (`data-manifest` on <html>) for the script after them, which adds the manifest
 * link: Safari reads only the first one it sees, so there's no other to point. Plain ES5, no imports:
 * it runs before the app's code has loaded.
 */
export function prePaintScript() {
  const chosen = Object.fromEntries(ICONS.filter((id) => id !== DEFAULT_ICON).map((id) => [id, (({ touch, favicon, manifest }) => ({ touch, favicon, manifest }))(iconFiles(id))]));
  return `(function(){try{var f=${JSON.stringify(chosen)}[localStorage.getItem(${JSON.stringify(ICON_KEY)})];if(!f||!f.touch)return;document.documentElement.setAttribute("data-manifest",f.manifest);document.querySelector('link[rel="icon"]').href=f.favicon;document.querySelector('link[rel="apple-touch-icon"]').href=f.touch}catch(e){}})()`;
}

/**
 * iOS launch screens, light and dark: only the page's own colour, no icon on them (whichever icon the
 * Home Screen has, the launch screen can't contradict it). [CSS width, CSS height, pixel ratio].
 */
export const SPLASH_SCREENS = [
  [440, 956, 3],
  [402, 874, 3],
  [420, 912, 3],
  [430, 932, 3],
  [393, 852, 3],
  [390, 844, 3],
  [428, 926, 3],
  [375, 812, 3],
  [375, 667, 2],
  [820, 1180, 2],
  [834, 1194, 2],
  [1024, 1366, 2],
] as const;

export const splashFile = (mode: "light" | "dark", orientation: "portrait" | "landscape", [w, h, r]: readonly [number, number, number]) =>
  orientation === "portrait" ? `/apple-splash-${orientation}-${mode}-${w * r}x${h * r}.png` : `/apple-splash-${orientation}-${mode}-${h * r}x${w * r}.png`;
