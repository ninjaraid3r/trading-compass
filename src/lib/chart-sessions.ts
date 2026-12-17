import { addCalendarDays, easternInstant, easternParts, weekdayInZone } from "./eastern-time";
import {
  INTRADAY_SESSIONS,
  referenceWindow,
  sessionFlags,
  sessionWindow,
  type IntradayId,
  type SessionBar,
} from "./intraday-sessions";
import { currentSession } from "./sessions";

export type ChartSessionRead = {
  currentId: IntradayId | "CLOSED";
  currentLabel: string;
  priorId: IntradayId | null;
  priorLabel: string | null;
  /** "prior" is the session this one is measured against. "last" is the session that just finished while the tape is between sessions. */
  reference: "prior" | "last" | "none";
  priorHigh: number | null;
  priorLow: number | null;
  highTaken: boolean;
  lowTaken: boolean;
};

export type SessionBand = {
  id: IntradayId;
  label: string;
  start: number;
  end: number;
  color: string;
};

const SHADE: Record<IntradayId, string> = {
  ASIA: "rgba(176, 48, 48, 0.12)",
  LONDON: "rgba(36, 78, 180, 0.10)",
  PREMARKET: "rgba(90, 78, 64, 0.10)",
  NYAM: "rgba(46, 150, 64, 0.13)",
  NYLUNCH: "rgba(196, 164, 42, 0.16)",
  NYPM: "rgba(122, 48, 168, 0.12)",
  POWERHOUR: "rgba(204, 112, 36, 0.16)",
};

/** Non-overlapping slices. Power Hour replaces NY PM after 15:00, and pre-market replaces London after 06:00. */
const DAY_SLICES: { id: IntradayId; start: number; end: number }[] = [
  { id: "LONDON", start: 1 * 60 + 30, end: 6 * 60 },
  { id: "PREMARKET", start: 6 * 60, end: 9 * 60 + 30 },
  { id: "NYAM", start: 9 * 60 + 30, end: 11 * 60 + 30 },
  { id: "NYLUNCH", start: 11 * 60 + 30, end: 13 * 60 + 30 },
  { id: "NYPM", start: 13 * 60 + 30, end: 15 * 60 },
  { id: "POWERHOUR", start: 15 * 60, end: 16 * 60 },
];

function labelOf(id: IntradayId): string {
  return INTRADAY_SESSIONS.find((session) => session.id === id)?.label ?? id;
}

function ymd(year: number, month: number, day: number): number {
  return year * 10000 + month * 100 + day;
}

/** Globex is closed Friday evening through Sunday afternoon. Asia reopens Sunday 18:00 ET. */
function sessionTrades(id: IntradayId, start: Date): boolean {
  const parts = easternParts(start);
  const weekday = weekdayInZone(parts.year, parts.month, parts.day, "America/New_York");
  if (id === "ASIA") return ["Sun", "Mon", "Tue", "Wed", "Thu"].includes(weekday);
  return ["Mon", "Tue", "Wed", "Thu", "Fri"].includes(weekday);
}

function resolvedWindows(day: {
  year: number;
  month: number;
  day: number;
}): { id: IntradayId; start: Date; end: Date }[] {
  const weekday = weekdayInZone(day.year, day.month, day.day, "America/New_York");
  const windows: { id: IntradayId; start: Date; end: Date }[] = [];
  if (["Mon", "Tue", "Wed", "Thu", "Fri"].includes(weekday)) {
    for (const slice of DAY_SLICES) {
      windows.push({ id: slice.id, start: clock(day, slice.start), end: clock(day, slice.end) });
    }
  }
  if (["Sun", "Mon", "Tue", "Wed", "Thu"].includes(weekday)) {
    const next = addCalendarDays(day.year, day.month, day.day, 1);
    windows.push({
      id: "ASIA",
      start: easternInstant(day.year, day.month, day.day, 18, 0),
      end: easternInstant(next.year, next.month, next.day, 1, 30),
    });
  }
  return windows;
}

function lastTradedBefore(instant: Date): { id: IntradayId; start: Date; end: Date } | null {
  const parts = easternParts(instant);
  let best: { id: IntradayId; start: Date; end: Date } | null = null;
  for (let back = 0; back < 8; back++) {
    const day = addCalendarDays(parts.year, parts.month, parts.day, -back);
    for (const window of resolvedWindows(day)) {
      if (window.end.getTime() > instant.getTime()) continue;
      if (!best || window.end.getTime() > best.end.getTime()) best = window;
    }
  }
  return best;
}

function activeSession(now: Date): { id: IntradayId; start: Date; end: Date } | null {
  const active = currentSession(now);
  if (active.key === "CLOSED") return null;
  const window = sessionWindow(active.key, now);
  if (!sessionTrades(active.key, window.start)) return null;
  if (now.getTime() < window.start.getTime() || now.getTime() >= window.end.getTime()) return null;
  return { id: active.key, start: window.start, end: window.end };
}

function priorWindow(
  id: IntradayId,
  now: Date,
  ownStart: Date,
): { id: IntradayId; start: Date; end: Date } | null {
  const nominal = referenceWindow(id, now);
  if (nominal && sessionTrades(nominal.prior, nominal.start)) {
    return { id: nominal.prior, start: nominal.start, end: nominal.end };
  }
  const previous = lastTradedBefore(ownStart);
  return previous ? { id: previous.id, start: previous.start, end: previous.end } : null;
}

function barsIn(bars: SessionBar[], start: Date, end: Date, now: Date): SessionBar[] {
  const startSec = Math.floor(start.getTime() / 1000);
  const endSec = Math.floor(Math.min(end.getTime(), now.getTime()) / 1000);
  return bars
    .filter((bar) => bar.time >= startSec && bar.time < endSec && bar.high >= bar.low)
    .sort((a, b) => a.time - b.time);
}

function extremes(bars: SessionBar[]): { high: number | null; low: number | null } {
  if (bars.length === 0) return { high: null, low: null };
  return {
    high: Math.max(...bars.map((bar) => bar.high)),
    low: Math.min(...bars.map((bar) => bar.low)),
  };
}

export function chartSessionRead(bars: SessionBar[], now: Date): ChartSessionRead {
  const active = activeSession(now);
  const reference = active ? priorWindow(active.id, now, active.start) : lastTradedBefore(now);
  const priorBars = reference ? barsIn(bars, reference.start, reference.end, now) : [];
  const prior = extremes(priorBars);
  const currentBars = active ? barsIn(bars, active.start, active.end, now) : [];
  const flags = active ? sessionFlags(currentBars, prior.high, prior.low) : [];
  return {
    currentId: active?.id ?? "CLOSED",
    currentLabel: active ? labelOf(active.id) : "Between sessions",
    priorId: reference?.id ?? null,
    priorLabel: reference ? labelOf(reference.id) : null,
    reference: reference ? (active ? "prior" : "last") : "none",
    priorHigh: prior.high,
    priorLow: prior.low,
    highTaken: flags.some((flag) => flag === "sweep-high" || flag === "break-hold-high"),
    lowTaken: flags.some((flag) => flag === "sweep-low" || flag === "break-hold-low"),
  };
}

function clock(parts: { year: number; month: number; day: number }, minutes: number): Date {
  return easternInstant(parts.year, parts.month, parts.day, Math.floor(minutes / 60), minutes % 60);
}

/** Subtle session bands for the candles on screen. One color at a time, in Eastern Time. */
export function sessionBands(fromSec: number, toSec: number): SessionBand[] {
  if (!Number.isFinite(fromSec) || !Number.isFinite(toSec) || toSec <= fromSec) return [];
  const startParts = easternParts(new Date(fromSec * 1000));
  const endParts = easternParts(new Date((toSec - 1) * 1000));
  let cursor = addCalendarDays(startParts.year, startParts.month, startParts.day, -1);
  const last = addCalendarDays(endParts.year, endParts.month, endParts.day, 1);
  const lastKey = ymd(last.year, last.month, last.day);
  const bands: SessionBand[] = [];
  for (
    let guard = 0;
    guard < 80 && ymd(cursor.year, cursor.month, cursor.day) <= lastKey;
    guard++
  ) {
    for (const window of resolvedWindows(cursor)) {
      pushBand(bands, window.id, window.start, window.end, fromSec, toSec);
    }
    cursor = addCalendarDays(cursor.year, cursor.month, cursor.day, 1);
  }
  return bands;
}

function pushBand(
  bands: SessionBand[],
  id: IntradayId,
  start: Date,
  end: Date,
  fromSec: number,
  toSec: number,
) {
  const startSec = Math.floor(start.getTime() / 1000);
  const endSec = Math.floor(end.getTime() / 1000);
  if (endSec <= fromSec || startSec >= toSec || endSec <= startSec) return;
  bands.push({ id, label: labelOf(id), start: startSec, end: endSec, color: SHADE[id] });
}
