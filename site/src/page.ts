/**
 * The landing page as HTML, from one language's words (copy/<lang>.ts) and the site's settings
 * (site.config.ts). Plain strings, run at build time by vite.config.ts: the page is complete before any
 * script runs, and main.ts only adds motion and a few presses.
 *
 * The drawn screens are the app's own screens redrawn in HTML with the app's tokens, type and pictures,
 * so they follow light and dark like the app does. They're pictures: aria-hidden, with a label.
 */
import { SITE } from "../site.config.ts";
import type { Copy } from "../copy/index.ts";
import { kofiCup, kofiWordmark } from "./kofi/marks.ts";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const fill = (s: string, vars: Record<string, string>) => s.replace(/\{(\w+)\}/g, (_, k: string) => vars[k] ?? `{${k}}`);

/** The app's own pictures (public/objects/v1), referenced from here so Vite copies and hashes the ones used. */
const object = (id: string, variant = 1, size: 128 | 256 = 256) => `../public/objects/v1/${id}--${variant}.${size}.webp`;
const VARIANT: Record<string, number> = { pasta: 1, taxi: 2, wine: 1, beer: 3 };

/** Interface glyphs on a 24 px grid, drawn here like the app's own (no icon font, no logos). */
const icon = {
  chevron: `<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  back: `<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  people: `<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="9" cy="8" r="3.4"/><path d="M2.8 19.5c.6-3.4 3.1-5.4 6.2-5.4s5.6 2 6.2 5.4"/><path d="M15.2 4.9a3.4 3.4 0 0 1 0 6.3M17.6 14.4c1.8.7 3.1 2.4 3.6 5.1"/></g></svg>`,
  close: `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>`,
  plus: `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>`,
  arrow: `<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M5 12h13M13 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  out: `<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M8 16L16 8M9.5 8H16v6.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  check: `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path pathLength="1" d="M5.5 12.5l4.2 4.2 8.8-9.4" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  copy: `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"><rect x="8.5" y="8.5" width="11" height="11" rx="2.6"/><path d="M15.5 5.6V5a1.5 1.5 0 0 0-1.5-1.5H6A2.5 2.5 0 0 0 3.5 6v8A1.5 1.5 0 0 0 5 15.5h.6"/></g></svg>`,
  key: `<svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="15" r="4.5"/><path d="M11.3 11.7L20 3M16.5 6.5l2.5 2.5M14 9l2 2"/></g></svg>`,
};

/** Two initials, like the app's avatars ("Phil" → "Ph"). */
const initials = (name: string) => name.slice(0, 2);

/** A figure whose digits roll into place, like the app's. Everything that isn't a digit stays put. */
function rolling(text: string) {
  let n = 0;
  return [...text]
    .map((c) => {
      if (!/\d/.test(c)) return `<span class="glyph">${esc(c)}</span>`;
      const strip = Array.from({ length: 10 }, (_, i) => `<span>${i}</span>`).join("");
      return `<span class="roll" style="--d:${c};--i:${n++}"><span class="strip">${strip}</span><span class="digit">${c}</span></span>`;
    })
    .join("");
}

function groupScreen(c: Copy) {
  const d = c.demo;
  const rows = d.rows
    .map(
      (r, i) => `<li style="--i:${i}">
        <img class="thing" src="${object(r.object, VARIANT[r.object])}" alt="" width="64" height="64" loading="eager" decoding="async" data-boop>
        <span class="words"><b>${esc(r.what)}</b><small>${esc(r.sub)}</small></span>
        <span class="right">${esc(r.amount)}</span>
      </li>`,
    )
    .join("");
  const label = `${d.group}: ${d.owedLabel} ${d.owed}, ${d.owedFrom}. ${d.rows.map((r) => `${r.what}, ${r.sub}`).join("; ")}.`;
  return `<div class="screen" role="img" aria-label="${esc(label)}">
    <div class="screen-inner" aria-hidden="true">
      <div class="s-top">${icon.back}${icon.people}</div>
      <p class="s-title">${esc(d.group)}</p>
      <p class="s-label">${esc(d.owedLabel)}</p>
      <p class="s-figure owed">${rolling(d.owed)}</p>
      <p class="s-sub">${esc(d.owedFrom)}</p>
      <div class="s-tabs"><span class="thumb"></span>${d.tabs.map((t, i) => `<span${i === 0 ? ' class="on"' : ""}>${esc(t)}</span>`).join("")}</div>
      <p class="s-day">${esc(d.today)}</p>
      <ul class="s-rows">${rows}</ul>
      <div class="s-dock"><span class="s-button">${icon.plus}${esc(d.add)}</span></div>
    </div>
  </div>`;
}

function trayHead(title: string) {
  return `<div class="t-head"><b>${esc(title)}</b><span class="t-close">${icon.close}</span></div>`;
}

function newGroupMini(c: Copy) {
  const g = c.how.newGroup;
  return `<div class="mini mini-new" role="img" aria-label="${esc(`${g.title}: ${g.whatValue}. ${g.name}: ${g.nameValue}. ${g.currency}: ${g.currencyValue}. ${g.button}.`)}">
    <div class="tray" aria-hidden="true">
      ${trayHead(g.title)}
      <p class="t-big"><span class="typed" data-type="${esc(g.whatValue)}">${esc(g.whatValue)}</span><i class="caret"></i></p>
      <div class="t-list">
        <div><b>${esc(g.name)}</b><span>${esc(g.nameValue)}</span></div>
        <div><b>${esc(g.currency)}</b><span class="quiet">${esc(g.currencyValue)}${icon.chevron}</span></div>
      </div>
      <span class="t-button">${esc(g.button)}</span>
    </div>
  </div>`;
}

function inviteMini(c: Copy) {
  const v = c.how.invite;
  const people = [c.demo.you, ...c.demo.people];
  return `<div class="mini mini-invite" role="img" aria-label="${esc(`${v.message}. ${v.link}. ${v.lead} ${c.demo.group}. ${v.button}.`)}">
    <div class="bubble" aria-hidden="true"><p>${esc(v.message)}</p><span class="bubble-link">${esc(v.link)}</span></div>
    <div class="tray join" aria-hidden="true">
      <small class="j-lead">${esc(v.lead)}</small>
      <b class="j-title">${esc(c.demo.group)}</b>
      <small class="j-meta">${esc(v.meta)}</small>
      <div class="crowd">${people.map((p, i) => `<span class="avatar${i ? " dashed" : ""}">${esc(initials(p))}</span>`).join("")}</div>
      <div class="t-list"><div><b>${esc(v.name)}</b><span>${esc(v.nameValue)}</span></div></div>
      <span class="t-button">${esc(v.button)}</span>
    </div>
  </div>`;
}

function settleMini(c: Copy) {
  const s = c.how.settle;
  const people = [c.demo.you, ...c.demo.people];
  return `<div class="mini mini-settle" data-settle role="img" aria-label="${esc(`${s.title}: ${s.lines.map((l) => `${l.text} ${l.amount}`).join(", ")}. ${s.done}.`)}">
    <div class="tray" aria-hidden="true">
      ${trayHead(s.title)}
      <ul class="pays">${s.lines
        .map(
          (l, i) => `<li style="--i:${i}"><span class="avatar">${esc(initials(l.from))}</span><span class="words"><b>${esc(l.text)}</b><small><span class="amount">${esc(l.amount)}</span><span class="paid">${esc(s.paid)} ${esc(l.amount)}</span></small></span><span class="tick">${icon.check}</span></li>`,
        )
        .join("")}</ul>
      <div class="settled">
        <img class="settled-thing" src="${object("beer", VARIANT.beer)}" alt="" width="104" height="104" loading="lazy" decoding="async" data-boop>
        <b class="settled-words">${esc(s.done)}</b>
        <div class="crowd hop">${people.map((p, i) => `<span class="avatar" style="--i:${i}">${esc(initials(p))}</span>`).join("")}</div>
      </div>
    </div>
  </div>`;
}

function cliLines(c: Copy) {
  const cli = c.open.items.find((i) => i.key === "cli")!;
  return ("lines" in cli ? cli.lines : []).map((l) => fill(l, { cmd: SITE.cli.alias }));
}

/** "Soon" beside a heading about the install line, until the formula is published (SITE.cli.ready). */
function soon(c: Copy) {
  const cli = c.open.items.find((i) => i.key === "cli")!;
  return SITE.cli.ready || !("soon" in cli) ? "" : ` <span class="soon">${esc(cli.soon)}</span>`;
}

/** Under the install line: what to type once it's there ("Then ocs (or costsplit)."). */
function then(c: Copy) {
  const cli = c.open.items.find((i) => i.key === "cli")!;
  if (!("then" in cli)) return "";
  return `<p class="then">${fill(esc(cli.then), { command: `<code>${SITE.cli.command}</code>`, alias: `<code>${SITE.cli.alias}</code>` })}</p>`;
}

/** The install line, with its copy button (on a phone the button is how it's copied; with a mouse it can be selected too). On a narrow phone it may break after a "/" (<wbr>), never inside a name. */
function brew(c: Copy) {
  const cli = c.open.items.find((i) => i.key === "cli")!;
  const words = cli as Extract<typeof cli, { copy: string }>;
  return `<div class="brew">
    <code><span class="prompt" aria-hidden="true">$</span><span class="brew-line">${esc(SITE.cli.install).replace(/\//g, "/<wbr>")}</span></code>
    <button type="button" class="copy" data-copy="${esc(SITE.cli.install)}" data-done="${esc(words.copied)}" aria-label="${esc(words.copy)}">${icon.copy}<span>${esc(words.copy)}</span></button>
  </div>`;
}

function openTile(c: Copy, item: Copy["open"]["items"][number], n: number) {
  const art: Record<string, string> = {
    accounts: `<div class="tile-art key">${icon.key}<span class="hash">sha256(<i>key</i>)</span></div>`,
    protocol: `<pre class="tile-art op" aria-hidden="true"><code>{ <b>"kind"</b>: "expense.add",
  <b>"body"</b>: { "description": "Dinner",
    "amount": 9000, "payer": "…",
    "owed": { … } } }</code></pre>`,
    source: `<div class="tile-art mit" aria-hidden="true">MIT</div>`,
    cli: `<pre class="tile-art term" aria-hidden="true"><code>${cliLines(c)
      .map((l) => `<span><i>$</i> ${esc(l)}</span>`)
      .join("\n")}</code></pre>`,
  };
  const href: Record<string, string> = { protocol: SITE.protocol, source: SITE.repo };
  const link = "link" in item && href[item.key] ? `<a class="more" href="${href[item.key]}">${esc(item.link)}${icon.out}</a>` : "";
  const extra = item.key === "cli" ? `${brew(c)}${then(c)}` : "";
  return `<li class="tile tile-${item.key}" data-reveal style="--i:${n}">
    ${art[item.key] ?? ""}
    <h3>${esc(item.title)}${item.key === "cli" ? soon(c) : ""}</h3>
    <p>${esc(item.text)}</p>
    ${extra}${link}
  </li>`;
}

/**
 * The Ko-fi pill (as on opendisplay.app): the sentence, the call, then Ko-fi's cup, one line, down to "Support the
 * project", whose button then goes on to Ko-fi. Inline right after the hero; main.ts copies it into the toast, so
 * the two always match. Narrower screens get a shorter sentence rather than a wrap (styles.css).
 */
function kofiPill(c: Copy) {
  const n = c.nudge;
  return `<a class="kofi-pill support-nudge" href="#support" data-toast="${esc(n.toast)}">
      <span class="kofi-pill-text"><span class="kofi-pill-long">${esc(n.text)}</span><span class="kofi-pill-short">${esc(n.short)}</span></span>
      <span class="kofi-pill-cta">${esc(n.cta)}</span>
      <span class="kofi-pill-cup kofi-mark">${kofiCup()}</span>
    </a>`;
}

function support(c: Copy, costs: readonly (readonly [string, string])[]) {
  const s = c.support;
  const list = costs.length
    ? `<p>${esc(s.costsIntro)}</p><ul class="costs">${costs.map(([amount, what]) => `<li><b>${esc(amount)}</b> ${esc(what)}</li>`).join("")}</ul><p>${esc(s.costsAfter)}</p>`
    : `<p>${esc(s.costsIntro)} ${esc(s.costsPlain)}</p>`;
  return `<section class="support" id="support" aria-labelledby="support-title" data-reveal>
    <div class="support-inner">
      <h2 id="support-title" tabindex="-1">${esc(s.title)}</h2>
      <p class="hook">${esc(s.hook)}</p>
      <p>${esc(s.who)}</p>
      ${list}
      <p>${esc(s.why)} ${esc(s.thanks)}</p>
      <a class="button support-button" href="${SITE.kofi}"><span>${esc(s.button)}</span>${kofiWordmark("support-wordmark")}</a>
    </div>
  </section>`;
}

/**
 * Set before the first paint, so the first frame is already the right one (nothing shows and then hides; nothing
 * restyles once the script has run). They come before the stylesheet, as plain inline scripts:
 *
 * - data-ready: the hero's arrival and the rise into view are keyed now, not a frame after the first paint (which
 *   showed the hero, hid it, then let it rise). Only for those who haven't asked for less motion. If main.ts hasn't
 *   run 4 s later (it failed to load), it's lifted again, and everything simply shows.
 * - data-guide: the install guide starts on the visitor's own phone (Android), so the tab and its steps are right
 *   in the first frame instead of switching after.
 * - data-cta-here: the page starts at its top, where the hero's "Open the app" is on screen, so the bar's waits.
 *   The script at the end of the page (barSync) corrects it from the first frame if the page opens scrolled.
 * - data-settling: nothing transitions until the page has painted with its stylesheet (styles.css), so whatever
 *   the browser styled before the stylesheet arrived takes its look at once, not as a fade. barSync lifts it two
 *   frames after it ran.
 */
const FIRST_PAINT = `<script>(function(){var r=document.documentElement;if(!matchMedia("(prefers-reduced-motion: reduce)").matches){r.setAttribute("data-ready","");setTimeout(function(){if(!r.hasAttribute("data-main"))r.removeAttribute("data-ready")},4000)}if(/Android/i.test(navigator.userAgent))r.setAttribute("data-guide","android");r.setAttribute("data-cta-here","");r.setAttribute("data-settling","")})()</script>`;

/**
 * At the end of the page: the bar follows the scroll from the very first frame, not once main.ts has loaded. The
 * page may open scrolled (a reload mid-page, a #link), and a restored scroll fires "scroll" before it paints, so
 * the bar's material and its "Open the app" (once the hero's has gone) are right in every frame. Until the page
 * has loaded they switch without transitions (html:not([data-live]), styles.css), so an opening position never
 * plays as motion.
 */
const barSync = `<script>(function(){var r=document.documentElement;function sync(){var cta=document.querySelector(".hero .actions");r.toggleAttribute("data-scrolled",scrollY>8);if(cta)r.toggleAttribute("data-cta-here",cta.getBoundingClientRect().bottom>0)}sync();addEventListener("scroll",sync,{passive:true});addEventListener("resize",sync);requestAnimationFrame(function(){requestAnimationFrame(function(){r.removeAttribute("data-settling")})});addEventListener("load",function(){requestAnimationFrame(function(){requestAnimationFrame(function(){sync();r.setAttribute("data-live","")})})})})()</script>`;

/** What search engines read about the site: its name (Google shows it above the result). */
const structured = (c: Copy) =>
  `<script type="application/ld+json">${JSON.stringify({
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: "Open Cost Split",
    alternateName: ["OpenCostSplit", "opencostsplit.app"],
    url: `${SITE.url}/`,
    inLanguage: c.lang,
    description: c.meta.description,
  }).replace(/</g, "\\u003c")}</script>`;

/** The head every page shares: words, colours, icons, link previews, the analytics tag. */
export function head(c: Copy, { path, analytics, ogImage }: { path: string; analytics: boolean; ogImage: string }) {
  return `<meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
    <meta name="color-scheme" content="light dark" />
    <style>html{background:#fff}@media (prefers-color-scheme:dark){html{background:#000}}</style>
    ${FIRST_PAINT}
    <link rel="preload" href="../node_modules/@fontsource-variable/bricolage-grotesque/files/bricolage-grotesque-latin-wght-normal.woff2" as="font" type="font/woff2" crossorigin />
    <meta name="theme-color" media="(prefers-color-scheme: light)" content="#ffffff" />
    <meta name="theme-color" media="(prefers-color-scheme: dark)" content="#000000" />
    <title>${esc(c.meta.title)}</title>
    <meta name="description" content="${esc(c.meta.description)}" />
    <link rel="canonical" href="${SITE.url}${path}" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="Open Cost Split" />
    <meta property="og:title" content="${esc(c.meta.title)}" />
    <meta property="og:description" content="${esc(c.meta.description)}" />
    <meta property="og:url" content="${SITE.url}${path}" />
    <meta property="og:image" content="${ogImage}" />
    <meta property="og:image:type" content="image/jpeg" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta property="og:image:alt" content="${esc(c.meta.ogAlt)}" />
    <meta property="og:locale" content="${c.lang === "en" ? "en_US" : c.lang}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${esc(c.meta.title)}" />
    <meta name="twitter:description" content="${esc(c.meta.description)}" />
    <meta name="twitter:image" content="${ogImage}" />
    <meta name="twitter:image:alt" content="${esc(c.meta.ogAlt)}" />
    <link rel="icon" type="image/png" sizes="64x64" href="../public/icons/basque/favicon.png" />
    <link rel="apple-touch-icon" href="../public/icons/basque/apple-touch-icon.png" />
    ${structured(c)}
    ${analytics ? SITE.analytics : ""}`;
}

export function page(c: Copy, costs: readonly (readonly [string, string])[]) {
  const steps = [newGroupMini(c), inviteMini(c), settleMini(c)];
  return `
  <a class="skip" href="#main">${esc(c.nav.skip)}</a>
  <header class="bar">
    <a class="wordmark" href="/" aria-label="${esc(c.nav.home)}"><img src="../public/icons/basque/app.png" alt="" width="32" height="32">Open Cost Split</a>
    <nav>
      <a class="nav-link" href="#support">${esc(c.nav.support)}</a>
      <a class="nav-link" href="${SITE.protocol}">${esc(c.nav.protocol)}</a>
      <a class="nav-link" href="${SITE.repo}">${esc(c.nav.github)}</a>
      <a class="button small" href="${SITE.app}">${esc(c.nav.openApp)}</a>
    </nav>
  </header>

  <main id="main">
    <section class="hero" aria-labelledby="hero-title">
      <div class="hero-text">
        <h1 id="hero-title">${c.hero.lines.map((l, i) => `<span class="line" style="--i:${i}">${esc(l)}</span>`).join("")}</h1>
        <p class="lede">${esc(c.hero.lede)}</p>
        <div class="actions">
          <a class="button primary" href="${SITE.app}"><span>${esc(c.hero.cta)}</span>${icon.arrow}</a>
          <a class="button quiet" href="#how">${esc(c.hero.secondary)}</a>
        </div>
        <p class="note">${esc(c.hero.note)}</p>
      </div>
      <div class="hero-art">${groupScreen(c)}</div>
    </section>

    ${kofiPill(c)}

    <section class="how" id="how" aria-labelledby="how-title">
      <p class="kicker">${esc(c.how.kicker)}</p>
      <h2 id="how-title" tabindex="-1">${esc(c.how.title)}</h2>
      <ol class="steps">${c.how.steps
        .map(
          (s, i) => `<li class="step" data-reveal style="--i:${i}">
          <div class="step-art">${steps[i]}</div>
          <span class="step-n" aria-hidden="true">${i + 1}</span>
          <h3>${esc(s.title)}</h3>
          <p>${esc(s.text)}</p>
          ${i === 2 ? `<button type="button" class="replay" data-replay>${esc(c.how.settle.replay)}</button>` : ""}
        </li>`,
        )
        .join("")}</ol>
    </section>

    <section class="install" id="install" aria-labelledby="install-title">
      <div class="install-text">
        <p class="kicker">${esc(c.install.kicker)}</p>
        <h2 id="install-title">${esc(c.install.title)}</h2>
        <p>${esc(c.install.text)}</p>
        <div class="segmented" role="tablist" aria-label="${esc(c.install.kicker)}">
          <span class="seg-thumb" aria-hidden="true"></span>
          <button type="button" role="tab" id="tab-ios" aria-controls="guide" aria-selected="true" data-platform="ios">${esc(c.install.tabs.ios)}</button>
          <button type="button" role="tab" id="tab-android" aria-controls="guide" aria-selected="false" data-platform="android">${esc(c.install.tabs.android)}</button>
        </div>
        <p class="steps-line" data-for="ios">${esc(c.install.ios)}</p>
        <p class="steps-line" data-for="android" hidden>${esc(c.install.android)}</p>
        <a class="button primary" href="${SITE.app}"><span>${esc(c.install.open)}</span>${icon.arrow}</a>
        <div class="computer">
          <h3>${esc(c.install.computer)}</h3>
          <p>${esc(c.install.computerText)}${soon(c)}</p>
          ${brew(c)}
          ${then(c)}
        </div>
      </div>
      <div class="install-art" id="guide" role="tabpanel" aria-labelledby="tab-ios">
        <install-guide platform="ios" name="Open Cost Split" host="${SITE.appHost}" icon="../public/icons/basque/apple-touch-icon.png" lang="${c.lang}">${esc(c.install.fallback)}</install-guide>
      </div>
    </section>

    <section class="idea" id="idea" aria-labelledby="idea-title">
      <p class="kicker">${esc(c.idea.kicker)}</p>
      <h2 id="idea-title" data-reveal><span>${esc(c.idea.lead)}</span> <span class="punch">${esc(c.idea.punch)}</span></h2>
      <div class="idea-text" data-reveal>${c.idea.paragraphs.map((p) => `<p>${esc(p)}</p>`).join("")}</div>
      <p class="close" data-reveal>${esc(c.idea.close)}</p>
    </section>

    <section class="open" id="open" aria-labelledby="open-title">
      <p class="kicker">${esc(c.open.kicker)}</p>
      <h2 id="open-title">${esc(c.open.title)}</h2>
      <ul class="tiles">${c.open.items.map((item, n) => openTile(c, item, n)).join("")}</ul>
      <p class="hint">${esc(c.open.support)} <a href="#support">${esc(c.open.supportLink)}</a></p>
    </section>

    <section class="plain" id="plain" aria-labelledby="plain-title">
      <p class="kicker">${esc(c.plain.kicker)}</p>
      <h2 id="plain-title">${esc(c.plain.title)}</h2>
      <dl class="rows" data-reveal>${c.plain.items.map((r) => `<div><dt>${esc(r.title)}</dt><dd>${esc(r.text)}</dd></div>`).join("")}</dl>
    </section>


    ${support(c, costs)}

    <section class="end" aria-labelledby="end-title">
      <h2 id="end-title">${esc(c.end.title)}</h2>
      <a class="button primary big" href="${SITE.app}"><span>${esc(c.end.cta)}</span>${icon.arrow}</a>
    </section>
  </main>

  <footer class="foot">
    <a class="wordmark" href="/"><img src="../public/icons/basque/app.png" alt="" width="28" height="28">Open Cost Split</a>
    <ul>
      <li><a href="${SITE.app}">${esc(c.footer.app)}</a></li>
      <li><a href="${SITE.repo}">${esc(c.footer.github)}</a></li>
      <li><a href="${SITE.protocol}">${esc(c.footer.protocol)}</a></li>
      <li><a href="${SITE.spec}">${esc(c.footer.spec)}</a></li>
      <li><a href="${SITE.license}">${esc(c.footer.license)}</a></li>
      <li><a href="${SITE.kofi}">${esc(c.footer.support)}</a></li>
    </ul>
    <p>${esc(c.footer.note)}</p>
  </footer>
  ${barSync}`;
}

/** The 404 page. A link to the app that landed here by mistake (/join/…, /transfer) is sent on to the app, secret and all, before anything else runs. */
export function notFound(c: Copy) {
  return `
  <main class="lost" id="main">
    <img src="../public/objects/v1/receipt--1.256.webp" alt="" width="104" height="104" data-boop>
    <h1>${esc(c.notFound.title)}</h1>
    <p data-lost-text>${esc(c.notFound.text)}</p>
    <div class="actions">
      <a class="button primary" href="${SITE.app}"><span>${esc(c.notFound.cta)}</span>${icon.arrow}</a>
      <a class="button quiet" href="/">${esc(c.notFound.home)}</a>
    </div>
  </main>`;
}
