import { useEffect, useState, type FormEvent } from "react";
import { createLocalSpace, lastName, openSpace, parseLink, peekSpace, type LocalSpace } from "@peetzweg/spaces-kit/client";
import { useSpaces } from "@peetzweg/spaces-kit/react";
import { isPresent } from "@peetzweg/spaces-kit/protocol";
import { APP_NAME, APP_TAGLINE } from "../../app.config";
import { balances, currencyOf, formatMoney, groupReducer, isCurrency } from "../core/index.ts";
import { dismissOfflineReady, usePwa } from "../pwa";
import { go } from "../router";
import { Amount, ChevronIcon, CurrencySelect, Field, GearIcon, InstallHint, PlusIcon, Screen, Sheet } from "./bits";

/** The currency people around here most likely use, from the browser's region. */
function localCurrency(): string {
  const region = (() => {
    try {
      return new Intl.Locale(navigator.language).maximize().region;
    } catch {
      return undefined;
    }
  })();
  const byRegion: Record<string, string> = { US: "USD", GB: "GBP", CH: "CHF", JP: "JPY", SE: "SEK", NO: "NOK", DK: "DKK", PL: "PLN", CZ: "CZK", HU: "HUF", CA: "CAD", AU: "AUD", NZ: "NZD", TR: "TRY", TH: "THB", IN: "INR", KR: "KRW", CN: "CNY", MX: "MXN", BR: "BRL" };
  return (region && byRegion[region]) || "EUR";
}

interface Summary {
  people: number;
  mine: number;
  expenses: number;
}

/** How many shared groups the list keeps in sync while it's on screen. The rest show what this device last saw. */
const LIVE_ROWS = 20;

/**
 * Each group's headline. Read from this device's storage (`peekSpace`), so it's there at once and
 * offline; the newest shared groups are also opened, so a group that changed since it was last looked
 * at (or that has just arrived from another device, and was never opened here) shows its real balance.
 */
function useSummaries(spaces: LocalSpace[] | undefined) {
  const [summaries, setSummaries] = useState<Record<string, Summary>>({});
  useEffect(() => {
    let stale = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const read = async () => {
      const entries = await Promise.all(
        (spaces ?? []).map(async (s) => {
          const peek = await peekSpace(s.id, groupReducer);
          if (!peek) return undefined;
          return [s.id, { people: peek.members.filter(isPresent).length, mine: (s.me && balances(peek.state).get(s.me)) || 0, expenses: peek.state.expenses.length }] as const;
        }),
      );
      if (!stale) setSummaries(Object.fromEntries(entries.filter((e) => e !== undefined)));
    };
    void read();
    // A client stores what it receives before it tells anyone, so reading storage again is enough.
    const later = () => {
      clearTimeout(timer);
      timer = setTimeout(() => void read(), 150);
    };
    const unsubscribe = (spaces ?? [])
      .filter((s) => s.shared && !s.denied)
      .slice(0, LIVE_ROWS)
      .map((s) => openSpace(s.id, groupReducer).subscribe(later));
    const onVisible = () => document.visibilityState === "visible" && void read();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stale = true;
      clearTimeout(timer);
      for (const fn of unsubscribe) fn();
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [spaces]);
  return summaries;
}

export function Home() {
  const { spaces } = useSpaces();
  const summaries = useSummaries(spaces);
  const [creating, setCreating] = useState(() => new URLSearchParams(location.search).has("new"));
  const [pasting, setPasting] = useState(false);
  const offlineReady = usePwa((s) => s.offlineReady);

  return (
    <Screen
      title={APP_NAME}
      action={
        <button className="round" aria-label="Settings" onClick={() => go("/settings")}>
          <GearIcon />
        </button>
      }
      footer={
        <button className="primary big" onClick={() => setCreating(true)}>
          <PlusIcon /> New group
        </button>
      }
    >
      {offlineReady && (
        <p className="banner good" role="status">
          Ready to use offline.{" "}
          <button className="link" onClick={dismissOfflineReady}>
            OK
          </button>
        </p>
      )}
      {spaces && spaces.length === 0 && (
        <section className="empty">
          <img src="/favicon.svg" alt="" width={72} height={72} />
          <h2>{APP_TAGLINE}</h2>
          <p className="muted">
            Make a group for a trip, a flat or a dinner. Add what everyone paid, and {APP_NAME} works out who owes whom. Nobody needs an account: friends join with a link, and it all works offline.
          </p>
        </section>
      )}
      {spaces && spaces.length > 0 && (
        <ul className="list groups">
          {spaces.map((s) => {
            const sum = summaries[s.id];
            const currency = currencyOf(s.info);
            return (
              <li key={s.id}>
                <a
                  className="row-link"
                  href={`/g/${s.id}`}
                  onClick={(e) => {
                    e.preventDefault();
                    go(`/g/${s.id}`);
                  }}
                >
                  <div className="grow">
                    <div className="row-title">{s.title || "Untitled group"}</div>
                    <div className="muted small">
                      {s.denied ? "No access any more" : s.viewToken ? "View only" : !s.shared ? "On this device only" : sum ? `${sum.people} ${sum.people === 1 ? "person" : "people"}` : "Shared"}
                      {" · "}
                      {currency}
                    </div>
                  </div>
                  {sum && !s.viewToken && (
                    <div className="right">
                      {sum.mine === 0 ? (
                        <span className="muted small">{sum.expenses ? "settled up" : "no expenses"}</span>
                      ) : (
                        <>
                          <div className="muted small">{sum.mine > 0 ? "you're owed" : "you owe"}</div>
                          <Amount value={sum.mine} text={formatMoney(Math.abs(sum.mine), currency)} />
                        </>
                      )}
                    </div>
                  )}
                  <ChevronIcon />
                </a>
              </li>
            );
          })}
        </ul>
      )}
      <InstallHint />
      <p className="center">
        <button className="link" onClick={() => setPasting(true)}>
          Have an invite link? Paste it here
        </button>
      </p>
      {creating && <NewGroup onClose={() => setCreating(false)} />}
      {pasting && <PasteLink onClose={() => setPasting(false)} />}
    </Screen>
  );
}

function NewGroup({ onClose }: { onClose: () => void }) {
  const [title, setTitle] = useState("");
  const [name, setName] = useState(lastName.get);
  const [currency, setCurrency] = useState(() => {
    const last = localStorage.getItem("split.currency");
    return isCurrency(last) ? last : localCurrency();
  });
  async function create(e: FormEvent) {
    e.preventDefault();
    if (!title.trim() || !name.trim()) return;
    localStorage.setItem("split.currency", currency);
    lastName.set(name.trim());
    // On this device only. Nothing reaches the server until the group is shared.
    const space = await createLocalSpace(title.trim().slice(0, 120), { info: { currency }, name: name.trim() });
    onClose();
    go(`/g/${space.id}`, { replace: new URLSearchParams(location.search).has("new") });
  }
  return (
    <Sheet title="New group" onClose={onClose}>
      <form onSubmit={(e) => void create(e)} className="stack">
        <Field label="What's it for?">
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Lisbon trip, Flat, Dinner…" maxLength={120} autoFocus enterKeyHint="next" />
        </Field>
        <Field label="Currency" hint="One currency per group. Amounts aren't converted.">
          <CurrencySelect value={currency} onChange={setCurrency} />
        </Field>
        <Field label="Your name" hint="How the others will see you in this group.">
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Anna" maxLength={40} autoComplete="given-name" enterKeyHint="done" />
        </Field>
        <button className="primary big" disabled={!title.trim() || !name.trim()}>
          Create group
        </button>
      </form>
    </Sheet>
  );
}

/**
 * Links open in the browser, and on iOS the installed app keeps its own storage: someone who was sent
 * an invite needs a way to bring it in here.
 */
function PasteLink({ onClose }: { onClose: () => void }) {
  const [text, setText] = useState("");
  const [error, setError] = useState<string>();
  function open(value: string) {
    const link = parseLink(value);
    if (!link) return setError("That isn't an invite link. It looks like …/join/…#… or …/transfer#…");
    const url = new URL(value.trim(), location.origin);
    onClose();
    go(url.pathname + url.hash);
  }
  return (
    <Sheet title="Open a link" onClose={onClose}>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          open(text);
        }}
      >
        <Field label="Invite link, or a link from your other device" hint="On an iPhone, links open in Safari. To join in the installed app instead, copy the link and paste it here.">
          <input value={text} onChange={(e) => (setText(e.target.value), setError(undefined))} placeholder="https://…/join/…" autoFocus autoCapitalize="off" autoCorrect="off" spellCheck={false} inputMode="url" />
        </Field>
        {error && <p className="warn-text">{error}</p>}
        <div className="row">
          {typeof navigator.clipboard?.readText === "function" && (
            <button type="button" className="secondary grow" onClick={() => void navigator.clipboard.readText().then((t) => (setText(t), open(t)), () => setError("Couldn't read the clipboard. Paste the link into the field."))}>
              Paste
            </button>
          )}
          <button className="primary grow" disabled={!text.trim()}>
            Open
          </button>
        </div>
      </form>
    </Sheet>
  );
}
