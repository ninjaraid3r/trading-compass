import { addCalendarDays, easternInstant, easternParts, weekdayInZone } from "./eastern-time";

export type LevelBar = { time: number; high: number; low: number; open: number; close: number };

export type RangeLevel = {
  id: string;
  label: string;
  high: number | null;
  low: number | null;
  points: number | null;
  tookHigh: boolean;
  tookLow: boolean;
};

function cashDate(now: Date) {
  const parts = easternParts(now);
  return parts.hour * 60 + parts.minute >= 18 * 60
    ? addCalendarDays(parts.year, parts.month, parts.day, 1)
    : parts;
}

function previousWeekday(year: number, month: number, day: number) {
  let cursor = addCalendarDays(year, month, day, -1);
  for (let i = 0; i < 4; i++) {
    const weekday = weekdayInZone(cursor.year, cursor.month, cursor.day, "America/New_York");
    if (weekday !== "Sat" && weekday !== "Sun") return cursor;
    cursor = addCalendarDays(cursor.year, cursor.month, cursor.day, -1);
  }
  return cursor;
}

function bounds(now: Date) {
  const cash = cashDate(now);
  const prior = previousWeekday(cash.year, cash.month, cash.day);
  const evening = addCalendarDays(cash.year, cash.month, cash.day, -1);
  return {
    overnight: {
      start: easternInstant(prior.year, prior.month, prior.day, 16, 15),
      end: easternInstant(cash.year, cash.month, cash.day, 9, 30),
    },
    beforeAsia: {
      start: easternInstant(prior.year, prior.month, prior.day, 16, 15),
      end: easternInstant(evening.year, evening.month, evening.day, 18, 0),
    },
    asia: {
      start: easternInstant(evening.year, evening.month, evening.day, 18, 0),
      end: easternInstant(cash.year, cash.month, cash.day, 1, 30),
    },
    london: {
      start: easternInstant(cash.year, cash.month, cash.day, 1, 30),
      end: easternInstant(cash.year, cash.month, cash.day, 6, 0),
    },
    opening: {
      start: easternInstant(cash.year, cash.month, cash.day, 9, 30),
      end: easternInstant(cash.year, cash.month, cash.day, 10, 0),
    },
    pmOpening: {
      start: easternInstant(cash.year, cash.month, cash.day, 13, 30),
      end: easternInstant(cash.year, cash.month, cash.day, 14, 0),
    },
  };
}

function measure(bars: LevelBar[], start: Date, end: Date, now: Date) {
  const startSec = Math.floor(start.getTime() / 1000);
  const endSec = Math.floor(Math.min(end.getTime(), now.getTime()) / 1000);
  const matched = bars.filter((bar) => bar.time >= startSec && bar.time < endSec && bar.high >= bar.low);
  if (matched.length === 0) return { high: null, low: null, points: null };
  const high = Math.max(...matched.map((bar) => bar.high));
  const low = Math.min(...matched.map((bar) => bar.low));
  return { high, low, points: Number((high - low).toFixed(2)) };
}

function took(current: { high: number | null; low: number | null }, prior: { high: number | null; low: number | null }) {
  return {
    tookHigh: current.high != null && prior.high != null && current.high > prior.high,
    tookLow: current.low != null && prior.low != null && current.low < prior.low,
  };
}

/** Opening range, overnight range, and Asia/London levels from reported bars. */
export function sessionLevels(bars: LevelBar[], now: Date): RangeLevel[] {
  const window = bounds(now);
  const overnight = measure(bars, window.overnight.start, window.overnight.end, now);
  const beforeAsia = measure(bars, window.beforeAsia.start, window.beforeAsia.end, now);
  const asia = measure(bars, window.asia.start, window.asia.end, now);
  const london = measure(bars, window.london.start, window.london.end, now);
  const opening = measure(bars, window.opening.start, window.opening.end, now);
  const pmOpening = measure(bars, window.pmOpening.start, window.pmOpening.end, now);
  return [
    { id: "overnight", label: "OVERNIGHT 4:15 PM–9:30 AM", ...overnight, tookHigh: false, tookLow: false },
    { id: "asia", label: "ASIA", ...asia, ...took(asia, beforeAsia) },
    { id: "london", label: "LONDON", ...london, ...took(london, asia) },
    { id: "opening", label: "OPENING RANGE 9:30–10:00", ...opening, ...took(opening, london) },
    { id: "pm-opening", label: "PM OPENING RANGE 1:30–2:00", ...pmOpening, tookHigh: false, tookLow: false },
  ];
}

export function chartLevels(levels: RangeLevel[]): { price: number; title: string }[] {
  const lines: { price: number; title: string }[] = [];
  for (const level of levels) {
    if (level.high != null) lines.push({ price: level.high, title: `${level.label} HIGH` });
    if (level.low != null) lines.push({ price: level.low, title: `${level.label} LOW` });
  }
  return lines;
}
