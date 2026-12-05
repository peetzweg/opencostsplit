import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { t } from "../i18n";
import { back, restoredScroll } from "../platform/router";
import { BackIcon } from "./icons";

/**
 * A screen: a large title that scrolls away under a bar, the content, and optionally a button that
 * floats at the bottom. The bar is clear until something scrolls under it. `inline` keeps the title in
 * the bar, for a screen whose content has a headline of its own. `flies` marks the title as the one
 * that travels here from the list of groups (see the router). `loading` holds the
 * screen back for a moment when it's navigated to, so it arrives with its content. `enter` says how
 * it arrives when it was gone to from inside the app (the router's `Entrance`; styles/arriving.css).
 * `dock` is the floating button; `null` keeps its place with nothing in it, for a screen whose button
 * comes and goes (a group's tabs). `dockKey` says which button it is: when it changes, the old one
 * slides off the bottom of the screen and the new one comes up (`Dock`).
 */
export function Screen({ title, inline, flies, subtitle, onBack, backTo, action, dock, dockKey, children, busy, loading, enter }: { enter?: string; title?: ReactNode; inline?: boolean; flies?: boolean; subtitle?: ReactNode; onBack?: () => void; backTo?: string; action?: ReactNode; dock?: ReactNode; dockKey?: string; children?: ReactNode; busy?: boolean; loading?: boolean }) {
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
      <main className="scroll" ref={scroll} onScroll={(e) => setScrolled(e.currentTarget.scrollTop > (title && !inline ? 30 : 4))} data-dock={dock !== undefined ? "" : undefined}>
        {title && !inline && (
          <div className="title-block">
            <h1 className="large-title">{flies ? <span className="fly-name" data-fly-to="">{title}</span> : title}</h1>
            {subtitle}
          </div>
        )}
        {children}
      </main>
      {dock !== undefined && <Dock slot={dock === null ? undefined : (dockKey ?? "")}>{dock}</Dock>}
    </div>
  );
}

/**
 * The floating button, and the one it replaces. When the slot changes (another tab, another action), the
 * button that was there stays in the page just long enough to slide off the bottom of the screen, and
 * the new one comes up after it (styles/screen.css). Only one is ever leaving: changed again in a hurry,
 * the one before last is simply dropped. Nothing moves when the screen first appears: the button is
 * just there, and only a change is animated.
 */
function Dock({ slot, children }: { slot: string | undefined; children: ReactNode }) {
  type Shown = { slot: string; children: ReactNode };
  const [state, setState] = useState<{ slot?: string; leaving?: Shown; changed: boolean }>({ slot, changed: false });
  // What was on screen as of the last render: what leaves when the slot changes.
  const last = useRef<Shown | undefined>(slot === undefined ? undefined : { slot, children });
  // In the screen's first moments (a group put back on the tab it was on, its data arriving) a change is no
  // one's doing: the button is simply what it is. Only a change after that, a tab tapped, is animated.
  const settled = useSettled() !== undefined;
  if (state.slot !== slot) setState({ slot, changed: settled, leaving: settled && last.current && last.current.slot !== slot ? last.current : undefined });
  useLayoutEffect(() => {
    last.current = slot === undefined ? undefined : { slot, children };
  });
  const leaving = state.leaving;
  useEffect(() => {
    if (!leaving) return;
    // A little longer than its slide (styles/screen.css). A timer, not the transition's end: that never comes in a hidden window.
    const timer = setTimeout(() => setState((s) => (s.leaving === leaving ? { ...s, leaving: undefined } : s)), 200);
    return () => clearTimeout(timer);
  }, [leaving]);
  // One element per button, keyed by what it is, leaving or not, and always in the same order: a tab tapped
  // back before its button is gone gets the same element back, and the slide turns round from where it
  // is (a transition, styles/screen.css). Moved or made anew, it would jump back up and start again.
  const slots = [...(leaving ? [{ key: leaving.slot, children: leaving.children, leaving: true }] : []), ...(slot !== undefined ? [{ key: slot, children, leaving: false }] : [])].sort((a, b) => (a.key < b.key ? -1 : 1));
  return (
    <footer className="dock" data-empty={slot === undefined ? "" : undefined}>
      {slots.map((s) =>
        s.leaving ? (
          <div className="dock-slot" key={s.key} data-leaving="" inert aria-hidden="true">
            {s.children}
          </div>
        ) : (
          <div className="dock-slot" key={s.key} data-enter={state.changed ? "" : undefined}>
            {s.children}
          </div>
        ),
      )}
    </footer>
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
