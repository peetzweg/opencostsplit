import { useEffect, useRef, useState, type FormEvent } from "react";
import { createLocalSpace, lastName } from "@peetzweg/spaces-kit/client";
import { t } from "../i18n";
import { deviceCurrency } from "../core/currencies.ts";
import { readLocal } from "../platform/local";
import { go } from "../platform/router";
import { haptic } from "../platform/haptics";
import { finePointer } from "../platform/wide";
import { setMyName } from "../identity/me";
import { CurrencyRow, FormRow } from "./controls";
import { CurrencyStep, rememberCurrency } from "./CurrencyPicker";
import { Tray } from "./tray";

/**
 * A new group: what it's for, your name, its currency, and the one button. The currency is a step of
 * the tray (ui/CurrencyPicker.tsx), not the browser's menu: on an iPhone that menu was a popover far from
 * the row, and couldn't be searched (owner, 2026-11-30). It starts on the currency used last on this
 * device, else the one around here (core/currencies.ts).
 */
export function NewGroup({ onClose }: { onClose: () => void }) {
  const [title, setTitle] = useState("");
  const [name, setName] = useState(lastName.get);
  const [currency, setCurrency] = useState(() => deviceCurrency(readLocal("split.currency")));
  const [step, setStep] = useState<"form" | "currency">("form");
  const choice = useRef<HTMLButtonElement>(null);
  const roomy = useRoomy();
  const backFromPicker = useRef(false);

  // Back from the currency, with a keyboard: on the row that opened it.
  useEffect(() => {
    if (step !== "form" || !backFromPicker.current) return;
    backFromPicker.current = false;
    if (finePointer()) choice.current?.focus({ preventScroll: true });
  }, [step]);
  const back = () => {
    backFromPicker.current = true;
    setStep("form");
  };

  async function create(e: FormEvent) {
    e.preventDefault();
    if (!title.trim() || !name.trim()) return;
    rememberCurrency(currency);
    haptic(); // on the tap: iOS only ticks inside the gesture, and creating the group ends it
    // On this device only. Nothing reaches the server until the group is shared.
    const space = await createLocalSpace(title.trim().slice(0, 120), { info: { currency }, name: name.trim() });
    // The name you gave is your name in the groups you already have, too.
    void setMyName(name);
    onClose();
    go(`/g/${space.id}`, { replace: new URLSearchParams(location.search).has("new") });
  }
  return (
    <Tray title={step === "currency" ? t("field.currency") : t("home.newGroup")} step={step} onClose={onClose} onBack={step === "currency" ? back : undefined}>
      {step === "currency" ? (
        <CurrencyStep
          value={currency}
          onPick={(code) => {
            setCurrency(code);
            back();
          }}
        />
      ) : (
        <form onSubmit={(e) => void create(e)} className="stack">
          <input className="title-input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t("newGroup.placeholder")} aria-label={t("newGroup.what")} maxLength={120} data-autofocus enterKeyHint="next" />
          <ul className="list">
            <FormRow label={t("field.yourName")}>
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder={t("field.namePlaceholder")} maxLength={40} autoComplete="given-name" enterKeyHint="done" />
            </FormRow>
            <CurrencyRow ref={choice} value={currency} onOpen={() => setStep("currency")} />
          </ul>
          <button className="button primary big" disabled={!title.trim() || !name.trim()}>
            {t("newGroup.create")}
          </button>
          {/* Said where a group is made: the server removes one nobody uses (protocol, "Unused spaces"). */}
          {roomy && (
            <p className="footnote center" data-expiry-note>
              {t("newGroup.expiry")}
            </p>
          )}
        </form>
      )}
    </Tray>
  );
}

/**
 * Whether there's room for a line more under the button: not on a small phone with the keyboard up,
 * where the form and "Create group" have to fit above it without scrolling (UI check 18c). There, the
 * line is back once the keyboard goes down, and the group says it again, with its date, once shared.
 */
function useRoomy() {
  const measure = () => typeof visualViewport === "undefined" || !visualViewport || visualViewport.height >= 360 || !document.documentElement.classList.contains("keyboard-up");
  const [roomy, setRoomy] = useState(measure);
  useEffect(() => {
    const update = () => setRoomy(measure());
    visualViewport?.addEventListener("resize", update);
    const watch = new MutationObserver(update);
    watch.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    return () => (visualViewport?.removeEventListener("resize", update), watch.disconnect());
  }, []);
  return roomy;
}
