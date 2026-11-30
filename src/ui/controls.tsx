import { type KeyboardEvent, type ReactNode, type Ref } from "react";
import { ChevronIcon } from "./icons";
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

/** A form row that opens the currency picker (ui/CurrencyPicker.tsx): the label, what's chosen ("EUR · Euro"), an arrow. */
export function CurrencyRow({ value, onOpen, ref }: { value: string; onOpen: () => void; ref?: Ref<HTMLButtonElement> }) {
  let name = value;
  try {
    const named = new Intl.DisplayNames(wordLocale(), { type: "currency" }).of(value) ?? value;
    // As a label, with a capital: Spanish writes "dólar" in a sentence.
    name = named.charAt(0).toLocaleUpperCase(wordLocale()) + named.slice(1);
  } catch {
    // A code Intl can't name: the code alone.
  }
  return (
    <li>
      <button ref={ref} type="button" className="row-static form-row form-choice" aria-haspopup="dialog" data-currency-choice={value} onClick={onOpen}>
        <span className="form-label">{t("field.currency")}</span>
        <span className="form-choice-value">{name === value ? value : `${value} · ${name}`}</span>
        <ChevronIcon className="form-choice-arrow" />
      </button>
    </li>
  );
}
