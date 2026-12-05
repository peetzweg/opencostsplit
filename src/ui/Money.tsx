import NumberFlow from "@number-flow/react";
import { useLayoutEffect, useRef, type CSSProperties } from "react";
import { currencyDigits } from "../core/index.ts";
import { decimalMark, leadingSign, money, moneyOptions, moneyStyle, numberLocale } from "../i18n";
import { useTier } from "../platform/tier";
import { balanceOf } from "../view/balance";

/**
 * About how wide an amount is set, in ems of its own size: what a figure needs to fit its line
 * (styles/money.css). Measured in Bricolage at 800 with tabular figures (2026-12-05): a digit 0.6, a
 * separator 0.2, a sign or a letter (a currency's code) about 0.72. Counting every character as a digit
 * overshot by a sixth, and "€1,234.50" came out at 54 px instead of 64.
 */
const ems = (text: string) => [...text].reduce((sum, c) => sum + (/\d/.test(c) ? 0.6 : /[.,'\s\u00a0\u202f]/.test(c) ? 0.2 : 0.72), 0);

/**
 * An amount of money whose digits roll to the new value when it changes (on a phone that can draw
 * that smoothly; otherwise it just changes). `sign` writes a plus in front of what's owed to you, and a
 * minus is always a real one. `balance` marks it as someone's balance, the one place colour means
 * something (`balanceOf`). The plain text is on `data-text`, for tests and for copying.
 */
export function Money({ minor, currency, sign = false, balance = false, className, testId }: { minor: number; currency: string; sign?: boolean; balance?: boolean; className?: string; testId?: string }) {
  const digits = currencyDigits(currency);
  const locale = numberLocale();
  const text = money(minor, currency, sign);
  // The rolling digits write Intl's hyphen for a minus: the sign goes in front of them as ours instead.
  const lead = leadingSign(minor, currency, sign);
  const format = lead === undefined ? moneyOptions(currency, sign) : { ...moneyOptions(currency, sign), signDisplay: "never" as const };
  const full = useTier() === "full";
  return (
    <span className={className ? `money ${className}` : "money"} data-testid={testId} data-text={text} data-balance={balance ? balanceOf(minor) : undefined} style={{ "--ems": ems(text) } as CSSProperties}>
      {full ? (
        <>
          <span className="sr-only">{text}</span>
          <NumberFlow value={(lead === undefined ? minor : Math.abs(minor)) / 10 ** digits} locales={locale} format={format} prefix={lead || undefined} willChange aria-hidden="true" />
        </>
      ) : (
        text
      )}
    </span>
  );
}

/**
 * An amount as it's being typed on the keypad: "12." and "12.5" are shown as typed, the thousands
 * separators move into place as the number grows, and each new digit rolls in. `text` is plain
 * digits with a "." for the decimal mark, whatever the mark is in the app's language; the currency's
 * sign goes where that language writes it, as far from the number ("$12.5" in English, "12,5 €" in
 * German and Spanish), from the same format as every other amount (`moneyStyle`). `caret` marks it as where the next key goes: there is one
 * caret on screen at a time, so it's only set while nothing else has the keyboard.
 */
export function Typed({ text, currency, quiet, caret = false }: { text: string; currency: string; quiet?: boolean; caret?: boolean }) {
  const locale = numberLocale();
  const { sign, signAfter, gap } = moneyStyle(currency);
  const [, decimals] = text.split(".");
  const typedDecimals = decimals?.length ?? 0;
  const format = { minimumFractionDigits: typedDecimals, maximumFractionDigits: typedDecimals };
  const dot = text.endsWith(".") ? decimalMark() : "";
  const shown = new Intl.NumberFormat(locale, format).format(Number(text) || 0) + dot;
  const full = useTier() === "full";
  const root = useRef<HTMLSpanElement>(null);
  const places = useRef<{ shown: string; laid: number[] }>(undefined);
  // The digits glide to their new places when the number gets wider or narrower; the sign in front and
  // the caret behind are ours, and would jump there at once. They're moved the same way, over the same
  // time. (Seen frame by frame: "$" and the caret snapping a few pixels while the digits slid.)
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const parts = [...el.querySelectorAll<HTMLElement>(".typed-sign, .caret")];
    const flow = el.querySelector("number-flow-react") as (HTMLElement & { transformTiming?: EffectTiming }) | null;
    // Where each one is laid out (transforms don't count), and how far a move still under way has it from there.
    const laid = parts.map((part) => part.offsetLeft);
    const before = places.current?.shown === shown ? undefined : places.current?.laid;
    places.current = { shown, laid };
    // Only when the number changed: the figure laid out at another size (the entry as a row, a tray giving way)
    // moves as a whole, and the sign with it. (Followed, it crossed to the other side of the digits and crawled back.)
    if (!full || !flow || !before || before.length !== laid.length) return;
    parts.forEach((part, i) => {
      const under = new DOMMatrixReadOnly(getComputedStyle(part).transform).m41;
      const from = before[i]! + under - laid[i]!;
      for (const running of part.getAnimations()) if ((running as Animation & { id: string }).id === "follow") running.cancel();
      if (Math.abs(from) < 0.5) return;
      const follow = part.animate([{ transform: `translateX(${from}px)` }, { transform: "translateX(0)" }], flow.transformTiming ?? { duration: 900, easing: "cubic-bezier(0.16, 1, 0.3, 1)" });
      follow.id = "follow";
    });
  });
  return (
    <span ref={root} className="typed" data-empty={text === "" ? "" : undefined} data-quiet={quiet ? "" : undefined} data-text={text} data-shown={shown} style={{ "--ems": ems(sign + gap + shown) + 0.3 } as CSSProperties}>
      {!signAfter && (
        <span className="typed-sign">
          {sign}
          {gap}
        </span>
      )}
      {full ? (
        <>
          <span className="sr-only">{shown}</span>
          <NumberFlow value={Number(text) || 0} locales={locale} format={format} suffix={dot || undefined} willChange aria-hidden="true" />
        </>
      ) : (
        <span className="typed-plain">{shown}</span>
      )}
      {/* Always there, so the digits don't shift when it shows; seen only where the typing goes. */}
      <span className="caret" data-on={caret ? "" : undefined} aria-hidden="true" />
      {signAfter && (
        <span className="typed-sign" data-after="">
          {gap}
          {sign}
        </span>
      )}
    </span>
  );
}
