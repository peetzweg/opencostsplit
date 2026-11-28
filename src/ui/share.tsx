import { useState, type ReactNode } from "react";
import { createTransferLink } from "@peetzweg/spaces-kit/client";
import { renderSVG } from "uqr";
import { APP_NAME } from "../../app.config";
import { rich, t } from "../i18n";
import { taught } from "../pictures/pictures";
import { rulesToLink } from "../pictures/taught";
import { haptic } from "../platform/haptics";
import { ShareIcon } from "./icons";
import { toast } from "./toast";

const qr = (url: string) => `data:image/svg+xml,${encodeURIComponent(renderSVG(url, { border: 2 }))}`;

/** A link to hand to someone: a QR code for the phone across the table, the system share sheet where there is one, and copy. */
export function LinkCard({ url, title, text, note }: { url: string; title: string; text: string; note?: ReactNode }) {
  const canShare = typeof navigator.share === "function";
  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      haptic();
      toast(t("link.copied"));
    } catch {
      // No clipboard permission (an in-app browser): leave the link selected for a manual copy.
      (document.querySelector(".link-url") as HTMLInputElement | null)?.select();
    }
  }
  return (
    <div className="link-card">
      <img className="qr" alt={t("link.qr")} src={qr(url)} />
      <input className="link-url" readOnly value={url} onFocus={(e) => e.target.select()} aria-label={t("link.label")} />
      <div className="row">
        {canShare && (
          <button className="button primary grow" onClick={() => void navigator.share({ title, text, url }).catch(() => {})}>
            <ShareIcon size={20} /> {t("link.share")}
          </button>
        )}
        <button className={canShare ? "button grow" : "button primary grow"} onClick={() => void copy()}>
          {t("link.copy")}
        </button>
      </div>
      {note && <p className="footnote center">{note}</p>}
    </div>
  );
}

/**
 * How people get their groups onto a second phone, the installed app (which on iOS has its own storage,
 * apart from Safari's), or the CLI: a link that works once, for an hour. The inside of a sheet.
 */
export function DeviceLink({ spaceId }: { spaceId?: string }) {
  const [made, setMade] = useState<Awaited<ReturnType<typeof createTransferLink>>>();
  const [error, setError] = useState<string>();
  const [working, setWorking] = useState(false);
  if (made)
    return (
      <LinkCard
        url={made.url}
        title={t("device.share.title", { app: APP_NAME })}
        text={t("device.share.text", { app: APP_NAME })}
        note={
          <>
            {rich("device.note", { code: (chunks) => <code>{chunks}</code> })}
            {made.skipped.length > 0 && ` ${t("device.skipped", { n: made.skipped.length })}`}
          </>
        }
      />
    );
  return (
    <div className="stack">
      <p className="tray-text">{t(spaceId ? "device.text.one" : "device.text.all")}</p>
      <button
        className="button primary"
        disabled={working}
        onClick={() => {
          setWorking(true);
          setError(undefined);
          createTransferLink({ spaceId })
            // Your taught pictures go along, as one more part the kit leaves alone (taught.ts). Not with a link for one group.
            .then((link) => setMade(spaceId ? link : { ...link, url: [link.url, rulesToLink(taught.get().rules)].filter(Boolean).join(",") }), (e: Error) => setError(navigator.onLine ? e.message : t("error.offline"))).finally(() => setWorking(false));
        }}
      >
        {working ? t("invite.making") : t("device.make")}
      </button>
      {error && <p className="error-text">{error}</p>}
    </div>
  );
}
