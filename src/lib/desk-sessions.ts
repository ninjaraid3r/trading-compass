import { addCalendarDays, easternInstant, easternParts, type ZonedParts } from "./eastern-time";

export type DeskWindowId = "asia" | "london" | "premarket" | "regular";

export type DeskWindow = {
  id: DeskWindowId;
  label: string;
  /** Minutes from ET midnight. Asia wraps past midnight. */
  start: number;
  end: number;
  wraps: boolean;
  note: string;
};

const m = (hour: number, minute = 0) => hour * 60 + minute;

export const DESK_WINDOWS: DeskWindow[] = [
  {
    id: "asia",
    label: "Asia",
    start: m(18),
    end: m(1, 30),
    wraps: true,
    note: "6:00 PM–1:30 AM ET",
  },
  {
    id: "london",
    label: "London",
    start: m(1, 30),
    end: m(11),
    wraps: false,
    note: "1:30–11:00 AM ET",
  },
  {
    id: "premarket",
    label: "Pre-market",
    start: m(6),
    end: m(9, 30),
    wraps: false,
    note: "6:00–9:30 AM ET · volatility often gets injected here",
  },
  {
    id: "regular",
    label: "Regular hours",
    start: m(9, 30),
    end: m(16),
    wraps: false,
    note: "9:30 AM–4:00 PM ET",
  },
];

export const NEWS_HIT_MINUTE = m(8, 30);

/** Shading for one Eastern calendar day on the intraday chart. */
export const DAY_SHADES: { id: string; start: number; end: number; color: string }[] = [
  { id: "asia-am", start: 0, end: m(1, 30), color: "var(--session-asia)" },
  { id: "london", start: m(1, 30), end: m(11), color: "var(--session-london)" },
  { id: "premarket", start: m(6), end: m(9, 30), color: "var(--session-premarket)" },
  { id: "regular", start: m(9, 30), end: m(16), color: "var(--session-nyam)" },
  { id: "asia-pm", start: m(18), end: 24 * 60, color: "var(--session-asia)" },
];

export type SessionBar = { time: number; high: number; low: number; close: number };

export type WindowStats = {
  id: DeskWindowId;
  label: string;
  note: string;
  high: number | null;
  low: number | null;
  range: number | null;
  bars: number;
  open: boolean;
  started: boolean;
  /** Eastern date the levels belong to. Prior sessions are used when this cycle has no prints yet. */
  sessionDate: string | null;
};

export type SymbolSessions = {
  symbol: string;
  last: number | null;
  windows: WindowStats[];
};

export type DeskClock = {
  current: DeskWindow | null;
  currentLabel: string;
  nextLabel: string;
  nextAt: string;
  secondsToNext: number;
  newsAt: string;
  secondsToNews: number | null;
  newsPassed: boolean;
};

function minutesOf(parts: ZonedParts): number {
  return parts.hour * 60 + parts.minute;
}

/** Cash session date, and the evening the Asia window opened. */
export function deskCycle(now: Date): { cash: ZonedParts; asiaEvening: ZonedParts } {
  const parts = easternParts(now);
  const cash =
    minutesOf(parts) >= 18 * 60 ? addCalendarDays(parts.year, parts.month, parts.day, 1) : parts;
  const asiaEvening = addCalendarDays(cash.year, cash.month, cash.day, -1);
  return { cash, asiaEvening };
}

export function windowBounds(now: Date, id: DeskWindowId): { start: Date; end: Date } {
  const { cash, asiaEvening } = deskCycle(now);
  if (id === "asia") {
    return {
      start: easternInstant(asiaEvening.year, asiaEvening.month, asiaEvening.day, 18, 0),
      end: easternInstant(cash.year, cash.month, cash.day, 1, 30),
    };
  }
  const window = DESK_WINDOWS.find((item) => item.id === id)!;
  const startHour = Math.floor(window.start / 60);
  const startMinute = window.start % 60;
  const endHour = Math.floor(window.end / 60);
  const endMinute = window.end % 60;
  return {
    start: easternInstant(cash.year, cash.month, cash.day, startHour, startMinute),
    end: easternInstant(cash.year, cash.month, cash.day, endHour, endMinute),
  };
}

export function deskClock(now: Date): DeskClock {
  const parts = easternParts(now);
  const mins = minutesOf(parts);
  let current: DeskWindow | null = null;
  if (mins >= 9 * 60 + 30 && mins < 16 * 60) current = DESK_WINDOWS[3]!;
  else if (mins >= 6 * 60 && mins < 9 * 60 + 30) current = DESK_WINDOWS[2]!;
  else if (mins >= 90 && mins < 6 * 60) current = DESK_WINDOWS[1]!;
  else if (mins >= 18 * 60 || mins < 90) current = DESK_WINDOWS[0]!;

  const { cash, asiaEvening } = deskCycle(now);
  const newsAt = easternInstant(cash.year, cash.month, cash.day, 8, 30);
  const boundaries: { label: string; at: Date }[] = [
    { label: "London", at: easternInstant(cash.year, cash.month, cash.day, 1, 30) },
    { label: "Pre-market", at: easternInstant(cash.year, cash.month, cash.day, 6, 0) },
    { label: "8:30 news", at: newsAt },
    { label: "Regular hours", at: easternInstant(cash.year, cash.month, cash.day, 9, 30) },
    { label: "Cash close", at: easternInstant(cash.year, cash.month, cash.day, 16, 0) },
    {
      label: "Asia",
      at: easternInstant(asiaEvening.year, asiaEvening.month, asiaEvening.day, 18, 0),
    },
    {
      label: "Asia",
      at: easternInstant(cash.year, cash.month, cash.day, 18, 0),
    },
  ];
  const upcoming = boundaries
    .filter((item) => item.at.getTime() > now.getTime())
    .sort((a, b) => a.at.getTime() - b.at.getTime());
  const next = upcoming[0] ?? {
    label: "Asia",
    at: easternInstant(cash.year, cash.month, cash.day, 18, 0),
  };
  const newsDelta = Math.round((newsAt.getTime() - now.getTime()) / 1000);
  return {
    current,
    currentLabel: current ? current.label : "Between sessions",
    nextLabel: next.label,
    nextAt: next.at.toISOString(),
    secondsToNext: Math.max(0, Math.round((next.at.getTime() - now.getTime()) / 1000)),
    newsAt: newsAt.toISOString(),
    secondsToNews: newsDelta > 0 ? newsDelta : null,
    newsPassed: newsDelta <= 0 && mins < 16 * 60 && mins >= 8 * 60 + 30,
  };
}

function statsFor(
  bars: SessionBar[],
  start: Date,
  end: Date,
  now: Date,
  window: DeskWindow,
): WindowStats {
  const startSec = Math.floor(start.getTime() / 1000);
  const endSec = Math.floor(end.getTime() / 1000);
  const nowSec = Math.floor(now.getTime() / 1000);
  const started = nowSec >= startSec;
  const matched = bars.filter(
    (bar) => bar.time >= startSec && bar.time < endSec && bar.time <= nowSec && bar.high >= bar.low,
  );
  const high = matched.length ? Math.max(...matched.map((bar) => bar.high)) : null;
  const low = matched.length ? Math.min(...matched.map((bar) => bar.low)) : null;
  return {
    id: window.id,
    label: window.label,
    note: window.note,
    high,
    low,
    range: high != null && low != null ? high - low : null,
    bars: matched.length,
    open: nowSec >= startSec && nowSec < endSec,
    started,
    sessionDate: null,
  };
}

export function symbolSessions(symbol: string, bars: SessionBar[], now: Date): SymbolSessions {
  const parts = easternParts(now);
  const windows = DESK_WINDOWS.map((window) => {
    for (let back = 0; back < 5; back++) {
      const day = addCalendarDays(parts.year, parts.month, parts.day, -back);
      const probe = easternInstant(day.year, day.month, day.day, parts.hour, parts.minute);
      const bounds = windowBounds(probe, window.id);
      if (bounds.start.getTime() > now.getTime()) continue;
      const cycle = deskCycle(probe);
      const stats = statsFor(bars, bounds.start, bounds.end, now, window);
      if (stats.bars === 0) continue;
      return {
        ...stats,
        open: back === 0 && stats.open,
        sessionDate: easternDateIsoFromParts(cycle.cash),
      };
    }
    return statsFor(bars, windowBounds(now, window.id).start, windowBounds(now, window.id).end, now, window);
  });
  const lastBar = bars
    .filter((bar) => bar.time * 1000 <= now.getTime())
    .sort((a, b) => a.time - b.time)
    .at(-1);
  return { symbol, last: lastBar?.close ?? null, windows };
}

function easternDateIsoFromParts(parts: ZonedParts): string {
  return `${parts.year}-${String(parts.month).padStart(2, "0")}-${String(parts.day).padStart(2, "0")}`;
}

export function formatCountdown(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor((whole % 3600) / 60);
  const secs = whole % 60;
  if (hours > 0) return `${hours}h ${String(minutes).padStart(2, "0")}m`;
  return `${minutes}m ${String(secs).padStart(2, "0")}s`;
}
