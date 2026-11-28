import { useEffect, useRef, useState, type CSSProperties } from "react";
import { t } from "../../i18n";
import { Avatar } from "../Avatar";
import type { Group } from "./group";
import { DrawnCheck } from "../icons";
import { Money } from "../Money";
import { heroOf } from "../../view/hero";

/**
 * The one thing the screen is for: where you stand, in the biggest type on it. A label, the figure, and
 * at most one short line: who it goes to or comes from. The figure is your balance, red with a minus when
 * you owe and green with a plus when you're owed (`view/balance.ts`); the label stays, for whoever doesn't
 * read the colour or the sign. Nothing else: what everyone paid and the group's
 * total are under Balances. When the last debt in the group is paid while you watch, it gets its moment:
 * the figure rolls down to nothing, a check draws itself, and everyone hops. Once; after that it's just
 * "All settled".
 */
export function Hero({ group, fade }: { group: Group; fade?: string }) {
  const { net, me, state, watching, currency, people } = group;
  const { label, amount, signed, word, allSettled, with: settlesWith } = heroOf({ net, me, watching, people: people.length, state });
  const was = useRef(allSettled);
  const [moment, setMoment] = useState(false);
  useEffect(() => {
    // (Settled in the tray, the moment was the tray's: it isn't played a second time behind it.)
    if (allSettled && !was.current && !document.querySelector(".tray-layer")) setMoment(true);
    if (!allSettled) setMoment(false);
    was.current = allSettled;
  }, [allSettled]);
  // The figure as text. When it's an amount, how long it is: a long one is set smaller, so it always fits its line.
  const figure = amount !== undefined ? group.money(amount, signed) : t(word!);
  return (
    <section className="hero" data-moment={moment ? "" : undefined} data-fade={fade}>
      <div className="hero-label">{t(label)}</div>
      <div className="hero-figure" data-testid="my-balance" data-text={figure} style={amount === undefined ? undefined : ({ "--chars": figure.length } as CSSProperties)}>
        {amount !== undefined ? (
          <Money minor={amount} currency={currency} sign={signed} balance={signed} />
        ) : word === "hero.allSettled" ? (
          <span className="hero-settled">
            {t("hero.allSettled")} <DrawnCheck size={44} />
          </span>
        ) : (
          <span className="hero-settled">{t("hero.youSettled")}</span>
        )}
      </div>
      {settlesWith && (
        <div className="hero-with" data-testid="settles-with">
          {t(settlesWith.key, { count: settlesWith.count, name: group.name(settlesWith.other) })}
        </div>
      )}
      {allSettled && !watching && (
        <div className="hero-crowd" aria-hidden="true">
          {people.slice(0, 8).map((m, i) => (
            <span key={m.id} style={{ animationDelay: `${500 + i * 70}ms` }}>
              <Avatar {...group.face(m.id)} size={32} />
            </span>
          ))}
        </div>
      )}
    </section>
  );
}
