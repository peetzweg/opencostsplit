import { useState } from "react";
import { parseLink } from "spaces-kit/client";
import { t } from "../i18n";
import { haptic } from "../platform/haptics";
import { go } from "../platform/router";
import { usePwa } from "../platform/pwa";
import { acceptTransferLink, installedOnIos } from "./FromSafari";
import { toast } from "./toast";

/**
 * Links open in the browser, and on iOS the installed app keeps its own storage: someone who was sent
 * an invite, or made a link on another device, needs a way to bring it in here. An invite opens its
 * screen; a link from "Use on another device" adds its groups at once, the paste being the press that
 * says so. The inside of a tray.
 */
export function PasteLink({ onDone }: { onDone: () => void }) {
  const [text, setText] = useState("");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const installed = usePwa((s) => s.installed);
  async function open(value: string) {
    const link = parseLink(value);
    if (!link) return setError(t("paste.notLink"));
    if (link.type === "transfer") {
      setBusy(true);
      const { added, failed, otherMember, other } = await acceptTransferLink(value.trim()).catch(() => ({ added: 0, failed: link.passes.length, otherMember: [] as string[], other: undefined }));
      setBusy(false);
      // For another member of a group this device is in: said, and nothing changed there.
      if (!added && other) return setError(other);
      // Used, or over an hour old: on a Home Screen on iOS, the way out is a new one from Safari, which has the groups.
      if (!added) return setError(!navigator.onLine ? t("error.offline") : installedOnIos(installed) ? t("safari.stale", { n: failed - otherMember.length }) : t("arrive.failed", { n: failed - otherMember.length }));
      haptic();
      toast([t("arrive.added", { n: added }), other].filter(Boolean).join(" "), other ? 6000 : undefined);
      onDone();
      return go("/", { replace: true });
    }
    const url = new URL(value.trim(), location.origin);
    onDone();
    go(url.pathname + url.hash);
  }
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        void open(text);
      }}
    >
      <input className="field-input" value={text} onChange={(e) => (setText(e.target.value), setError(undefined))} placeholder={t("paste.placeholder")} aria-label={t("paste.label")} data-autofocus autoCapitalize="off" autoCorrect="off" spellCheck={false} autoComplete="off" inputMode="url" enterKeyHint="go" />
      {error && <p className="error-text">{error}</p>}
      <div className="row">
        {typeof navigator.clipboard?.readText === "function" && (
          <button type="button" className="button grow" disabled={busy} onClick={() => void navigator.clipboard.readText().then((t) => (setText(t), open(t)), () => setError(t("paste.clipboard")))}>
            {t("paste.paste")}
          </button>
        )}
        <button className="button primary grow" disabled={busy || !text.trim()}>
          {busy ? t("arrive.adding") : t("paste.open")}
        </button>
      </div>
    </form>
  );
}
