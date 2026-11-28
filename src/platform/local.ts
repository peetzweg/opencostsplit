/**
 * This device's small settings, in localStorage, for a browser that won't let us have it: blocked site
 * data makes even reading `localStorage` throw, and private modes have refused to write. Then a setting
 * is simply not there, and a change lasts until the page is closed. The app starts either way.
 */
export function readLocal(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** Keeps a setting, or forgets it (`null`). */
export function writeLocal(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Storage blocked: until the page is closed.
  }
}
