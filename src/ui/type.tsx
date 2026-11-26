import NumberFlow from "@number-flow/react";
import { AnimatePresence, motion } from "motion/react";
import { currencyDigits } from "../core/index.ts";
import { useTier } from "../tier";

/**
 * A label that changes by letting go of the letters it no longer needs and keeping the ones it does:
 * "Add expense" becomes "Add €42.50" with "Add" standing still. Letters are matched by which
 * occurrence of the letter they are, so shared ones slide instead of being redrawn.
 */
export function Morph({ text }: { text: string }) {
  const full = useTier() === "full";
  // A slow phone gets the new label at once: a spring per letter is the first thing to stutter.
  if (!full) return <span className="morph">{text}</span>;
  const seen = new Map<string, number>();
  const letters = [...text].map((char) => {
    const n = seen.get(char) ?? 0;
    seen.set(char, n + 1);
    return { char, key: `${char}${n}` };
  });
  return (
    <span className="morph">
      <span className="sr-only">{text}</span>
      <AnimatePresence mode="popLayout" initial={false}>
        {letters.map(({ char, key }) => (
          <motion.span key={key} layout="position" aria-hidden="true" initial={{ opacity: 0, transform: "scale(0.7)" }} animate={{ opacity: 1, transform: "scale(1)" }} exit={{ opacity: 0, transform: "scale(0.7)" }} transition={{ type: "spring", bounce: 0, duration: 0.4 }}>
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
  const format = { style: "currency", currency, signDisplay: sign ? "exceptZero" : "auto" } as const;
  const text = new Intl.NumberFormat(undefined, format).format(minor / 10 ** digits);
  const full = useTier() === "full";
  return (
    <span className={className ? `money ${className}` : "money"} data-testid={testId} data-text={text}>
      {full ? (
        <>
          <span className="sr-only">{text}</span>
          <NumberFlow value={minor / 10 ** digits} format={format} willChange aria-hidden="true" />
        </>
      ) : (
        text
      )}
    </span>
  );
}

/** The decimal mark people here type and read. */
export const decimalMark = new Intl.NumberFormat().formatToParts(1.5).find((p) => p.type === "decimal")?.value ?? ".";

/**
 * An amount as it's being typed on the keypad: "12." and "12.5" are shown as typed, the thousands
 * separators move into place as the number grows, and each new digit rolls in. `text` is plain
 * digits with a "." for the decimal mark. `caret` marks it as where the next key goes: there is one
 * caret on screen at a time, so it's only set while nothing else has the keyboard.
 */
export function Typed({ text, sign, quiet, caret = false }: { text: string; sign: string; quiet?: boolean; caret?: boolean }) {
  const [, decimals] = text.split(".");
  const typedDecimals = decimals?.length ?? 0;
  const format = { minimumFractionDigits: typedDecimals, maximumFractionDigits: typedDecimals };
  const dot = text.endsWith(".") ? decimalMark : "";
  const shown = new Intl.NumberFormat(undefined, format).format(Number(text) || 0) + dot;
  const full = useTier() === "full";
  return (
    <span className="typed" data-empty={text === "" ? "" : undefined} data-quiet={quiet ? "" : undefined} data-text={text} data-shown={shown}>
      <span className="typed-sign">{sign}</span>
      {full ? (
        <>
          <span className="sr-only">{shown}</span>
          <NumberFlow value={Number(text) || 0} format={format} suffix={dot || undefined} willChange aria-hidden="true" />
        </>
      ) : (
        <span className="typed-plain">{shown}</span>
      )}
      {/* Always there, so the digits don't shift when it shows; seen only where the typing goes. */}
      <span className="caret" data-on={caret ? "" : undefined} aria-hidden="true" />
    </span>
  );
}
