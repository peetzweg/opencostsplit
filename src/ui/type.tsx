import NumberFlow from "@number-flow/react";
import { AnimatePresence, motion } from "motion/react";
import { useLayoutEffect, useRef } from "react";
import { currencyDigits } from "../core/index.ts";
import { decimalMark, money, moneyOptions, moneyStyle, numberLocale } from "../i18n";
import { useTier } from "../tier";

const sharedStart = (a: string, b: string) => {
  let n = 0;
  while (n < a.length && n < b.length && a[n] === b[n]) n++;
  return n;
};

/**
 * A label that changes by letting go of the letters it no longer needs and keeping the ones it does:
 * "Add €42.50" becomes "Add €42.80" with "Add €42." standing still. Letters are matched by which
 * occurrence of the letter they are, so shared ones slide instead of being redrawn.
 *
 * Only between labels that begin the same way. Two that share nothing ("Who paid?" and "New expense",
 * "Next" and "Add €42.50") would pass through a jumble of both on the way, so those simply change, with
 * a short fade. (Seen frame by frame.) And only when the label itself changes: when the button it's on
 * moves, the letters go with it, instead of each one making its own way there.
 */
export function Morph({ text }: { text: string }) {
  const full = useTier() === "full";
  const last = useRef({ text, turn: 0 });
  if (last.current.text !== text) last.current = { text, turn: sharedStart(last.current.text, text) >= 3 ? last.current.turn : last.current.turn + 1 };
  const { turn } = last.current;
  // A slow phone gets the new label at once: a spring per letter is the first thing to stutter.
  if (!full) return <span className="morph">{text}</span>;
  const seen = new Map<string, number>();
  const letters = [...text].map((char) => {
    const n = seen.get(char) ?? 0;
    seen.set(char, n + 1);
    return { char, key: `${char}${n}` };
  });
  return (
    <span className="morph" key={turn} data-swapped={turn > 0 ? "" : undefined}>
      <span className="sr-only">{text}</span>
      <AnimatePresence mode="popLayout" initial={false}>
        {letters.map(({ char, key }) => (
          <motion.span key={key} layout="position" layoutDependency={text} aria-hidden="true" initial={{ opacity: 0, transform: "scale(0.7)" }} animate={{ opacity: 1, transform: "scale(1)" }} exit={{ opacity: 0, transform: "scale(0.7)" }} transition={{ type: "spring", bounce: 0, duration: 0.4 }}>
            {char === " " ? "\u00a0" : char}
          </motion.span>
        ))}
      </AnimatePresence>
    </span>
  );
}

/**
 * An amount of money whose digits roll to the new value when it changes (on a phone that can draw
 * that smoothly; otherwise it just changes). `sign` writes a plus in
 * front of what's owed to you. The plain text is on `data-text`, for tests and for copying.
 */
export function Money({ minor, currency, sign = false, className, testId }: { minor: number; currency: string; sign?: boolean; className?: string; testId?: string }) {
  const digits = currencyDigits(currency);
  const format = moneyOptions(currency, sign);
  const locale = numberLocale();
  const text = money(minor, currency, sign);
  const full = useTier() === "full";
  return (
    <span className={className ? `money ${className}` : "money"} data-testid={testId} data-text={text}>
      {full ? (
        <>
          <span className="sr-only">{text}</span>
          <NumberFlow value={minor / 10 ** digits} locales={locale} format={format} willChange aria-hidden="true" />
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
  const places = useRef<number[]>(undefined);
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
    const before = places.current;
    places.current = laid;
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
    <span ref={root} className="typed" data-empty={text === "" ? "" : undefined} data-quiet={quiet ? "" : undefined} data-text={text} data-shown={shown}>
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
