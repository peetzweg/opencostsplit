import { useState } from "react";
import { usePush } from "spaces-kit/react";
import { t } from "../../i18n";

/**
 * This group's notifications on this device, for anyone in it: off until switched on here. Who gets told
 * what is in src/core/notify.ts. The switch asks for the permission itself, straight from the tap (iOS
 * shows the prompt only then); on an iPhone in a Safari tab it can't, so it says how instead.
 */
export function Notifications({ id }: { id: string }) {
  const push = usePush(id);
  const [note, setNote] = useState<string>();
  if (push.availability === "unsupported") return null;
  const blocked = push.availability === "denied";
  const install = push.availability === "install";
  const footnote = install ? t("push.install") : blocked ? t("push.denied") : (note ?? t("push.note"));
  return (
    <>
      <ul className="list">
        <li>
          <label className="row-link switch-row" data-push-switch="">
            <span className="grow">{t("push.title")}</span>
            <input
              type="checkbox"
              role="switch"
              checked={Boolean(push.wanted) && !blocked && !install}
              disabled={blocked || install || push.wanted === undefined}
              onChange={(e) => {
                setNote(undefined);
                if (!e.target.checked) return void push.disable().catch(() => setNote(t("push.failed")));
                // Before any await: the permission prompt needs the tap.
                void push.enable().then((result) => {
                  if (result === "failed") setNote(t("push.failed"));
                });
              }}
            />
          </label>
        </li>
      </ul>
      <p className="footnote">{footnote}</p>
    </>
  );
}
