import { useEffect, useRef, useState } from "react";
import { store } from "@peetzweg/spaces-kit/client";
import { setMyName } from "../identity/me";
import { useSpaces } from "@peetzweg/spaces-kit/react";
import { APP_NAME, SUPPORT_URL } from "../../app.config";
import { ICONS, SQUIRCLE, type IconId } from "../../icons.config";
import { iconImage, setIcon, useIcon } from "../icon";
import { LANGUAGES, languageChoice, rich, setLanguage, t, type LanguageChoice } from "../i18n";
import { applyUpdate, checkForUpdate, isIosSafari, promptInstall, usePwa } from "../platform/pwa";
import { setAnimals, useAnimals } from "../identity/animals";
import { FormRow } from "./controls";
import { installLabel, InstallSteps } from "./install";
import { Later } from "./later";
import { DeviceLink } from "./share";
import { Thing } from "./Thing";
import { PasteLink } from "./PasteLink";
import { FromSafari, installedOnIos } from "./FromSafari";
import { onOldOrigin } from "../platform/move";
import { toast } from "./toast";
import { haptic } from "../platform/haptics";
import { ChevronIcon, MinusIcon, OutsideIcon } from "./icons";
import { conceptName, normalize, variantOf } from "../pictures/objects";
import { taught, useTaught } from "../pictures/pictures";
// Ko-fi's own cup, unaltered (161×130). The landing page draws the same cup inline (site/src/kofi/marks.ts).
import kofiMark from "../../site/brand/kofi-mark.webp";
import { language } from "../i18n";
import { Tray } from "./tray";
import { finePointer } from "../platform/wide";

/** Asked once, ahead of time: a row that turns up while the tray is still sliding in makes it grow on the way. */
let persistedBefore: boolean | undefined;
void navigator.storage?.persisted?.().then((yes) => (persistedBefore = yes));

type Step = "main" | "device" | "paste" | "safari" | "install" | "icon" | "pictures" | "about";
const title = (step: Step) =>
  step === "main" ? t("settings.title") : step === "device" ? t("settings.device") : step === "paste" ? t("paste.title") : step === "safari" ? t("safari.title") : step === "install" ? installLabel() : step === "icon" ? t("settings.icon") : step === "pictures" ? t("settings.pictures") : t("settings.about", { app: APP_NAME });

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
  const icon = useIcon();
  const { rules } = useTaught();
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
            <li>
              <button className="row-link" onClick={() => setStep("icon")}>
                <span className="form-label">{t("settings.icon")}</span>
                <img className="row-icon" src={iconImage(icon)} alt={t(`icon.${icon}`)} width={30} height={30} />
                <ChevronIcon />
              </button>
            </li>
          </ul>
          {/* Only once there's something in it: nothing to manage until you've picked a picture. */}
          {rules.length > 0 && <ul className="list">{row(t("settings.pictures"), () => setStep("pictures"))}</ul>}
          <ul className="list">
            {canMove && row(t("settings.useOther"), () => setStep("device"))}
            {/* On a Home Screen on iOS, Safari is another browser with groups of its own. */}
            {installedOnIos(installed) && row(t("safari.button"), () => setStep("safari"))}
            {row(t("settings.openInvite"), () => setStep("paste"))}
            {!installed && !onOldOrigin && row(installLabel(), () => (canPrompt ? void promptInstall() : setStep("install")))}
            {persisted === false && typeof navigator.storage?.persist === "function" && row(t("settings.keep"), () => void navigator.storage.persist().then(refreshStorage), "")}
            {row(t(update === "ready" ? "settings.restart" : "settings.check"), () => (update === "ready" ? applyUpdate() : void checkForUpdate()), update === "checking" ? t("update.checking") : update === "current" ? t("update.current") : update === "failed" ? t("update.failed") : update === "ready" ? t("update.ready") : "")}
            {row(t("settings.about", { app: APP_NAME }), () => setStep("about"))}
          </ul>
          {/* Last, and quiet: a row like the others, leaving the app for the browser. On a Home Screen on iOS that's
              Safari itself (x-safari-https:), not a sheet inside the app; elsewhere a new tab. */}
          <ul className="list support">
            <li>
              <a className="row-link" href={SUPPORT_URL} target="_blank" rel="noopener noreferrer" onClick={(e) => installedOnIos(installed) && (e.preventDefault(), (location.href = `x-safari-${SUPPORT_URL}`))}>
                <img className="kofi-mark" src={kofiMark} alt="" width={30} height={24} decoding="async" />
                <span className="grow">
                  <span>{t("settings.support", { app: APP_NAME })}</span>
                  <span className="row-sub">{t("settings.support.note")}</span>
                </span>
                <OutsideIcon />
              </a>
            </li>
          </ul>
        </>
      )}
      {step === "device" && <DeviceLink />}
      {step === "paste" && <PasteLink onDone={onClose} />}
      {step === "safari" && <FromSafari onDone={(n) => (toast(t("arrive.added", { n })), onClose())} />}
      {step === "install" && (
        <Later>
          <InstallSteps />
        </Later>
      )}
      {step === "icon" && <IconPicker />}
      {step === "pictures" && <YourPictures />}
      {step === "about" && (
        <div className="about">
          {/* Which build this is sits behind a long press: nobody needs it until something is wrong. */}
          <button
            aria-label={t("about.hold", { app: APP_NAME })}
            onPointerDown={() => (press.current = setTimeout(() => setBuild(true), 600))}
            onPointerUp={() => clearTimeout(press.current)}
            onPointerLeave={() => clearTimeout(press.current)}
            onPointerCancel={() => clearTimeout(press.current)}
            onContextMenu={(e) => e.preventDefault()}
          >
            <img src={iconImage(icon)} alt="" width={64} height={64} />
          </button>
          <p className="tray-text">{t("about.open")}</p>
          <p className="tray-text">{t("about.local")}</p>
          <p className="tray-text">
            {rich("about.objects", {
              app: APP_NAME,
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

/**
 * The pictures you taught it: each name, and what it gets. A tap on the minus forgets one; the next
 * expense of that name goes back to what the words say. Newest first.
 */
function YourPictures() {
  const { rules } = useTaught();
  const lang = language();
  const names = lang === "de" ? 1 : lang === "es" ? 2 : 0;
  const sorted = [...rules].sort((a, b) => b.at - a.at);
  return (
    <div className="stack">
      <p className="tray-text">{t(sorted.length ? "pictures.text" : "pictures.empty")}</p>
      {sorted.length > 0 && (
        <ul className="list your-pictures tray-scroll">
          {sorted.map((r) => (
            <li key={r.key} className="taught">
              {/* The variant the name gets in the list. */}
              <Thing id={r.concept} variant={variantOf(r.concept, normalize(r.label))} size={40} still />
              <div className="grow">
                <div className="row-title">{r.label}</div>
                <div className="row-sub">{conceptName(r.concept, names)}</div>
              </div>
              <button type="button" className="icon-button forget" aria-label={t("pictures.forget", { name: r.label })} onClick={() => (haptic(), void taught.remove(r.key))}>
                <MinusIcon size={18} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * Which cake this device shows. Picked is applied: the tab, the app's own pictures of itself, and what
 * the next "Add to Home Screen" or install takes. It stays on this device (src/icon.ts). The line under
 * it says what it can't do: change an app that's already on a Home Screen.
 */
function IconPicker() {
  const current = useIcon();
  const installed = usePwa((s) => s.installed);
  const pick = (id: IconId) => {
    if (id === current) return;
    haptic();
    setIcon(id);
  };
  return (
    <div className="stack">
      <div className="icon-picker" role="radiogroup" aria-label={t("settings.icon")}>
        {ICONS.map((id) => (
          <label key={id} className="icon-choice">
            <input className="sr-only" type="radio" name="app-icon" value={id} checked={id === current} onChange={() => pick(id)} />
            <span className="icon-choice-art">
              <img src={iconImage(id)} alt="" width={64} height={64} draggable={false} />
              <svg className="icon-choice-ring" viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true">
                <path d={SQUIRCLE} />
              </svg>
            </span>
            <span className="icon-choice-name">{t(`icon.${id}`)}</span>
          </label>
        ))}
      </div>
      <p className="tray-text icon-hint">{t(iconHint(installed))}</p>
    </div>
  );
}

/** What changing it does here, honestly: a Home Screen keeps the icon it was given. */
// (`isIosSafari` is true in the installed app on an iPhone too: it's Safari's `navigator.standalone`.)
const iconHint = (installed: boolean) => (isIosSafari ? (installed ? "icon.hint.iosInstalled" : "icon.hint.ios") : finePointer() ? (installed ? "icon.hint.desktopInstalled" : "icon.hint.desktop") : installed ? "icon.hint.androidInstalled" : "icon.hint.android");
