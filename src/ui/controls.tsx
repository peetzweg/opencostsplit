import { type KeyboardEvent, type ReactNode } from "react";
import { t, wordLocale } from "../i18n";

/** A segmented control: the highlight slides to the choice instead of jumping. */
export function Segments<T extends string>({ value, options, onChange, kind, label, fade }: { value: T; options: readonly (readonly [T, string])[]; onChange: (value: T) => void; kind: "tab" | "radio"; label?: string; fade?: string }) {
  const index = Math.max(0, options.findIndex(([v]) => v === value));
  // Left and right move between the choices, as in any tab bar or radio group.
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    const next = options[index + step];
    if (!step || !next) return;
    e.preventDefault();
    onChange(next[0]);
    e.currentTarget.querySelectorAll<HTMLElement>(".segment")[index + step]?.focus();
  };
  return (
    <div className="segments" role={kind === "tab" ? "tablist" : "radiogroup"} aria-label={label} data-fade={fade} onKeyDown={onKeyDown}>
      <span className="segment-thumb" style={{ width: `calc((100% - 4px) / ${options.length})`, transform: `translateX(${index * 100}%)` }} />
      {options.map(([v, text]) => (
        <button type="button" key={v} role={kind} tabIndex={v === value ? 0 : -1} {...(kind === "tab" ? { "aria-selected": v === value } : { "aria-checked": v === value })} className="segment" onClick={() => onChange(v)}>
          {text}
        </button>
      ))}
    </div>
  );
}

/** One line of a form inside a grouped list: the label on the left, the control on the right. */
export function FormRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <li>
      <label className="row-static form-row">
        <span className="form-label">{label}</span>
        {children}
      </label>
    </li>
  );
}

/** A red question with its answer, for things that can't be undone. */
export function Confirm({ question, yes, onYes, error }: { question: ReactNode; yes: string; onYes: () => void; error?: string }) {
  return (
    <div className="stack">
      <p className="tray-text">{question}</p>
      <button className="button danger" onClick={onYes}>
        {yes}
      </button>
      {error && <p className="error-text">{error}</p>}
    </div>
  );
}

export const CURRENCIES = ["EUR", "USD", "GBP", "CHF", "JPY", "SEK", "NOK", "DKK", "PLN", "CZK", "HUF", "CAD", "AUD", "NZD", "TRY", "THB", "VND", "IDR", "INR", "KRW", "CNY", "HKD", "SGD", "MXN", "BRL", "ZAR", "AED", "ILS", "MAD", "EGP"];

export function CurrencySelect({ value, onChange }: { value: string; onChange: (currency: string) => void }) {
  const names = new Intl.DisplayNames(wordLocale(), { type: "currency" });
  const options = CURRENCIES.includes(value) ? CURRENCIES : [value, ...CURRENCIES];
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} aria-label={t("field.currency")}>
      {options.map((c) => (
        <option key={c} value={c}>
          {c} · {names.of(c)}
        </option>
      ))}
    </select>
  );
}
