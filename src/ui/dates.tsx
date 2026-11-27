import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { today } from "../core/index.ts";
import { t, wordLocale } from "../i18n";
import { BackIcon } from "./icons";

const iso = (d: Date) => today(d);
const at = (date: string) => {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  return new Date(y, m - 1, d);
};
const shift = (date: string, days: number) => {
  const d = at(date);
  d.setDate(d.getDate() + days);
  return iso(d);
};

/** Where the week starts for the people this is written for: Monday for most, Sunday or Saturday for some. 0 is Sunday. */
function weekStart(locale: string): number {
  try {
    const l = new Intl.Locale(locale) as Intl.Locale & { getWeekInfo?: () => { firstDay: number }; weekInfo?: { firstDay: number } };
    const first = (l.getWeekInfo?.() ?? l.weekInfo)?.firstDay;
    if (first) return first % 7;
    // Firefox doesn't say: the places that start on Sunday, by region.
    const region = l.maximize().region ?? "";
    return ["US", "CA", "MX", "BR", "JP", "KR", "IL", "IN", "AU", "PH", "CO", "PE", "VE", "ZA", "TW", "HK", "TH"].includes(region) ? 0 : 1;
  } catch {
    return 1;
  }
}

const capital = (text: string) => text.charAt(0).toLocaleUpperCase() + text.slice(1);

/**
 * The day something happened: a step of a tray, like who paid. It rarely matters, so the likely answers
 * come first (today, yesterday, the days before by name), and a month to look through is under them.
 * Nothing after today. With a keyboard the arrows move through the days and Enter picks.
 */
export function DateStep({ value, onPick }: { value: string; onPick: (date: string) => void }) {
  const locale = wordLocale();
  const now = today();
  const [month, setMonth] = useState(() => value.slice(0, 7));
  const [cursor, setCursor] = useState(value);
  const grid = useRef<HTMLDivElement>(null);
  const swipe = useRef<{ x: number; y: number }>(null);

  const [year, monthIndex] = month.split("-").map(Number) as [number, number];
  const first = new Date(year, monthIndex - 1, 1);
  const days = new Date(year, monthIndex, 0).getDate();
  const start = weekStart(locale);
  const lead = (first.getDay() - start + 7) % 7;
  const weekday = new Intl.DateTimeFormat(locale, { weekday: "long" });
  const narrow = new Intl.DateTimeFormat(locale, { weekday: "narrow" });
  const full = new Intl.DateTimeFormat(locale, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const title = capital(new Intl.DateTimeFormat(locale, { month: "long", ...(year === Number(now.slice(0, 4)) ? {} : { year: "numeric" }) }).format(first));
  // (A Sunday, to count the week's days from.)
  const names = Array.from({ length: 7 }, (_, i) => narrow.format(new Date(2023, 0, 1 + ((start + i) % 7))));
  const quick = [0, -1, -2, -3, -4].map((back) => shift(now, back));
  const latest = month >= now.slice(0, 7);

  const turn = (by: number) => {
    const next = iso(new Date(year, monthIndex - 1 + by, 1)).slice(0, 7);
    if (next > now.slice(0, 7)) return;
    setMonth(next);
    // The cursor comes along, to the same day of the month where there is one.
    const day = Math.min(Number(cursor.slice(8)), new Date(Number(next.slice(0, 4)), Number(next.slice(5)), 0).getDate());
    const moved = `${next}-${String(day).padStart(2, "0")}`;
    setCursor(moved > now ? now : moved);
  };
  /** The arrows walk the days, into the next month and the one before; never past today. */
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    if (!by) return;
    e.preventDefault();
    const next = shift(cursor, by);
    if (next > now) return;
    setCursor(next);
    setMonth(next.slice(0, 7));
    requestAnimationFrame(() => grid.current?.querySelector<HTMLElement>(`[data-day="${next}"]`)?.focus());
  };
  const swiping = {
    onPointerDown: (e: PointerEvent) => void (swipe.current = { x: e.clientX, y: e.clientY }),
    onPointerUp: (e: PointerEvent) => {
      const from = swipe.current;
      swipe.current = null;
      if (!from || e.pointerType === "mouse") return;
      const [dx, dy] = [e.clientX - from.x, e.clientY - from.y];
      if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.5) turn(dx > 0 ? -1 : 1);
    },
    onPointerCancel: () => void (swipe.current = null),
  };

  return (
    <div className="dates">
      <div className="date-quick">
        {quick.map((day, i) => (
          <button type="button" key={day} className="chip" aria-pressed={day === value} onClick={() => onPick(day)}>
            {i === 0 ? t("day.today") : i === 1 ? t("day.yesterday") : capital(weekday.format(at(day)))}
          </button>
        ))}
      </div>
      <div className="month" {...swiping}>
        <div className="month-head">
          <h3 className="month-title" aria-live="polite">
            {title}
          </h3>
          <button type="button" className="month-turn" aria-label={t("date.earlier")} onClick={() => turn(-1)}>
            <BackIcon size={18} />
          </button>
          <button type="button" className="month-turn" data-later="" aria-label={t("date.later")} disabled={latest} onClick={() => turn(1)}>
            <BackIcon size={18} />
          </button>
        </div>
        <div className="month-days" aria-hidden="true">
          {names.map((n, i) => (
            <span key={i}>{n}</span>
          ))}
        </div>
        <div className="month-grid" ref={grid} role="group" aria-label={title} onKeyDown={onKeyDown} key={month}>
          {Array.from({ length: lead }, (_, i) => (
            <span key={`lead-${i}`} />
          ))}
          {Array.from({ length: days }, (_, i) => {
            const day = `${month}-${String(i + 1).padStart(2, "0")}`;
            return (
              <button type="button" key={day} className="day-cell" data-day={day} data-today={day === now ? "" : undefined} aria-pressed={day === value} aria-label={full.format(at(day))} disabled={day > now} tabIndex={day === cursor ? 0 : -1} onClick={() => onPick(day)} onFocus={() => setCursor(day)}>
                {i + 1}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
