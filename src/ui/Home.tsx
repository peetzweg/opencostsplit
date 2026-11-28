import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { createLocalSpace, lastName, openSpace, parseLink, peekSpace, type LocalSpace } from "@peetzweg/spaces-kit/client";
import { useSpaces } from "@peetzweg/spaces-kit/react";
import { isPresent } from "@peetzweg/spaces-kit/protocol";
import { APP_NAME } from "../../app.config";
import { money, rich, t } from "../i18n";
import { balances, currencyOf, groupReducer, isCurrency } from "../core/index.ts";
import { back, go } from "../router";
import { CurrencySelect, FormRow } from "./controls";
import { installLabel, InstallHint, InstallSteps } from "./install";
import { Screen, useSettled } from "./Screen";
import { Thing } from "./Thing";
import { haptic } from "./haptics";
import { GearIcon, PlusIcon } from "./icons";
import { setMyName } from "../identity/me";
import { SettingsTray } from "./Settings";
import { Tray, Trays } from "./tray";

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

/** What the list showed last time, so coming back to it shows the balances at once rather than a moment later. */
let lastSummaries: Record<string, Summary> = {};

/** How many shared groups the list keeps in sync while it's on screen. The rest show what this device last saw. */
const LIVE_ROWS = 20;

/**
 * Each group's headline. Read from this device's storage (`peekSpace`), so it's there at once and
 * offline; the newest shared groups are also opened, so a group that changed since it was last looked
 * at (or that has just arrived from another device, and was never opened here) shows its real balance.
 */
function useSummaries(spaces: LocalSpace[] | undefined) {
  const [summaries, setSummaries] = useState(lastSummaries);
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
      if (!stale) setSummaries((lastSummaries = Object.fromEntries(entries.filter((e) => e !== undefined))));
    };
    void read();
    // A client stores what it receives before it tells anyone, so reading storage again is enough.
    const later = () => {
      clearTimeout(timer);
      timer = setTimeout(() => void read(), 150);
    };
    const unsubscribe = (spaces ?? [])
      // Groups that only live here too: beside an open group (a wide window) the list stays on screen while that group changes.
      .filter((s) => !s.denied)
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

/**
 * Beside an open group, the list marks which one it is, and the mark slides from row to row the way the
 * highlight of the tabs does (the same curve and time: styles.css, `.groups-thumb`). It slides only when
 * another group is chosen. When it's the list that changed under it (a group added or gone, a new order,
 * a name that now takes two lines), it's put where its row is at once, as it is the first time it's drawn.
 */
function useCurrentMark(current: string | undefined, spaces: LocalSpace[] | undefined) {
  const list = useRef<HTMLUListElement>(null);
  const mark = useRef<HTMLSpanElement>(null);
  const placed = useRef<{ id?: string; top?: number; height?: number }>({});
  useLayoutEffect(() => {
    const [ul, el] = [list.current, mark.current];
    if (!ul || !el) return;
    const place = () => {
      const row = current ? ul.querySelector<HTMLElement>(`li[data-group="${CSS.escape(current)}"]`) : null;
      const was = placed.current;
      if (!row) {
        el.style.opacity = "0";
        placed.current = {};
        return;
      }
      // Where the row is laid out, to the fraction of a pixel, whatever is moving it for the moment (a new row rises into place).
      const [box, within] = [row.getBoundingClientRect(), ul.getBoundingClientRect()];
      const [top, height] = [box.top - within.top - new DOMMatrixReadOnly(getComputedStyle(row).transform).m42, box.height];
      if (was.id === current && was.top === top && was.height === height) return;
      const slide = was.id !== undefined && was.id !== current;
      if (!slide) el.style.transition = "none";
      el.style.transform = `translateY(${top}px)`;
      el.style.height = `${height}px`;
      el.style.opacity = "1";
      if (!slide) {
        // Taken in before the transition is given back, or it would run after all.
        void el.offsetHeight;
        el.style.transition = "";
      }
      placed.current = { id: current, top, height };
    };
    place();
    // The font arriving, the window changing width: rows change height without anything being rendered again.
    const observer = new ResizeObserver(place);
    observer.observe(ul);
    return () => observer.disconnect();
  }, [current, spaces]);
  return { list, mark };
}

export function Home({ settings = false, current }: { settings?: boolean; current?: string }) {
  const { spaces } = useSpaces();
  const summaries = useSummaries(spaces);
  const [tray, setTray] = useState<"new" | "paste" | "install" | undefined>(() => (new URLSearchParams(location.search).has("new") ? "new" : undefined));
  const settled = useSettled();
  const close = () => setTray(undefined);
  const empty = spaces?.length === 0;
  const { list, mark } = useCurrentMark(current, spaces);

  return (
    <Screen
      title={APP_NAME}
      subtitle={<p className="status">{t("home.tagline")}</p>}
      loading={!spaces}
      action={
        <button className="icon-button" aria-label={t("home.settings")} onClick={() => go("/settings")}>
          <GearIcon />
        </button>
      }
    >
      {empty && (
        <section className="empty">
          <Thing id="pizza" size={96} />
          <h2>{t("home.empty.title")}</h2>
          <p>{t("home.empty.text")}</p>
          <button className="button primary" onClick={() => setTray("new")}>
            {t("home.newGroup")}
          </button>
          <button className="text-button" onClick={() => setTray("paste")}>
            {t("home.haveLink")}
          </button>
        </section>
      )}
      {spaces && !empty && (
        <div className="groups-wrap">
          {current && <span className="groups-thumb" ref={mark} aria-hidden="true" />}
          <ul className="groups" data-settled={settled} ref={list}>
            {spaces.map((s) => {
              const sum = summaries[s.id];
              const currency = currencyOf(s.info);
              return (
                <li key={s.id} data-group={s.id}>
                  <a
                    className="group-row"
                    href={`/g/${s.id}`}
                    aria-current={s.id === current ? "page" : undefined}
                    onClick={(e) => {
                      e.preventDefault();
                      go(`/g/${s.id}`);
                    }}
                  >
                    <div className="group-name">
                      <span className="fly-name">{s.title || t("group.untitled")}</span>
                    </div>
                    <div className="group-line">
                      {s.denied
                        ? t(s.denied === "replaced" ? "home.row.signedOut" : "home.row.denied")
                        : s.viewToken
                          ? t("home.row.view")
                          : !sum
                            ? "\u00a0"
                            : sum.mine === 0
                              ? t(sum.expenses ? "home.row.settled" : "home.row.nothing")
                              : rich(sum.mine > 0 ? "home.row.owed" : "home.row.owe", { amount: money(Math.abs(sum.mine), currency), b: (chunks) => <b className="amount">{chunks}</b> })}
                    </div>
                  </a>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      {/* Opening a group is what this screen is for. A new one is a quiet button under them: there when it's wanted. */}
      {spaces && !empty && (
        <button className="button new-group" onClick={() => setTray("new")}>
          <PlusIcon size={18} /> {t("home.newGroup")}
        </button>
      )}
      {spaces && !empty && <InstallHint onOpen={() => setTray("install")} />}
      <Trays>
        {tray === "new" && <NewGroup key="new" onClose={close} />}
        {tray === "paste" && (
          <Tray key="paste" title={t("paste.title")} onClose={close}>
            <PasteLink onDone={close} />
          </Tray>
        )}
        {tray === "install" && (
          <Tray key="install" title={installLabel()} onClose={close}>
            <InstallSteps />
          </Tray>
        )}
        {settings && <SettingsTray key="settings" onClose={() => back("/")} />}
      </Trays>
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
    // On this device only. Nothing reaches the server until the group is shared.
    const space = await createLocalSpace(title.trim().slice(0, 120), { info: { currency }, name: name.trim() });
    // The name you gave is your name in the groups you already have, too.
    void setMyName(name);
    haptic();
    onClose();
    go(`/g/${space.id}`, { replace: new URLSearchParams(location.search).has("new") });
  }
  return (
    <Tray title={t("home.newGroup")} onClose={onClose}>
      <form onSubmit={(e) => void create(e)} className="stack">
        <input className="title-input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t("newGroup.placeholder")} aria-label={t("newGroup.what")} maxLength={120} data-autofocus enterKeyHint="next" />
        <ul className="list">
          <FormRow label={t("field.yourName")}>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder={t("field.namePlaceholder")} maxLength={40} autoComplete="given-name" enterKeyHint="done" />
          </FormRow>
          <FormRow label={t("field.currency")}>
            <CurrencySelect value={currency} onChange={setCurrency} />
          </FormRow>
        </ul>
        <button className="button primary big" disabled={!title.trim() || !name.trim()}>
          {t("newGroup.create")}
        </button>
      </form>
    </Tray>
  );
}

/**
 * Links open in the browser, and on iOS the installed app keeps its own storage: someone who was sent
 * an invite needs a way to bring it in here. The inside of a tray.
 */
export function PasteLink({ onDone }: { onDone: () => void }) {
  const [text, setText] = useState("");
  const [error, setError] = useState<string>();
  function open(value: string) {
    const link = parseLink(value);
    if (!link) return setError(t("paste.notLink"));
    const url = new URL(value.trim(), location.origin);
    onDone();
    go(url.pathname + url.hash);
  }
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        open(text);
      }}
    >
      <input className="field-input" value={text} onChange={(e) => (setText(e.target.value), setError(undefined))} placeholder={t("paste.placeholder")} aria-label={t("paste.label")} data-autofocus autoCapitalize="off" autoCorrect="off" spellCheck={false} inputMode="url" />
      {error && <p className="error-text">{error}</p>}
      <div className="row">
        {typeof navigator.clipboard?.readText === "function" && (
          <button type="button" className="button grow" onClick={() => void navigator.clipboard.readText().then((t) => (setText(t), open(t)), () => setError(t("paste.clipboard")))}>
            {t("paste.paste")}
          </button>
        )}
        <button className="button primary grow" disabled={!text.trim()}>
          {t("paste.open")}
        </button>
      </div>
    </form>
  );
}
