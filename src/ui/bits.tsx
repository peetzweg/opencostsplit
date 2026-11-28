import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import "@peetzweg/install-guide";
import type {} from "@peetzweg/install-guide/react";
import { createTransferLink } from "@peetzweg/spaces-kit/client";
import { renderSVG } from "uqr";
import { APP_NAME, APP_TAGLINE } from "../../app.config";
import { language, rich, t, wordLocale } from "../i18n";
import { iconImage, iconSquare, useIcon } from "../icon";
import { dismissInstallHint, isIosSafari, promptInstall, usePwa } from "../pwa";
import { back, restoredScroll } from "../router";
import type { Group } from "./group";
import { haptic } from "./haptics";
import { BackIcon, CloseIcon, ShareIcon } from "./icons";
import { ANIMALS, animalColour, animalUrl, type Animal } from "../identity/animals";
import { conceptOf, DEFAULT_OBJECT, objectUrl } from "../pictures/objects";
import { taught } from "../pictures/pictures";
import { rulesToLink } from "../pictures/taught";
import { boop } from "./play";
import { toast } from "./toast";
import { useTier } from "../tier";
import { finePointer } from "../wide";

// ---- layout ----

/**
 * A screen: a large title that scrolls away under a bar, the content, and optionally a button that
 * floats at the bottom. The bar is clear until something scrolls under it. `inline` keeps the title in
 * the bar, for a screen whose content has a headline of its own. `flies` marks the title as the one
 * that travels here from the list of groups (see the router). `loading` holds the
 * screen back for a moment when it's navigated to, so it arrives with its content. `enter` says how
 * it arrives when it was gone to from inside the app (the router's `Entrance`; styles.css, "Arriving").
 */
export function Screen({ title, inline, flies, subtitle, onBack, backTo, action, dock, children, busy, loading, enter }: { enter?: string; title?: ReactNode; inline?: boolean; flies?: boolean; subtitle?: ReactNode; onBack?: () => void; backTo?: string; action?: ReactNode; dock?: ReactNode; children?: ReactNode; busy?: boolean; loading?: boolean }) {
  // Back to the list of groups: beside the list (a wide window), there's nowhere to go back to.
  const toList = !onBack && backTo === "/";
  const goBack = onBack ?? (backTo !== undefined ? () => back(backTo) : undefined);
  const scroll = useRef<HTMLElement>(null);
  const [scrolled, setScrolled] = useState(false);
  const [from] = useState(restoredScroll);
  useLayoutEffect(() => {
    if (!loading && from && scroll.current) scroll.current.scrollTop = from;
  }, [loading, from]);
  return (
    <div className="screen" data-busy={busy ? "" : undefined} data-loading={loading ? "" : undefined} data-enter={loading ? undefined : enter}>
      <header className="nav" data-scrolled={scrolled ? "" : undefined} data-inline={inline ? "" : undefined}>
        {goBack && (
          <button className="icon-button nav-back" data-to-list={toList ? "" : undefined} aria-label={t("nav.back")} onClick={goBack}>
            <BackIcon />
          </button>
        )}
        {inline ? <h1 className="nav-title">{title}</h1> : <div className="nav-title" aria-hidden="true">{title}</div>}
        {action && <div className="nav-actions">{action}</div>}
      </header>
      <main className="scroll" ref={scroll} onScroll={(e) => setScrolled(e.currentTarget.scrollTop > (title && !inline ? 30 : 4))} data-dock={dock ? "" : undefined}>
        {title && !inline && (
          <div className="title-block">
            <h1 className="large-title">{flies ? <span className="fly-name" data-fly-to="">{title}</span> : title}</h1>
            {subtitle}
          </div>
        )}
        {children}
      </main>
      {dock && <footer className="dock">{dock}</footer>}
    </div>
  );
}

/** False for the first moments after a list appears, so only what's added later animates in. */
export function useSettled() {
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(true), 400);
    return () => clearTimeout(timer);
  }, []);
  return settled ? "" : undefined;
}

/** A segmented control: the highlight slides to the choice instead of jumping. */
export function Segments<T extends string>({ value, options, onChange, kind, label, fade }: { value: T; options: readonly (readonly [T, string])[]; onChange: (value: T) => void; kind: "tab" | "radio"; label?: string; fade?: string }) {
  const index = Math.max(0, options.findIndex(([v]) => v === value));
  // Left and right move between the choices, as in any tab bar or radio group.
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    const next = options[index + step];
    if (!step || !next) return;
    e.preventDefault();
    onChange(next[0]);
    e.currentTarget.querySelectorAll<HTMLElement>(".segment")[index + step]?.focus();
  };
  return (
    <div className="segments" role={kind === "tab" ? "tablist" : "radiogroup"} aria-label={label} data-fade={fade} onKeyDown={onKeyDown}>
      <span className="segment-thumb" style={{ width: `calc((100% - 4px) / ${options.length})`, transform: `translateX(${index * 100}%)` }} />
      {options.map(([v, text]) => (
        <button type="button" key={v} role={kind} tabIndex={v === value ? 0 : -1} {...(kind === "tab" ? { "aria-selected": v === value } : { "aria-checked": v === value })} className="segment" onClick={() => onChange(v)}>
          {text}
        </button>
      ))}
    </div>
  );
}

/** One line of a form inside a grouped list: the label on the left, the control on the right. */
export function FormRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <li>
      <label className="row-static form-row">
        <span className="form-label">{label}</span>
        {children}
      </label>
    </li>
  );
}

/** A red question with its answer, for things that can't be undone. */
export function Confirm({ question, yes, onYes, error }: { question: ReactNode; yes: string; onYes: () => void; error?: string }) {
  return (
    <div className="stack">
      <p className="tray-text">{question}</p>
      <button className="button danger" onClick={onYes}>
        {yes}
      </button>
      {error && <p className="error-text">{error}</p>}
    </div>
  );
}

// ---- sync status ----

/**
 * Where this device stands with the server. Said only when it matters: changes that are waiting to be
 * sent, or a group that can only be looked at. Online and in sync is the normal case and says nothing.
 * (The element is always there, for the tests: `data-status` and `data-pending`.)
 */
export function Status({ group }: { group: Pick<Group, "status" | "pending" | "space" | "watching"> }) {
  const { status, pending, space, watching } = group;
  const waiting = space?.shared ? pending : 0;
  const text = status === "denied" ? t("sync.denied") : waiting > 0 && status !== "live" ? t("sync.waiting", { n: waiting }) : watching ? t("sync.view") : undefined;
  return (
    <p className="status" data-status={status} data-pending={waiting} hidden={!text}>
      {text}
    </p>
  );
}

// ---- sharing a link ----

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

// ---- install ----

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

// ---- small things ----

/** An amount coloured by its sign: owed to you, or owed by you. */
export function Amount({ value, text }: { value: number; text: string }) {
  return <span className={value > 0 ? "amount pos" : value < 0 ? "amount neg" : "amount"}>{text}</span>;
}

/**
 * A circle with someone's initials (`group.face`). Black and white, like everything that isn't an
 * object. With the animal experiment switched on it's their animal instead, on the animal's own soft colour.
 * `hollow`: someone who was added by name and hasn't joined yet, on the one screen where that matters: a
 * dashed ring with nothing in it but the letters. (An animal is picked by its person, so there's none yet.)
 */
export function Avatar({ text, animal, size = 40, hollow }: { text: string; animal?: string; size?: number; hollow?: boolean }) {
  if (animal && !hollow)
    return (
      <span className="avatar" data-animal={animal} style={{ width: size, height: size, ["--animal" as string]: animalColour(animal) }} aria-hidden="true">
        <img src={animalUrl(animal)} width={Math.round(size * 0.74)} height={Math.round(size * 0.74)} alt="" draggable={false} />
      </span>
    );
  // Two letters fit comfortably; a third (two people with the same initials) or an emoji gets a little less room each.
  const scale = [...text].length > 2 ? 0.32 : 0.38;
  return (
    <span className="avatar" data-hollow={hollow ? "" : undefined} style={{ width: size, height: size, fontSize: Math.round(size * scale) }} aria-hidden="true">
      {text}
    </span>
  );
}

/** The animals to choose from: tap one and it's yours. */
export function AnimalPicker({ value, onChange, label }: { value?: string; onChange: (animal: Animal) => void; label: string }) {
  return (
    <ul className="animals" role="radiogroup" aria-label={label}>
      {ANIMALS.map(([id]) => (
        <li key={id}>
          <button type="button" role="radio" aria-checked={id === value} aria-label={id.replace(/-face$/, "")} onClick={(e) => (onChange(id), boop(e.currentTarget.firstElementChild, "scale(1.18) rotate(-6deg)"))}>
            <Avatar text="" animal={id} size={48} />
          </button>
        </li>
      ))}
    </ul>
  );
}

/**
 * One of the objects that stand for expenses. Tap it and it wobbles: it's a thing, not a label. `id` is a
 * concept ("coffee", or an old Fluent id), in one of its variants. Up to 48 px it's the 128 px file (crisp
 * on a 3× screen at list size), bigger the 256; that one is kept the first time it's seen, so the very
 * first time it's wanted with no network it falls back to the 128. With no network in the app's very
 * first minute it may not be on the device at all; then there's a gap, not a broken image.
 */
export function Thing({ id, variant = 0, size = 40, still }: { id: string; variant?: number; size?: number; still?: boolean }) {
  const concept = conceptOf(id) ?? DEFAULT_OBJECT;
  const picture = { concept, variant };
  const small = objectUrl(picture, 128);
  const src = size > 48 ? objectUrl(picture, 256) : small;
  return (
    <img
      className="thing"
      src={src}
      width={size}
      height={size}
      alt=""
      draggable={false}
      decoding="async"
      data-object={concept}
      data-variant={variant || undefined}
      data-fluent={src.includes("/v1/") ? undefined : ""}
      onError={(e) => (e.currentTarget.src.endsWith(".256.webp") ? (e.currentTarget.src = small) : (e.currentTarget.style.visibility = "hidden"))}
      onLoad={(e) => (e.currentTarget.style.visibility = "")}
      onPointerDown={still ? undefined : (e) => boop(e.currentTarget)}
    />
  );
}

export const CURRENCIES = ["EUR", "USD", "GBP", "CHF", "JPY", "SEK", "NOK", "DKK", "PLN", "CZK", "HUF", "CAD", "AUD", "NZD", "TRY", "THB", "VND", "IDR", "INR", "KRW", "CNY", "HKD", "SGD", "MXN", "BRL", "ZAR", "AED", "ILS", "MAD", "EGP"];

export function CurrencySelect({ value, onChange }: { value: string; onChange: (currency: string) => void }) {
  const names = new Intl.DisplayNames(wordLocale(), { type: "currency" });
  const options = CURRENCIES.includes(value) ? CURRENCIES : [value, ...CURRENCIES];
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} aria-label={t("field.currency")}>
      {options.map((c) => (
        <option key={c} value={c}>
          {c} · {names.of(c)}
        </option>
      ))}
    </select>
  );
}
