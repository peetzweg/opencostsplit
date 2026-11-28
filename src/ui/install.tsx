import "@peetzweg/install-guide";
import type {} from "@peetzweg/install-guide/react";
import { APP_NAME, APP_TAGLINE } from "../../app.config";
import { language, rich, t } from "../i18n";
import { iconImage, iconSquare, useIcon } from "../icon";
import { dismissInstallHint, isIosSafari, promptInstall, usePwa } from "../platform/pwa";
import { useTier } from "../platform/tier";
import { finePointer } from "../platform/wide";
import { CloseIcon, ShareIcon } from "./icons";

/** On a computer it's "Install Open Cost Split"; there is no Home Screen to add it to. */
export const installLabel = () => (finePointer() ? t("settings.installApp", { app: APP_NAME }) : t("settings.install"));

/**
 * How to put the app on the Home Screen. Where Chrome offers its prompt, a real button. Otherwise the
 * steps are shown, not told: `<install-guide>` plays them as they look in this very browser (Safari on an
 * iPhone, Chrome on Android), in the app's language and at the motion tier the phone can draw. A browser
 * it has no picture for gets the old line of text, which is what the element's children are.
 */
export function InstallSteps() {
  const canPrompt = usePwa((s) => s.canPrompt);
  const tier = useTier();
  const icon = useIcon();
  if (canPrompt) {
    return (
      <div className="stack">
        <img className="install-icon" src={iconImage(icon)} alt="" />
        <p className="tray-text center">{t("install.prompt")}</p>
        <button className="button primary" onClick={() => void promptInstall()}>
          {t("install.button")}
        </button>
      </div>
    );
  }
  return (
    <div className="stack">
      <install-guide className="install-guide" name={APP_NAME} long-name={`${APP_NAME} · ${APP_TAGLINE}`} icon={iconSquare(icon)} lang={language()} motion={tier}>
        <div className="stack">
          <img className="install-icon" src={iconImage(icon)} alt="" />
          <p className="tray-text center">{isIosSafari ? rich("install.ios", { share: <ShareIcon size={18} /> }) : t("install.other")}</p>
        </div>
      </install-guide>
      {/* The animation says how; this one line says why. (The fallback text says both.) */}
      <p className="tray-text center install-why">{t("install.prompt")}</p>
    </div>
  );
}

/**
 * A quiet suggestion to put the app on the Home Screen, once there's a group worth keeping: the keys
 * live in this browser's storage, and Safari clears that after a week without a visit.
 */
export function InstallHint({ onOpen }: { onOpen: () => void }) {
  const installed = usePwa((s) => s.installed);
  const canPrompt = usePwa((s) => s.canPrompt);
  const dismissed = usePwa((s) => s.hintDismissed);
  const icon = useIcon();
  if (installed || dismissed || (!canPrompt && !isIosSafari)) return null;
  return (
    <aside className="hint">
      <button className="hint-main" onClick={onOpen}>
        <img src={iconImage(icon)} alt="" />
        <span>{finePointer() ? t("settings.installApp", { app: APP_NAME }) : t("install.hint", { app: APP_NAME })}</span>
      </button>
      <button className="icon-button hint-close" aria-label={t("install.dismiss")} onClick={dismissInstallHint}>
        <CloseIcon size={16} />
      </button>
    </aside>
  );
}
