import { APP_NAME } from "../../app.config";
import { t } from "../i18n";
import { iconImage, useIcon } from "../icon";
import { dismissInstallHint, isIosSafari, usePwa } from "../platform/pwa";
import { finePointer } from "../platform/wide";
import { CloseIcon } from "./icons";
import { later } from "./later";

/** On a computer it's "Install Open Cost Split"; there is no Home Screen to add it to. */
export const installLabel = () => (finePointer() ? t("settings.installApp", { app: APP_NAME }) : t("settings.install"));

/** The steps themselves come with the install guide, after the first paint (ui/later.tsx). */
export const InstallSteps = later(() => import("./InstallSteps").then((m) => m.InstallSteps));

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
