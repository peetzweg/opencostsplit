/**
 * Every word on the landing page, in English. A new language is a copy of this file (de.ts, es.ts) with the
 * same keys, added to copy/index.ts and SITE.languages; the page is built once per language.
 *
 * Words people see in the drawn screens (names, amounts, "Add expense") are here too, so a German page shows
 * a German app. Keep them what the app really says (src/i18n/en.ts).
 *
 * Every claim must be true of the code today. Before changing one, read the "Claims" table in ../README.md.
 */

/**
 * What Open Cost Split costs, shown in "Support the project" (the owner's figures, 2026-12-01). The server's
 * cost grows with use, so it says "for now". Update it here when it changes.
 */
export const COSTS: readonly (readonly [amount: string, forWhat: string])[] = [
  ["$15 a year", "for the domain"],
  ["$5 a month", "for the server at Cloudflare, for now: it grows as more groups use it"],
];

export const en = {
  lang: "en",
  dir: "ltr",

  meta: {
    title: "Open Cost Split · Split costs on an open protocol",
    description:
      "Split costs with friends: who paid, who owes whom, and the fewest payments to settle up. No accounts, works offline, and built on an open protocol anyone can write a client for.",
    ogAlt: "The Open Cost Split icon and the words Who paid, who owes whom, beside a phone showing a group, Lisbon trip: you're owed €41.67 from 2 people",
  },

  nav: {
    skip: "Skip to the page",
    home: "Open Cost Split, home",
    protocol: "Protocol",
    github: "GitHub",
    openApp: "Open the app",
    /** The bar's link to "Support the project", on wide screens (on a phone the Ko-fi pill and its toast carry it). */
    support: "Support",
  },

  hero: {
    lines: ["Split costs.", "Open protocol.", "No accounts."],
    lede: "Who paid, who owes whom, and the fewest payments to settle up. For trips, flats and dinners, with whoever was there.",
    cta: "Open the app",
    secondary: "How it works",
    note: "Free. In your browser, or on your Home Screen.",
  },

  /**
   * The Ko-fi pill right after the hero, and the toast that brings it back once it has scrolled away, down to
   * "Support the project" (as on opendisplay.app). One line: `short` under 420 px, no sentence under 360 px.
   */
  nudge: {
    text: "Free, and built by one person.",
    short: "Built by one person.",
    cta: "Buy Me a Coffee",
    /** The toast's name for screen readers, with how to hide it (it has no close button). */
    toast: "Support Open Cost Split (swipe down or press Escape to hide)",
  },

  /** The drawn app. What the app itself says, with a made-up group. */
  demo: {
    group: "Lisbon trip",
    owedLabel: "You're owed",
    owed: "+€41.67",
    owedFrom: "from 2 people",
    tabs: ["Expenses", "Balances", "Activity"],
    today: "Today",
    rows: [
      { object: "pasta", what: "Dinner", sub: "You paid €90.00", amount: "+€60.00" },
      { object: "taxi", what: "Taxi", sub: "Anna paid €25.00", amount: "−€8.33" },
      { object: "wine", what: "Wine", sub: "Bob paid €30.00", amount: "−€10.00" },
    ],
    add: "Add expense",
    you: "Phil",
    people: ["Anna", "Bob"],
  },

  how: {
    kicker: "How it works",
    title: "Three steps, then it's just there.",
    steps: [
      {
        title: "Make a group",
        text: "Name it and say who you are. It starts on your device and works offline; nothing is sent anywhere until you share it.",
      },
      {
        title: "Send the link",
        text: "Friends open it and pick their name. No sign-up, no password, no app store. One person, a whole group chat, or view only.",
      },
      {
        title: "Add what you paid, then settle",
        text: "Type the amount and what it was for. Everyone sees who owes whom, and the fewest payments that square it, to the cent.",
      },
    ],
    /** Step 1's drawn tray. */
    newGroup: { title: "New group", what: "What's it for?", whatValue: "Lisbon trip", name: "Your name", nameValue: "Phil", currency: "Currency", currencyValue: "EUR · Euro", button: "Create group" },
    /** Step 2: the message a friend gets, then the app's join screen. */
    invite: {
      message: "Anna, join “Lisbon trip” on Open Cost Split",
      link: "app.opencostsplit.app/join/…",
      lead: "Phil invited you to",
      meta: "3 people · EUR",
      name: "Your name",
      nameValue: "Anna",
      button: "Join group",
    },
    /** Step 3: the settle-up tray, which ends in the app's one big moment. */
    settle: {
      title: "Settle up",
      lines: [
        { from: "Anna", text: "Anna pays you", amount: "€23.33" },
        { from: "Bob", text: "Bob pays you", amount: "€18.34" },
      ],
      paid: "Paid",
      done: "All settled",
      replay: "Play it again",
    },
  },

  open: {
    kicker: "Open",
    title: "Open, in four ways.",
    items: [
      {
        key: "accounts",
        title: "No accounts",
        text: "You join with a name. Your device makes its own key, and the server keeps only a fingerprint of it. No email, no phone number, no password, ever.",
      },
      {
        key: "protocol",
        title: "An open protocol",
        text: "Groups speak spaces.v1: plain JSON over HTTPS and one WebSocket, written down for any language. Build a web frontend of your own, a bot for your group chat or a script, and open the same groups.",
        link: "Read the protocol",
      },
      {
        key: "source",
        title: "Open source",
        text: "The app, its rules and the CLI are on GitHub under the MIT licence. Read how a cent is divided; it's the same code the server runs.",
        link: "See the code",
      },
      {
        key: "cli",
        title: "A CLI, too",
        text: "The same groups from a terminal: add an expense, see who owes whom, export a CSV.",
        soon: "Soon",
        copy: "Copy",
        copied: "Copied",
        /** {cmd} is the alias (`ocs`). A group is named by its title (or the start of its id), as in cli/index.ts. */
        lines: ["{cmd} link '<link from the app>'", "{cmd} add 'Lisbon trip' 42.50 Dinner", "{cmd} settle 'Lisbon trip'"],
        /** Under the install line, here and in "On a computer". */
        then: "Then {alias} (or {command}).",
      },
    ],
    support: "It's free. If you'd like to keep it that way, you can chip in.",
    supportLink: "Support the project",
  },

  plain: {
    kicker: "Plainly",
    title: "What lives where.",
    items: [
      { title: "On your device", text: "Your groups and your keys. Everything works offline, and changes go out when there's a connection." },
      {
        title: "On the server",
        text: "Each group's history: names, amounts, what for. The server reads it to check that every change adds up, so it isn't end-to-end encrypted. Without the group's link or a member's key, nobody gets in.",
      },
      { title: "Unused groups", text: "A shared group that nobody joins and nobody adds anything to is removed after 30 days. The app says when, while there's time to keep it." },
      { title: "In the link", text: "The secret sits after the #, so it never ends up in a server's logs." },
      { title: "Yours to take", text: "Export any group as a CSV, any time." },
      { title: "Counting", text: "The app has no analytics and sets no cookies. This page counts visits, without cookies." },
    ],
  },

  install: {
    kicker: "Install",
    title: "On your Home Screen.",
    text: "Open the app in your phone's browser and add it to your Home Screen. It opens full screen, and keeps your groups even when the browser would forget a site.",
    tabs: { ios: "iPhone", android: "Android" },
    ios: "In Safari: ••• then Share, then Add to Home Screen.",
    android: "In Chrome: ⋮ then Add to Home screen, then Install.",
    fallback: "In your browser's menu, choose “Add to Home Screen”.",
    open: "Open the app",
    computer: "On a computer",
    computerText: "Install it from Chrome or Edge, or keep it as a tab. Or the terminal:",
  },

  idea: {
    kicker: "The idea",
    lead: "Most split apps are the same ledger in a different coat of paint.",
    punch: "So we published the ledger.",
    paragraphs: [
      "What a group is, what an expense is, how a cent is divided and how a client talks to the server: written down, so anyone can build on it and open the same groups.",
      "No accounts, ever. A link brings you in, and your device proves the rest.",
      "Records, not money. Open Cost Split writes down who owes whom. It never moves a cent.",
    ],
    close: "Publish the ledger, not the look.",
  },

  support: {
    kicker: "Support",
    title: "Support the project",
    hook: "If Open Cost Split saved you a spreadsheet, or an awkward talk about money, consider buying me a coffee.",
    who: "Open Cost Split is a one-person labour of love, built and kept running by me, Philip. It's not a company. It's just me.",
    costsIntro: "It's free, open source, and paid for out of my own pocket. The fixed costs are modest but real:",
    /** Used when COSTS is empty: the costs, without amounts. */
    costsPlain: "the domain, Cloudflare's servers (which cost more the more groups there are), and a lot of evenings and weekends.",
    costsAfter: "On top of that go a lot of unpaid evenings and weekends, and a lot of love.",
    why: "Support on Ko-fi keeps it running and free for everyone, including the people who can't chip in.",
    thanks: "Thank you.",
    /** Followed by Ko-fi's wordmark (named "Ko-fi"), so the button reads "Support on Ko-fi". */
    button: "Support on",
  },

  end: {
    title: "Split the next one.",
    cta: "Open the app",
  },

  footer: {
    app: "Open the app",
    github: "GitHub",
    protocol: "Protocol (spaces.v1)",
    spec: "Cost-split spec",
    license: "MIT licence",
    support: "Support on Ko-fi",
    note: "Records who owes whom. Never moves money.",
  },

  notFound: {
    title: "Nothing here.",
    text: "This page doesn't exist. The app lives at its own address.",
    cta: "Open the app",
    home: "Home",
    forwarding: "Taking you to the app…",
  },
} as const;

export type Copy = typeof en;
