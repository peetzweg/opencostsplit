import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { createLocalSpace, lastName, openSpace, peekSpace, type LocalSpace } from "@peetzweg/spaces-kit/client";
import { useSpaces } from "@peetzweg/spaces-kit/react";
import { APP_NAME } from "../../app.config";
import { money, t } from "../i18n";
import { currencyOf, groupReducer, isCurrency } from "../core/index.ts";
import { headlineOf, summaryOf, type Summary } from "../view/summary";
import { balanceOf } from "../view/balance";
import { readLocal, writeLocal } from "../platform/local";
import { back, go } from "../platform/router";
import { CurrencySelect, FormRow } from "./controls";
import { installLabel, InstallHint, InstallSteps } from "./install";
import { Screen, useSettled } from "./Screen";
import { Thing } from "./Thing";
import { haptic } from "../platform/haptics";
import { GearIcon, PlusIcon } from "./icons";
import { setMyName } from "../identity/me";
import { PasteLink } from "./PasteLink";
import { Later, later } from "./later";
import { Tray, Trays } from "./trays";

const SettingsTray = later(() => import("./Settings").then((m) => m.SettingsTray));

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

/** What the list showed last time, so coming back to it shows the balances at once rather than a moment later. */
let lastSummaries: Record<string, Summary> = {};

/** How many shared groups the list keeps in sync while it's on screen. The rest show what this device last saw. */
const LIVE_ROWS = 20;

/** Each group's line, worked out once per change of the group: a balance goes through every expense. */
const summarised = new WeakMap<object, { members: unknown; me?: string; summary: Summary }>();
function summarise(peek: Parameters<typeof summaryOf>[0], me: string | undefined) {
  const known = summarised.get(peek.state);
  if (known && known.members === peek.members && known.me === me) return known.summary;
  const summary = summaryOf(peek, me);
  summarised.set(peek.state, { members: peek.members, me, summary });
  return summary;
}

/**
 * Each group's headline. The newest shared groups are kept open while the list is on screen, so a
 * group that changed since it was last looked at (or that has just arrived from another device, and
 * was never opened here) shows its real balance; their lines come from their clients, which have
 * folded everything already (`peekSpace` answers from an open client). The rest are read from this
 * device's storage (`peekSpace`), which is there at once and offline, when the list appears or the app
 * comes back, not again for every change in another group: nothing on this page changes them.
 */
function useSummaries(spaces: LocalSpace[] | undefined) {
  const [summaries, setSummaries] = useState(lastSummaries);
  useEffect(() => {
    let stale = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // Groups that only live here too: beside an open group (a wide window) the list stays on screen while that group changes.
    const live = (spaces ?? []).filter((s) => !s.denied).slice(0, LIVE_ROWS);
    const liveIds = new Set(live.map((s) => s.id));
    // Opened before anything is read, so each is read once, by its client.
    const unsubscribe = live.map((s) => openSpace(s.id, groupReducer).subscribe(() => later()));
    const read = async (all: boolean) => {
      const entries = await Promise.all(
        (spaces ?? []).map(async (s) => {
          if (!all && !liveIds.has(s.id) && lastSummaries[s.id]) return [s.id, lastSummaries[s.id]!] as const;
          const peek = await peekSpace(s.id, groupReducer);
          if (!peek) return undefined;
          return [s.id, summarise(peek, s.me)] as const;
        }),
      );
      if (!stale) setSummaries((lastSummaries = Object.fromEntries(entries.filter((e) => e !== undefined))));
    };
    void read(true);
    // A client stores what it receives before it tells anyone, so reading again is enough.
    const later = () => {
      clearTimeout(timer);
      timer = setTimeout(() => void read(false), 150);
    };
    const onVisible = () => document.visibilityState === "visible" && void read(true);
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
 * highlight of the tabs does (the same curve and time: styles/wide.css, `.groups-thumb`). It slides only when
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
              const line = headlineOf(s, summaries[s.id]);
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
                      {!line ? (
                        "\u00a0"
                      ) : "amount" in line ? (
                        // The amount alone, signed and in its colour; said in words to a screen reader, since the sign and the colour aren't enough.
                        <>
                          <b className="amount" data-balance={balanceOf(line.amount)} aria-hidden="true">
                            {money(line.amount, currency, true)}
                          </b>
                          <span className="sr-only">{t(line.key, { amount: money(Math.abs(line.amount), currency) })}</span>
                        </>
                      ) : (
                        t(line.key)
                      )}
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
            <Later>
              <InstallSteps />
            </Later>
          </Tray>
        )}
        {settings && (
          <Later key="settings">
            <SettingsTray onClose={() => back("/")} />
          </Later>
        )}
      </Trays>
    </Screen>
  );
}

function NewGroup({ onClose }: { onClose: () => void }) {
  const [title, setTitle] = useState("");
  const [name, setName] = useState(lastName.get);
  const [currency, setCurrency] = useState(() => {
    const last = readLocal("split.currency");
    return isCurrency(last) ? last : localCurrency();
  });
  async function create(e: FormEvent) {
    e.preventDefault();
    if (!title.trim() || !name.trim()) return;
    writeLocal("split.currency", currency);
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
