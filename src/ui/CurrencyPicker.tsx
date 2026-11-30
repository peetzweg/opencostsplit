import { useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { deviceCurrency } from "../core/currencies.ts";
import { currencyEntries, orderCurrencies, searchCurrencies } from "../core/currency-search.ts";
import { isCurrency } from "../core/money.ts";
import { t, useLocale, wordLocale } from "../i18n";
import { readLocal, writeLocal } from "../platform/local";
import { CheckIcon } from "./icons";

const RECENT_KEY = "split.currencies";
const RECENT_MAX = 4;

/** The currencies picked lately on this device, newest first. */
export function recentCurrencies(): string[] {
  try {
    const list: unknown = JSON.parse(readLocal(RECENT_KEY) ?? "[]");
    return Array.isArray(list) ? list.filter(isCurrency).slice(0, RECENT_MAX) : [];
  } catch {
    return [];
  }
}

/** A currency was used (a new group in it, a group changed to it): it's the one a new group starts with, and first among the recent ones. */
export function rememberCurrency(code: string) {
  if (!isCurrency(code)) return;
  writeLocal("split.currency", code);
  writeLocal(RECENT_KEY, JSON.stringify([code, ...recentCurrencies().filter((c) => c !== code)].slice(0, RECENT_MAX)));
}

/**
 * Choosing a group's currency: a step of a tray, the height of the room it has (`tray-fill`, ui/tray.tsx),
 * with a search field that has the caret as it opens, so a phone's keyboard comes up with the step. (It's
 * focused while the step is drawn, inside the tap that opened it: iOS only brings the keyboard up for a
 * field focused within a tap.) Search by code, name, sign or country (core/currency-search.ts). With
 * nothing typed: the chosen one, the one around here and the ones used lately, then all by name.
 *
 * A combobox over a listbox: the caret stays in the field, the arrows move through the list, Enter picks
 * (the best match, while typing), Escape is the tray's (back, or close). A tap or a click picks.
 */
export function CurrencyStep({ value, onPick }: { value: string; onPick: (code: string) => void }) {
  useLocale();
  const locale = wordLocale();
  const id = useId();
  const field = useRef<HTMLInputElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const all = useMemo(() => currencyEntries(locale, isCurrency(value) ? [value] : []), [locale, value]);
  const { suggested, rest } = useMemo(() => orderCurrencies(all, { current: value, local: deviceCurrency(null), recent: recentCurrencies(), locale }), [all, value, locale]);
  const order = useMemo(() => [...suggested, ...rest], [suggested, rest]);
  const results = useMemo(() => (query.trim() ? searchCurrencies(all, order, query) : undefined), [all, order, query]);
  const shown = results ?? order;
  const at = Math.min(active, shown.length - 1);
  const optionId = (code: string) => `${id}-${code}`;

  // In the same task as the tap that opened the step: only then does iOS bring the keyboard up.
  useLayoutEffect(() => field.current?.focus({ preventScroll: true }), []);

  const move = (to: number) => {
    const next = Math.max(0, Math.min(shown.length - 1, to));
    setActive(next);
    const code = shown[next];
    if (code) document.getElementById(optionId(code))?.scrollIntoView({ block: "nearest" });
  };
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    const by = { ArrowDown: 1, ArrowUp: -1, PageDown: 8, PageUp: -8 }[e.key];
    if (by) {
      e.preventDefault();
      move(at + by);
    } else if (e.key === "Enter") {
      e.preventDefault();
      const code = shown[at];
      if (code) onPick(code);
    }
  };

  const row = (code: string) => {
    const entry = all.get(code)!;
    const index = results ? results.indexOf(code) : order.indexOf(code);
    return (
      <div key={code} id={optionId(code)} role="option" aria-selected={code === value} aria-label={`${code}, ${entry.name}`} className="currency-option" data-code={code} data-active={index === at ? "" : undefined} onClick={() => onPick(code)} onPointerMove={(e) => e.pointerType === "mouse" && index !== at && setActive(index)}>
        <span className="currency-code">{code}</span>
        <span className="currency-name">{entry.name}</span>
        {entry.symbol && <span className="currency-sign">{entry.symbol}</span>}
        <span className="currency-check">{code === value && <CheckIcon />}</span>
      </div>
    );
  };

  return (
    <>
      <input
        ref={field}
        className="search"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setActive(0);
          scroller.current?.scrollTo({ top: 0 });
        }}
        onKeyDown={onKeyDown}
        placeholder={t("search.placeholder")}
        aria-label={t("currency.search")}
        role="combobox"
        aria-expanded="true"
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        aria-activedescendant={shown[at] ? optionId(shown[at]) : undefined}
        autoCapitalize="off"
        autoCorrect="off"
        autoComplete="off"
        spellCheck={false}
        enterKeyHint="done"
      />
      {/* A click on a row doesn't take the caret from the field: the keys still work after it. */}
      <div ref={scroller} className="tray-scroll tray-fill currency-list" onMouseDown={(e) => e.preventDefault()}>
        <div role="listbox" id={`${id}-list`} aria-label={t("currency.list")}>
          {results ? (
            results.map(row)
          ) : (
            <>
              <div role="group" className="currency-group" aria-label={t("currency.suggested")}>
                {suggested.map(row)}
              </div>
              <div role="group" className="currency-group" aria-label={t("currency.all")}>
                {rest.map(row)}
              </div>
            </>
          )}
        </div>
        {results?.length === 0 && (
          <p className="picker-none" role="status">
            {t("currency.none")}
          </p>
        )}
      </div>
    </>
  );
}
