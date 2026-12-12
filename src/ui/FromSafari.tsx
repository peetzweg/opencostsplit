import { useEffect, useState } from "react";
import { acceptTransfer, createTransferLink, parseLink } from "spaces-kit/client";
import { APP_NAME } from "../../app.config";
import { t } from "../i18n";
import { taught } from "../pictures/pictures";
import { rulesFromLink, rulesToLink } from "../pictures/taught";
import { haptic } from "../platform/haptics";
import { isIosSafari } from "../platform/pwa";
import { refusal, withOther } from "./refusals";

/*
 * Between Safari and the app on the Home Screen, which on iOS keeps groups of its own and never sees a
 * link: links open in Safari. The app is handed Safari's groups when it's added (platform/handoff.ts);
 * these are the ways across for everything else, by copy and paste on the same phone.
 */

/**
 * A transfer link added here: its groups, as the same person, and the pictures it brought along. A group
 * this device is in as someone else stays as it is (`otherMember`), and `other` says so.
 */
export async function acceptTransferLink(link: string) {
  const result = await withOther(await acceptTransfer(link));
  const rules = rulesFromLink(new URL(link, location.origin).hash);
  if (result.added && rules.length) void taught.add(rules);
  return result;
}

/** What "Use on another device" makes, with this device's taught pictures after it. */
export async function makeTransferLink({ spaceId }: { spaceId?: string } = {}) {
  const link = await createTransferLink({ spaceId });
  return spaceId ? link : { ...link, url: [link.url, rulesToLink(taught.get().rules)].filter(Boolean).join(",") };
}

/**
 * Copies what `make` makes, in the same tap: Safari only lets a page write to the clipboard while the
 * tap is going on, so the link goes in as a promise and is filled when it's made.
 */
export async function copyMade(make: () => Promise<string>) {
  const made = make();
  if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
    try {
      await navigator.clipboard.write([new ClipboardItem({ "text/plain": made.then((text) => new Blob([text], { type: "text/plain" })) })]);
      return await made;
    } catch {
      // A browser that wants the text itself: below, while the tap may still count.
    }
  }
  const text = await made;
  await navigator.clipboard.writeText(text);
  return text;
}

/** On a Home Screen on iOS: Safari is another browser here. */
export const installedOnIos = (installed: boolean) => isIosSafari && installed;

/**
 * In the app on the Home Screen: bring the groups that are in Safari. Open Safari (at the copy step),
 * copy there, come back, paste. The inside of a tray.
 */
export function FromSafari({ onDone }: { onDone: (added: number) => void }) {
  const [state, setState] = useState<{ busy?: boolean; error?: string; went?: boolean }>({});
  // Back from Safari: the next step is the one to take.
  useEffect(() => {
    const back = () => document.visibilityState === "visible" && setState((s) => (s.went ? { ...s, error: undefined } : s));
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, []);
  function openSafari() {
    // Safari itself, not a page inside the app: the scheme only Safari answers to (iOS 17 and later).
    const there = `${location.origin}/?bring`;
    location.href = location.protocol === "https:" ? `x-safari-${there}` : there;
    setState({ went: true });
  }
  async function paste() {
    setState((s) => ({ ...s, busy: true, error: undefined }));
    try {
      const text = (await navigator.clipboard.readText()).trim();
      if (parseLink(text)?.type !== "transfer") return setState((s) => ({ ...s, busy: false, error: t("safari.notYet") }));
      const { added, failed, otherMember, other } = await acceptTransferLink(text);
      if (!added) return setState((s) => ({ ...s, busy: false, error: other ?? (navigator.onLine ? t("safari.stale", { n: failed - otherMember.length }) : t("error.offline")) }));
      haptic();
      onDone(added);
    } catch {
      setState((s) => ({ ...s, busy: false, error: t("paste.clipboard") }));
    }
  }
  return (
    <div className="stack">
      <p className="tray-text">{t("safari.text", { app: APP_NAME })}</p>
      <ol className="steps">
        <li>
          <button className={state.went ? "button grow" : "button primary grow"} onClick={openSafari}>
            {t("safari.open")}
          </button>
          <p className="footnote">{t("safari.open.note")}</p>
        </li>
        <li>
          <button className={state.went ? "button primary grow" : "button grow"} disabled={state.busy} onClick={() => void paste()}>
            {state.busy ? t("arrive.adding") : t("safari.paste")}
          </button>
        </li>
      </ol>
      {state.error && <p className="error-text">{state.error}</p>}
    </div>
  );
}

/**
 * In Safari, opened from the app ("Open Safari"): one tap copies a link that brings this browser's
 * groups into the app. The inside of a tray.
 */
export function CopyForApp() {
  const [state, setState] = useState<{ busy?: boolean; copied?: boolean; error?: string; skipped?: number }>({});
  async function copy() {
    setState({ busy: true });
    try {
      let skipped = 0;
      await copyMade(() => makeTransferLink().then((made) => ((skipped = made.skipped.length), made.url)));
      haptic();
      setState({ copied: true, skipped });
    } catch (e) {
      setState({ error: !navigator.onLine ? t("error.offline") : /no shared spaces/.test((e as Error).message) ? t("safari.nothing") : (refusal(e) ?? (e as Error).message) });
    }
  }
  return (
    <div className="stack">
      <p className="tray-text">{t(state.copied ? "safari.copied" : "safari.copy.text", { app: APP_NAME })}</p>
      {!state.copied && (
        <button className="button primary" disabled={state.busy} onClick={() => void copy()}>
          {state.busy ? t("invite.making") : t("safari.copy")}
        </button>
      )}
      {state.copied && state.skipped ? <p className="footnote center">{t("device.skipped", { n: state.skipped })}</p> : null}
      {state.error && <p className="error-text">{state.error}</p>}
    </div>
  );
}

/**
 * In Safari on an iPhone, on a link's own screen: the app on the Home Screen keeps its own groups, and
 * links open here. Copying the link (unused) lets it be pasted there instead.
 */
export function ForTheApp({ lead }: { lead: boolean }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(location.href);
      haptic();
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }
  return (
    <div className="for-app">
      <p className="footnote center">{copied ? t("safari.link.copied", { app: APP_NAME }) : t("safari.link.text", { app: APP_NAME })}</p>
      {!copied && (
        <button className={lead ? "button primary" : "text-button"} onClick={() => void copy()}>
          {t("safari.copy")}
        </button>
      )}
    </div>
  );
}
