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
