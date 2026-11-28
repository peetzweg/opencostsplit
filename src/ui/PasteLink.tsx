import { useState } from "react";
import { parseLink } from "@peetzweg/spaces-kit/client";
import { t } from "../i18n";
import { go } from "../platform/router";

/**
 * Links open in the browser, and on iOS the installed app keeps its own storage: someone who was sent
 * an invite needs a way to bring it in here. The inside of a tray.
 */
export function PasteLink({ onDone }: { onDone: () => void }) {
  const [text, setText] = useState("");
  const [error, setError] = useState<string>();
  function open(value: string) {
    const link = parseLink(value);
    if (!link) return setError(t("paste.notLink"));
    const url = new URL(value.trim(), location.origin);
    onDone();
    go(url.pathname + url.hash);
  }
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        open(text);
      }}
    >
      <input className="field-input" value={text} onChange={(e) => (setText(e.target.value), setError(undefined))} placeholder={t("paste.placeholder")} aria-label={t("paste.label")} data-autofocus autoCapitalize="off" autoCorrect="off" spellCheck={false} inputMode="url" />
      {error && <p className="error-text">{error}</p>}
      <div className="row">
        {typeof navigator.clipboard?.readText === "function" && (
          <button type="button" className="button grow" onClick={() => void navigator.clipboard.readText().then((t) => (setText(t), open(t)), () => setError(t("paste.clipboard")))}>
            {t("paste.paste")}
          </button>
        )}
        <button className="button primary grow" disabled={!text.trim()}>
          {t("paste.open")}
        </button>
      </div>
    </form>
  );
}
