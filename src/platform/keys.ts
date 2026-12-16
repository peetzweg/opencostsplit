/**
 * In a list of things to press, the arrow keys move between them, as they do in any list on a
 * computer. (Tab does too, one stop at a time; this is for getting to the seventh person.)
 */
const LISTS = "ul.list, ul.groups, ul.people, ul.objects";

addEventListener("keydown", (e) => {
  if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
  const step = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
  const at = document.activeElement;
  if (!step || !(at instanceof HTMLElement) || !at.matches("button, a")) return;
  const list = at.closest(LISTS);
  if (!list) return;
  const stops = [...list.querySelectorAll<HTMLElement>(":scope > li button:not(:disabled), :scope > li a")];
  // In the grid of pictures a row is five across.
  const next = stops[stops.indexOf(at) + step * (list.matches(".objects") ? getComputedStyle(list).gridTemplateColumns.split(" ").length : 1)];
  if (!next) return;
  e.preventDefault();
  next.focus();
});

/**
 * Who is finding their way by keyboard: someone who has just pressed Tab, or a key anywhere but in a
 * field they're typing into. Until they touch or click again, what has the focus shows a ring
 * (styles/platform.css). The browser's own guess (`:focus-visible`) isn't enough: on an iPhone it counts a
 * tapped menu, and a button given the focus by the app after a click.
 */
addEventListener(
  "keydown",
  (e) => {
    // (The number pad's own field isn't one: its keys are the pad's, as on the page. ui/keypad.tsx.)
    const typing = (e.target instanceof HTMLInputElement && e.target.inputMode !== "none") || e.target instanceof HTMLTextAreaElement;
    if (e.key === "Tab" || (!typing && !e.metaKey && !e.ctrlKey)) document.documentElement.dataset.keys = "";
  },
  true,
);
addEventListener("pointerdown", () => delete document.documentElement.dataset.keys, true);

/**
 * Escape lets go of one thing at a time, the nearest first: a field you're typing in lets go of the caret
 * (what's typed stays), and only the next Escape closes the tray around it (ui/tray.tsx, which leaves a
 * key alone once it's been used here). Not a search, which is the whole of its step (the currency, the
 * pictures): Escape there goes back, as it always has. Nor a field that had the caret from the start and is
 * still empty (a new group's name): that's the tray's own, and Escape closes it at once.
 * (A key held for an input method's composition is the input method's: Escape there cancels it.)
 */
addEventListener(
  "keydown",
  (e) => {
    if (e.key !== "Escape" || e.defaultPrevented || e.isComposing || e.metaKey || e.ctrlKey || e.altKey) return;
    const at = document.activeElement;
    if (!(at instanceof HTMLTextAreaElement || at instanceof HTMLInputElement) || at.matches(".pad-field, [type=checkbox], [type=radio], [type=button], [type=submit]")) return;
    if (at.matches(".search, [role=combobox]") || (at.matches("[data-autofocus]") && !at.value)) return;
    e.preventDefault();
    at.blur();
  },
  true,
);
