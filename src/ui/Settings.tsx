import { useEffect, useRef, useState } from "react";
import { store } from "@peetzweg/spaces-kit/client";
import { setMyName } from "./me";
import { useSpaces } from "@peetzweg/spaces-kit/react";
import { APP_NAME } from "../../app.config";
import { LANGUAGES, languageChoice, rich, setLanguage, t, type LanguageChoice } from "../i18n";
import { applyUpdate, checkForUpdate, promptInstall, usePwa } from "../pwa";
import { setAnimals, useAnimals } from "./animals";
import { DeviceLink, FormRow, InstallSteps } from "./bits";
import { PasteLink } from "./Home";
import { ChevronIcon } from "./icons";
import { Tray } from "./tray";
import { finePointer } from "../wide";

/** Asked once, ahead of time: a row that turns up while the tray is still sliding in makes it grow on the way. */
let persistedBefore: boolean | undefined;
void navigator.storage?.persisted?.().then((yes) => (persistedBefore = yes));

/** On a computer it's "Install Open Cost Split"; there is no Home Screen to add it to. */
export const installLabel = () => (finePointer() ? t("settings.installApp", { app: APP_NAME }) : t("settings.install"));

type Step = "main" | "device" | "paste" | "install" | "about";
const title = (step: Step) => (step === "main" ? t("settings.title") : step === "device" ? t("settings.device") : step === "paste" ? t("paste.title") : step === "install" ? installLabel() : t("settings.about", { app: APP_NAME }));

/** The app itself, as a tray over the list of groups: your name, moving to another device, installing it, updates. */
export function SettingsTray({ onClose }: { onClose: () => void }) {
  const { spaces } = useSpaces();
  const update = usePwa((s) => s.update);
  const installed = usePwa((s) => s.installed);
  const canPrompt = usePwa((s) => s.canPrompt);
  const [persisted, setPersisted] = useState(persistedBefore);
  const [name, setName] = useState(() => store.lastName());
  // Your name is yours in every group: when the field is left (or the tray closed on it), every group hears of it.
  const typed = useRef(name);
  typed.current = name;
  const rename = () => typed.current.trim() && typed.current.trim() !== store.lastName() && void setMyName(typed.current);
  useEffect(() => () => void rename(), []);
  const [step, setStep] = useState<Step>("main");
  const [build, setBuild] = useState(false);
  const animals = useAnimals();
  const press = useRef<ReturnType<typeof setTimeout>>(undefined);
  const refreshStorage = async () => setPersisted((persistedBefore = await navigator.storage?.persisted?.()));
  useEffect(() => void refreshStorage(), []);
  const canMove = spaces?.some((s) => s.shared && s.key && !s.denied);
  const row = (label: string, onClick: () => void, value?: string) => (
    <li>
      <button className="row-link" onClick={onClick}>
        <span className="grow">{label}</span>
        {value !== undefined ? (
          <span className="row-value" role="status">
            {value}
          </span>
        ) : (
          <ChevronIcon />
        )}
      </button>
    </li>
  );
  return (
    <Tray title={title(step)} step={step} onClose={onClose} onBack={step === "main" ? undefined : () => setStep("main")}>
      {step === "main" && (
        <>
          <ul className="list">
            <FormRow label={t("field.yourName")}>
              <input value={name} onChange={(e) => setName(e.target.value)} onBlur={rename} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} name="name" placeholder={t("field.namePlaceholder")} maxLength={40} autoComplete="given-name" enterKeyHint="done" />
            </FormRow>
            {/* Each language under its own name: whoever needs this row may not be able to read the others. */}
            <FormRow label={t("settings.language")}>
              <select value={languageChoice()} onChange={(e) => setLanguage(e.target.value as LanguageChoice)} aria-label={t("settings.language")}>
                <option value="auto">{t("settings.language.auto")}</option>
                {Object.entries(LANGUAGES).map(([code, name]) => (
                  <option key={code} value={code}>
                    {name}
                  </option>
                ))}
              </select>
            </FormRow>
          </ul>
          <ul className="list">
            {canMove && row(t("settings.useOther"), () => setStep("device"))}
            {row(t("settings.openInvite"), () => setStep("paste"))}
            {!installed && row(installLabel(), () => (canPrompt ? void promptInstall() : setStep("install")))}
            {persisted === false && typeof navigator.storage?.persist === "function" && row(t("settings.keep"), () => void navigator.storage.persist().then(refreshStorage), "")}
            {row(t(update === "ready" ? "settings.restart" : "settings.check"), () => (update === "ready" ? applyUpdate() : void checkForUpdate()), update === "checking" ? t("update.checking") : update === "current" ? t("update.current") : update === "failed" ? t("update.failed") : update === "ready" ? t("update.ready") : "")}
            {row(t("settings.about", { app: APP_NAME }), () => setStep("about"))}
          </ul>
        </>
      )}
      {step === "device" && <DeviceLink />}
      {step === "paste" && <PasteLink onDone={onClose} />}
      {step === "install" && <InstallSteps />}
      {step === "about" && (
        <div className="about">
          {/* Which build this is sits behind a long press: nobody needs it until something is wrong. (From otomo.) */}
          <button
            aria-label={t("about.hold", { app: APP_NAME })}
            onPointerDown={() => (press.current = setTimeout(() => setBuild(true), 600))}
            onPointerUp={() => clearTimeout(press.current)}
            onPointerLeave={() => clearTimeout(press.current)}
            onPointerCancel={() => clearTimeout(press.current)}
            onContextMenu={(e) => e.preventDefault()}
          >
            <img src="/favicon.svg" alt="" width={64} height={64} />
          </button>
          <p className="tray-text">{t("about.open")}</p>
          <p className="tray-text">{t("about.local")}</p>
          <p className="tray-text">
            {rich("about.objects", {
              a: (chunks) => (
                <a href="/objects/LICENSE.txt" target="_blank" rel="noreferrer">
                  {chunks}
                </a>
              ),
            })}
          </p>
          {build && (
            <p className="build" data-testid="build">
              build {__COMMIT__} · {__BUILT_AT__.slice(0, 16).replace("T", " ")} UTC
            </p>
          )}
          {/* An experiment, kept with the build for now: animals in place of initials. One tap each way. */}
          {build && (
            <label className="switch-row">
              <span>{t("settings.animals")}</span>
              <input type="checkbox" role="switch" checked={animals} onChange={(e) => setAnimals(e.target.checked)} />
            </label>
          )}
        </div>
      )}
    </Tray>
  );
}
