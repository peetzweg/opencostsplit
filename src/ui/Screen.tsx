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
