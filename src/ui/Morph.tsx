import { AnimatePresence, motion } from "motion/react";
import { useRef } from "react";
import { useTier } from "../platform/tier";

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
