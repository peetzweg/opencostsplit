import { useEffect, useState, type ReactNode } from "react";
import { createTransferLink } from "@peetzweg/spaces-kit/client";
import { renderSVG } from "uqr";
import { APP_NAME } from "../../app.config";
import { dismissInstallHint, isIosSafari, promptInstall, usePwa } from "../pwa";
import { back } from "../router";
import type { Group } from "./group";

// ---- icons (stroke, 24px box) ----

const Svg = ({ children, size = 22 }: { children: ReactNode; size?: number }) => (
  <svg className="icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
);
export const BackIcon = () => <Svg><path d="M15 5l-7 7 7 7" /></Svg>;
export const PlusIcon = () => <Svg><path d="M12 5v14M5 12h14" /></Svg>;
export const PeopleIcon = () => <Svg><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c.6-3.6 3.200-5.500 6.500-5.500s5.900 1.900 6.500 5.500" /><path d="M16 4.800a3.500 3.500 0 010 6.400M18.500 14.900c1.700.8 2.700 2.500 3 5.100" /></Svg>;
export const GearIcon = () => <Svg><circle cx="12" cy="12" r="3" /><path d="M12 2.500v3M12 18.500v3M2.500 12h3M18.500 12h3M5.300 5.300l2.100 2.100M16.600 16.600l2.100 2.100M5.300 18.700l2.100-2.100M16.600 7.400l2.100-2.100" /></Svg>;
export const ShareIcon = ({ size }: { size?: number }) => <Svg size={size}><path d="M12 15V3.500M8 7l4-4 4 4" /><path d="M6 11H5a1 1 0 00-1 1v8a1 1 0 001 1h14a1 1 0 001-1v-8a1 1 0 00-1-1h-1" /></Svg>;
export const ChevronIcon = () => <Svg size={18}><path d="M9 5l7 7-7 7" /></Svg>;
export const ClockIcon = () => <Svg size={14}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></Svg>;

// ---- layout ----

/** A screen: a bar on top, a scrolling middle, and optionally a bar at the bottom that stays put. */
export function Screen({ title, subtitle, onBack, backTo, action, footer, children, busy }: { title: ReactNode; subtitle?: ReactNode; onBack?: () => void; backTo?: string; action?: ReactNode; footer?: ReactNode; children: ReactNode; busy?: boolean }) {
  const goBack = onBack ?? (backTo !== undefined ? () => back(backTo) : undefined);
  return (
    <div className="screen" data-busy={busy ? "" : undefined}>
      <header className="bar">
        {goBack ? (
          <button className="round" aria-label="Back" onClick={goBack}>
            <BackIcon />
          </button>
        ) : (
          <span className="round-space" />
        )}
        <div className="bar-title">
          <h1>{title}</h1>
          {subtitle && <div className="bar-sub">{subtitle}</div>}
        </div>
        {action ?? <span className="round-space" />}
      </header>
      <main className="scroll">{children}</main>
      {footer && <footer className="bottom">{footer}</footer>}
    </div>
  );
}

/** A panel that slides up over the screen. Tapping outside or Escape closes it. */
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="sheet-backdrop" onClick={(e) => e.target === e.currentTarget && onClose()} data-busy="">
      <section className="sheet" role="dialog" aria-modal="true" aria-label={title}>
        <header className="sheet-head">
          <h2>{title}</h2>
          <button className="link" onClick={onClose}>
            Close
          </button>
        </header>
        <div className="sheet-body">{children}</div>
      </section>
    </div>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  );
}

// ---- sync status ----

/**
 * Where this device stands with the server, in words: offline first means saying so. A group that was
 * never shared has nothing to sync, whatever its op count says.
 */
export function StatusChip({ group }: { group: Pick<Group, "status" | "pending" | "space" | "watching"> }) {
  const { status, pending, space, watching } = group;
  const waiting = pending > 0 && space?.shared ? `${pending} ${pending === 1 ? "change" : "changes"} waiting` : undefined;
  const [tone, text] =
    status === "local"
      ? ["quiet", "On this device only"]
      : status === "denied"
        ? ["bad", "No access"]
        : status === "offline"
          ? ["warn", waiting ? `Offline · ${waiting}` : "Offline"]
          : status === "connecting"
            ? ["warn", waiting ? `Connecting… · ${waiting}` : "Connecting…"]
            : status === "live"
              ? ["good", waiting ? `Syncing ${pending}…` : watching ? "Live · view only" : "Live"]
              : ["quiet", "Loading…"];
  return (
    <span className={`status status-${tone}`} data-status={status} data-pending={space?.shared ? pending : 0}>
      <i />
      {text}
    </span>
  );
}

// ---- sharing a link ----

const qr = (url: string) => `data:image/svg+xml,${encodeURIComponent(renderSVG(url, { border: 2 }))}`;

/** A link to hand to someone: the system share sheet where there is one, copy everywhere, and a QR code for the phone across the table. */
export function LinkCard({ url, title, text, note }: { url: string; title: string; text: string; note?: ReactNode }) {
  const [copied, setCopied] = useState(false);
  const canShare = typeof navigator.share === "function";
  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      // No clipboard permission (an in-app browser): leave the link selected for a manual copy.
      (document.querySelector(".link-url") as HTMLInputElement | null)?.select();
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }
  return (
    <div className="link-card">
      <img className="qr" alt="The link as a QR code" src={qr(url)} />
      <input className="link-url" readOnly value={url} onFocus={(e) => e.target.select()} aria-label="Link" />
      <div className="row">
        {canShare && (
          <button className="primary grow" onClick={() => void navigator.share({ title, text, url }).catch(() => {})}>
            <ShareIcon size={18} /> Share
          </button>
        )}
        <button className={canShare ? "secondary grow" : "primary grow"} onClick={() => void copy()}>
          {copied ? "Copied" : "Copy link"}
        </button>
      </div>
      {note && <p className="muted small">{note}</p>}
    </div>
  );
}

/**
 * How people get their groups onto a second phone, the installed app (which on iOS has its own storage,
 * apart from Safari's), or the CLI: a link that works once, for an hour.
 */
export function DeviceLink({ spaceId }: { spaceId?: string }) {
  const [made, setMade] = useState<Awaited<ReturnType<typeof createTransferLink>>>();
  const [error, setError] = useState<string>();
  const [working, setWorking] = useState(false);
  return (
    <section className="card">
      <h2>Use on another device or CLI</h2>
      <p className="muted">
        No account means a second device starts empty. Make a link here and open it there: {spaceId ? "this group shows" : "your shared groups show"} up, and you're the same person on both. It works once, for an hour.
      </p>
      {!made && (
        <button
          className="secondary"
          disabled={working}
          onClick={() => {
            setWorking(true);
            setError(undefined);
            createTransferLink({ spaceId }).then(setMade, (e: Error) => setError(navigator.onLine ? e.message : "That needs a connection.")).finally(() => setWorking(false));
          }}
        >
          {working ? "Making the link…" : "Make a link"}
        </button>
      )}
      {made && (
        <LinkCard
          url={made.url}
          title={`${APP_NAME}: my groups`}
          text={`My ${APP_NAME} groups, for my other device`}
          note={
            <>
              Scan it with the other phone, open it in the installed app, or paste it into the CLI: <code>pnpm cli link '…'</code>. For {made.count} shared {made.count === 1 ? "group" : "groups"}.
              {made.skipped.length > 0 && ` ${made.skipped.length} not included: groups that were never shared live only on this device.`}
            </>
          }
        />
      )}
      {error && <p className="warn-text">{error}</p>}
    </section>
  );
}

// ---- install ----

/**
 * Suggests putting the app on the Home Screen, and says why it matters here: the keys to your groups
 * live in this browser's storage, and Safari clears that after a week without a visit. Android and
 * desktop Chrome get a real install button; iOS only has Share > Add to Home Screen, so it gets the steps.
 */
export function InstallHint({ always = false }: { always?: boolean }) {
  const installed = usePwa((s) => s.installed);
  const canPrompt = usePwa((s) => s.canPrompt);
  const dismissed = usePwa((s) => s.hintDismissed);
  if (installed) return always ? <p className="muted">Installed: you're running {APP_NAME} from the Home Screen.</p> : null;
  if (!always && (dismissed || (!canPrompt && !isIosSafari))) return null;
  return (
    <aside className="install">
      <img className="install-icon" src="/apple-touch-icon-180x180.png" alt="" />
      <div className="install-body">
        <p className="install-title">Add {APP_NAME} to your Home Screen</p>
        {canPrompt ? (
          <p className="install-text">Opens full screen and keeps your groups safe on this device.</p>
        ) : isIosSafari ? (
          <p className="install-text">
            Tap <ShareIcon size={15} /> Share, then <b>Add to Home Screen</b>. Safari forgets a site's data after a week unused; the Home Screen app keeps your groups.
          </p>
        ) : (
          <p className="install-text">Use your browser's menu: "Install app" or "Add to Home Screen".</p>
        )}
        {isIosSafari && !canPrompt && <p className="install-text">Then bring your groups along: Settings, "Use on another device".</p>}
      </div>
      {canPrompt && (
        <button className="primary small-button" onClick={() => void promptInstall()}>
          Install
        </button>
      )}
      {!always && (
        <button className="install-close" aria-label="Dismiss" onClick={dismissInstallHint}>
          ×
        </button>
      )}
    </aside>
  );
}

// ---- small things ----

/** An amount coloured by its sign: owed to you, or owed by you. */
export function Amount({ value, text }: { value: number; text: string }) {
  return <span className={value > 0 ? "amount pos" : value < 0 ? "amount neg" : "amount"}>{text}</span>;
}

/** A coloured circle with someone's initial. The colour comes from their id, so it's the same on every device. */
export function Avatar({ id, name }: { id: string; name: string }) {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) % 360;
  return (
    <span className="avatar" style={{ background: `hsl(${h} 55% 45%)` }} aria-hidden="true">
      {[...(name.trim() || "?")][0]!.toUpperCase()}
    </span>
  );
}

export const CURRENCIES = ["EUR", "USD", "GBP", "CHF", "JPY", "SEK", "NOK", "DKK", "PLN", "CZK", "HUF", "CAD", "AUD", "NZD", "TRY", "THB", "VND", "IDR", "INR", "KRW", "CNY", "HKD", "SGD", "MXN", "BRL", "ZAR", "AED", "ILS", "MAD", "EGP"];

export function CurrencySelect({ value, onChange }: { value: string; onChange: (currency: string) => void }) {
  const names = new Intl.DisplayNames(undefined, { type: "currency" });
  const options = CURRENCIES.includes(value) ? CURRENCIES : [value, ...CURRENCIES];
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} aria-label="Currency">
      {options.map((c) => (
        <option key={c} value={c}>
          {c} · {names.of(c)}
        </option>
      ))}
    </select>
  );
}
