import { useEffect, useState } from "react";
import { lastName } from "spaces-kit/client";
import { APP_NAME } from "../../app.config";
import { rich, t } from "../i18n";
import { iconImage, useIcon } from "../icon";
import { haptic } from "../platform/haptics";
import { readLocal, writeLocal } from "../platform/local";
import { arriveMoved, MoveError, moveAgainUrl, moveGroups, moving, NEW_HOST, NEW_ORIGIN, openOutside, plan, WELCOME_KEY } from "../platform/move";
import { parseMove } from "../platform/move-link";
import { isIosSafari, usePwa } from "../platform/pwa";
import { go } from "../platform/router";
import { createStore, useStore } from "../platform/store";
import { InstallSteps } from "./install";
import { Screen } from "./Screen";
import { refusal } from "./refusals";
import { Thing } from "./Thing";
import { toast } from "./toast";

/*
 * The app moved to its own domain (platform/move.ts). On the old address: one tap moves the groups, and the
 * app on a Home Screen says where it is now. On the new one: the groups arrive, and whoever came from the
 * Home Screen is shown how to put it there again.
 */

const host = <b className="nowrap">{NEW_HOST}</b>;

/** On the old address, with groups here: what moving does, and the one button. The inside of a tray. */
export function MoveTray({ onClose }: { onClose: () => void }) {
  const installed = usePwa((s) => s.installed);
  const [counts, setCounts] = useState<{ local: number; gone: number; movable: number }>();
  const [state, setState] = useState<{ busy?: boolean; error?: string }>({});
  useEffect(() => {
    void plan().then((p) => setCounts({ local: p.local.length, gone: p.gone.length, movable: p.members.length + p.local.length + p.views.length }));
  }, []);
  // Nothing here to move (an app on a Home Screen with no groups): only where the app is now.
  if (counts?.movable === 0) return <MovedTray />;
  async function move() {
    setState({ busy: true });
    try {
      await moveGroups(lastName.get() || t("person.someone"));
      haptic();
      // From the Home Screen the browser has it now, and this stays: it says where the app is.
      if (installed) setState({});
    } catch (e) {
      const why = e instanceof MoveError ? e.why : navigator.onLine ? "server" : "offline";
      // The server refused the link (made too fast): its own sentence, as the kit now throws it.
      setState({ error: why === "offline" ? t("error.offline") : (refusal(e) ?? t(why === "unsent" ? "move.unsent" : "move.server")) });
    }
  }
  return (
    <div className="stack">
      <p className="tray-text">{rich("move.text", { host })}</p>
      {counts && counts.local > 0 && <p className="tray-text">{t("move.local", { n: counts.local })}</p>}
      {counts && counts.gone > 0 && <p className="footnote">{t("move.gone", { n: counts.gone })}</p>}
      <button className="button primary" disabled={state.busy || !counts} onClick={() => void move()}>
        {state.busy ? t("move.moving") : t("move.button")}
      </button>
      {installed && <p className="footnote center">{t(isIosSafari ? "move.ios" : "move.other", { app: APP_NAME, host: NEW_HOST })}</p>}
      {state.error && <p className="error-text center">{state.error}</p>}
      <button className="text-button" onClick={onClose}>
        {t("move.later")}
      </button>
    </div>
  );
}

/** The app on a Home Screen, on the old address, after its groups went: where it is now, and that this icon can go. The inside of a tray. */
export function MovedTray() {
  const [again, setAgain] = useState(false);
  const [any, setAny] = useState(false);
  useEffect(() => {
    void plan().then((p) => setAny(p.members.length + p.local.length + p.views.length > 0));
  }, []);
  if (again) return <MoveTray onClose={() => setAgain(false)} />;
  return (
    <div className="stack">
      <p className="tray-text">{rich(isIosSafari ? "moved.ios" : "moved.other", { host })}</p>
      <button className="button primary" onClick={() => openOutside()}>
        {isIosSafari ? t("moved.safari") : t("moved.open", { host: NEW_HOST })}
      </button>
      {any && (
        <button className="text-button" onClick={() => setAgain(true)}>
          {t("moved.again")}
        </button>
      )}
    </div>
  );
}

/** On the old address, in the list: the move, until it's done; on a Home Screen, where the app is now. Opens the tray. */
export function MoveHint({ onOpen, empty }: { onOpen: () => void; empty: boolean }) {
  const moved = useStore(moving, (s) => s.moved) || empty;
  const icon = useIcon();
  return (
    <aside className="hint move-hint">
      <button className="hint-main" onClick={onOpen}>
        <img src={iconImage(icon)} alt="" />
        <span>{moved ? t("moved.hint", { app: APP_NAME, host: NEW_HOST }) : t("move.hint", { app: APP_NAME })}</span>
      </button>
    </aside>
  );
}

/** The tray's title on the old address. */
export const moveTitle = () => t("move.title", { app: APP_NAME });

// ---- the new address ----

/** Brought in once, however often the screen is drawn (StrictMode draws it twice). */
let arrival: { hash: string; done: ReturnType<typeof arriveMoved> } | undefined;

/** `/moved#…`: the groups from the old address arrive. Nothing to press: this link is made and opened in one tap there. */
export function Moved() {
  const [move] = useState(() => parseMove(location.href));
  const [result, setResult] = useState<Awaited<ReturnType<typeof arriveMoved>>>();
  const [error, setError] = useState<string>();
  useEffect(() => {
    if (!move) return void go("/", { replace: true });
    if (arrival?.hash !== location.hash) arrival = { hash: location.hash, done: arriveMoved(move) };
    let stale = false;
    arrival.done.then(
      (r) => {
        if (stale) return;
        if (r.failed) return setResult(r);
        haptic();
        if (move.fromApp) {
          // Came from the app on a Home Screen: the list, with how to add it here (WelcomeTray). A new icon is
          // only read by "Add to Home Screen" as the page loads: then the page is loaded again.
          writeLocal(WELCOME_KEY, "1");
          if (r.iconChanged && isIosSafari) return location.replace("/");
          welcome.set({ open: true });
          return go("/", { replace: true });
        }
        toast(t("arrived.toast", { n: r.added + r.already, app: APP_NAME, host: NEW_HOST }), 3200);
        go(move.then ?? "/", { replace: true });
      },
      (e: Error) => !stale && setError(navigator.onLine ? e.message : t("error.offline")),
    );
    return () => {
      stale = true;
    };
  }, [move]);
  return (
    <Screen backTo="/" busy={!result && !error}>
      <section className="empty" aria-busy={!result && !error}>
        <Thing id="luggage" size={88} />
        <h2>{t(result ? "arrived.title" : error ? "arrived.error" : "arrived.busy")}</h2>
        {result && (
          <>
            <p>
              {result.added + result.already > 0 && `${t("arrive.added", { n: result.added + result.already })} `}
              {t("arrived.failed", { n: result.failed })}
            </p>
            <a className="button primary" href={moveAgainUrl()}>
              {t("arrived.again")}
            </a>
            <button className="text-button" onClick={() => go("/", { replace: true })}>
              {t("arrive.show")}
            </button>
          </>
        )}
        {error && (
          <>
            <p className="error-text">{error}</p>
            <a className="button primary" href={moveAgainUrl()}>
              {t("arrived.again")}
            </a>
          </>
        )}
      </section>
    </Screen>
  );
}

/** After a move from a Home Screen: say how to put the app there again, until it's there or the tray is closed. */
export const welcome = createStore({ open: Boolean(readLocal(WELCOME_KEY)) && !matchMedia("(display-mode: standalone)").matches && location.origin === NEW_ORIGIN });

/** The inside of the tray that says the groups are here and how to add the app again. */
export function WelcomeTray() {
  return (
    <div className="stack">
      <p className="tray-text">{t(isIosSafari ? "arrived.ios" : "arrived.other", { app: APP_NAME })}</p>
      <InstallSteps />
    </div>
  );
}
export const closeWelcome = () => (writeLocal(WELCOME_KEY, null), welcome.set({ open: false }));
export const welcomeTitle = () => t("arrived.title");
