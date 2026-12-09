/**
 * Everything about the landing page that isn't words: where things live, and what's true yet. The words are
 * in copy/<lang>.ts. Change a domain, a repo or a status here and every page follows.
 */
export const SITE = {
  /** The landing page itself: canonical, og:url and the preview picture's address. */
  url: "https://opencostsplit.app",
  /** The app. Every "Open the app" and install link goes here. */
  app: "https://app.opencostsplit.app",
  /** The address as a browser shows it, for the drawn install guides. */
  appHost: "app.opencostsplit.app",
  /** The public repo the app, its CLI and this page live in. */
  repo: "https://github.com/peetzweg/opencostsplit",
  /** The wire protocol (spaces.v1) and the cost-split spec. Link only what is live. */
  protocol: "https://github.com/peetzweg/opencostsplit/blob/main/docs/protocol.md",
  spec: "https://github.com/peetzweg/opencostsplit/blob/main/docs/spec.md",
  license: "https://github.com/peetzweg/opencostsplit/blob/main/LICENSE",
  /**
   * Where support goes: the Support section's button and the footer. A plain link in the site's own style: no Ko-fi
   * widget or script. Ko-fi's own marks (src/kofi/marks.ts, the drawing opendisplay.app uses) are drawn inline,
   * unaltered, at their own proportions.
   */
  kofi: "https://ko-fi.com/peetzweg",
  /**
   * The CLI's install line and its commands. The formula is in the owner's own tap (github.com/peetzweg/homebrew-tap)
   * until homebrew-core takes it. `ready: false` puts a quiet "Soon" by the install line until `brew install`
   * really works; then set it to true.
   */
  cli: {
    ready: true,
    install: "brew install peetzweg/tap/opencostsplit",
    command: "costsplit",
    alias: "ocs",
  },
  /** The owner's own Plausible: cookieless, counts visits. Exactly as given; never on an address that carries a secret (404.html). */
  analytics: '<script defer data-domain="opencostsplit.app" src="https://analytics.466920160.xyz/js/script.js"></script>',
  /** The languages there are pages for. The first is the default, at /; others at /<lang>/ once their copy exists. */
  languages: ["en"] as const,
} as const;

export type Language = (typeof SITE.languages)[number];
