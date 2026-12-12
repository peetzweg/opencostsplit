/**
 * What the page does once it's there: things rise as they're scrolled to, pictures boop when touched, the
 * name types itself in step 1, step 3 settles up and the mugs clink, the install guides, and the copy
 * buttons. Everything is already on the page without this; it only adds motion and presses.
 */
import touchIcon from "../../public/icons/basque/apple-touch-icon.png";
import { quickLink } from "./kofi/goto.ts";
import { mountToast } from "./kofi/toast.ts";
import { register as wake } from "./kofi/wake.ts";

// Loaded async (index.html), so it never holds DOMContentLoaded back: the browser scrolls to a #link at
// DOMContentLoaded, and on a slow line a script that held it showed the top of the page first, then jumped. It may
// arrive before the page is parsed, so it waits for that.
if (document.readyState === "loading") await new Promise((r) => document.addEventListener("DOMContentLoaded", r, { once: true }));

const root = document.documentElement;
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const moving = () => !calm.matches;

// The arrival is keyed before the first paint (page.ts: data-ready). This says the script did run, so the head's
// safety net (lift data-ready if it never does) stays out of the way. On the 404 page, where there's no bar to
// sync, it also lifts data-settling once the page has painted.
root.setAttribute("data-main", "");
requestAnimationFrame(() => requestAnimationFrame(() => root.removeAttribute("data-settling")));

// ---------- Focus rings only while the keyboard is used ----------
addEventListener("keydown", (e) => {
  if (e.key === "Tab" || !(e.target instanceof HTMLInputElement)) root.setAttribute("data-keys", "");
});
addEventListener("pointerdown", () => root.removeAttribute("data-keys"));

// (The bar's material and its "Open the app" follow the scroll from the first frame: page.ts, barSync.)

// ---------- Rise into view, once ----------
const seen = new IntersectionObserver(
  (entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      e.target.setAttribute("data-in", "");
      seen.unobserve(e.target);
    }
  },
  { rootMargin: "0px 0px -12% 0px" },
);
document.querySelectorAll("[data-reveal]").forEach((el) => seen.observe(el));

// ---------- Boop: a picture that's touched wobbles and settles (Josh Comeau's, on a spring) ----------
/** The app's spring (tokens.css), or one overshoot where linear() isn't known. */
const SPRING = CSS.supports("transition-timing-function", "linear(0, 1)") ? getComputedStyle(root).getPropertyValue("--spring").trim() : "cubic-bezier(0.34, 1.56, 0.64, 1)";
function boop(el: Element) {
  if (!moving()) return;
  const turn = Math.random() < 0.5 ? -1 : 1;
  // Out fast, back on the spring: a wobble that settles. Interrupted, it starts again from where it is.
  el.getAnimations().forEach((a) => a.cancel());
  el.animate(
    [
      { transform: "none", easing: "cubic-bezier(0.23, 1, 0.32, 1)" },
      { transform: `rotate(${10 * turn}deg) scale(1.1)`, offset: 0.22, easing: SPRING },
      { transform: "none" },
    ],
    { duration: 720 },
  );
}
document.querySelectorAll("[data-boop]").forEach((el) => {
  el.addEventListener("pointerenter", (e) => (e as PointerEvent).pointerType === "mouse" && boop(el));
  el.addEventListener("pointerdown", () => boop(el));
});

// ---------- Step 1: the group's name types itself, once ----------
const typed = document.querySelector<HTMLElement>(".typed[data-type]");
// Only when the arrival is keyed (data-ready): then the name was never shown (styles.css), so emptying it hides
// nothing.
if (typed && moving() && root.hasAttribute("data-ready")) {
  const text = typed.dataset.type ?? "";
  typed.textContent = "";
  typed.setAttribute("data-typing", "");
  new IntersectionObserver(([e], io) => {
    if (!e!.isIntersecting) return;
    io.disconnect();
    let n = 0;
    const next = () => {
      typed.textContent = text.slice(0, ++n);
      if (n < text.length) setTimeout(next, 70 + Math.random() * 70);
    };
    setTimeout(next, 500);
  }).observe(typed);
}

// ---------- Step 3: each pays, then "All settled" and the mugs clink ----------
const settle = document.querySelector<HTMLElement>("[data-settle]");
const timers: number[] = [];
function playSettle() {
  if (!settle) return;
  timers.splice(0).forEach(clearTimeout);
  const rows = [...settle.querySelectorAll("li")];
  settle.removeAttribute("data-done");
  rows.forEach((r) => r.removeAttribute("data-paid"));
  if (!moving()) {
    rows.forEach((r) => r.setAttribute("data-paid", ""));
    settle.setAttribute("data-done", "");
    return;
  }
  rows.forEach((r, i) => timers.push(window.setTimeout(() => r.setAttribute("data-paid", ""), 700 + i * 650)));
  timers.push(window.setTimeout(() => settle.setAttribute("data-done", ""), 700 + rows.length * 650 + 500));
}
if (settle) {
  new IntersectionObserver(
    ([e], io) => {
      if (!e!.isIntersecting) return;
      io.disconnect();
      playSettle();
    },
    { threshold: 0.6 },
  ).observe(settle);
  document.querySelector("[data-replay]")?.addEventListener("click", playSettle);
}

// ---------- Install: the drawn guide, loaded when its section is near ----------
const guide = document.querySelector<HTMLElement>("install-guide");
const segmented = document.querySelector<HTMLElement>(".segmented");
if (guide) {
  guide.setAttribute("icon", touchIcon);
  // The visitor's own phone first: page.ts chose it before the first paint (data-guide); here the tabs' state
  // and the guide follow.
  choose(root.getAttribute("data-guide") === "android" ? "android" : "ios");
  new IntersectionObserver(
    ([e], io) => {
      if (!e!.isIntersecting) return;
      io.disconnect();
      void import("@spaces-kit/install-guide");
    },
    { rootMargin: "600px 0px" },
  ).observe(guide);
}
function choose(platform: "ios" | "android") {
  if (!guide || !segmented) return;
  guide.setAttribute("platform", platform);
  root.setAttribute("data-guide", platform);
  segmented.querySelectorAll<HTMLButtonElement>("[role=tab]").forEach((b) => {
    const on = b.dataset.platform === platform;
    b.setAttribute("aria-selected", String(on));
    b.tabIndex = on ? 0 : -1;
    if (on) document.getElementById("guide")?.setAttribute("aria-labelledby", b.id);
  });
  document.querySelectorAll<HTMLElement>(".steps-line").forEach((p) => (p.hidden = p.dataset.for !== platform));
}
segmented?.addEventListener("click", (e) => {
  const b = (e.target as Element).closest<HTMLButtonElement>("[data-platform]");
  if (b) choose(b.dataset.platform as "ios" | "android");
});
segmented?.addEventListener("keydown", (e) => {
  if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
  const next = root.getAttribute("data-guide") === "android" ? "ios" : "android";
  choose(next);
  segmented.querySelector<HTMLButtonElement>(`[data-platform="${next}"]`)?.focus();
});

// ---------- Copy the install line ----------
document.querySelectorAll<HTMLButtonElement>("button[data-copy]").forEach((button) => {
  const label = button.querySelector("span")!;
  const idle = label.textContent ?? "";
  let timer = 0;
  button.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(button.dataset.copy ?? "");
    } catch {
      // No clipboard (an old browser, or not allowed): select the line, so a press of ⌘C does it.
      const line = button.parentElement?.querySelector(".brew-line");
      if (line) getSelection()?.selectAllChildren(line);
      return;
    }
    const swap = (text: string) => {
      button.setAttribute("data-swap", "");
      setTimeout(() => {
        label.textContent = text;
        button.removeAttribute("data-swap");
      }, moving() ? 140 : 0);
    };
    swap(button.dataset.done ?? idle);
    clearTimeout(timer);
    timer = window.setTimeout(() => swap(idle), 1600);
  });
});

// ---------- Support: the Ko-fi pill, its toast, and the quick trip down ----------
// As on opendisplay.app. The pill after the hero and the bar's Support link go to the Support section (more about
// where the money goes than Ko-fi's page says), whose button then goes on to Ko-fi; a plain click takes the quick
// trip (kofi/goto.ts), the same short length from anywhere, landing on the section's heading. So does "How it
// works". Ko-fi's marks wake as a mouse comes near (kofi/wake.ts); never for less motion.
document.querySelectorAll<HTMLAnchorElement>('a[href="#support"], a[href="#how"]').forEach(quickLink);
document.querySelectorAll<HTMLElement>(".support-nudge, .support-button").forEach((el) => wake(el));
const nudge = document.querySelector<HTMLAnchorElement>(".support-nudge");
if (nudge) {
  mountToast({
    nudge,
    away: [document.querySelector("#support"), document.querySelector("footer.foot")],
    label: nudge.dataset.toast ?? "",
    wire: (link) => {
      quickLink(link);
      wake(link);
    },
  });
}
