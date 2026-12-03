import { addCalendarDays, easternInstant, easternParts, type ZonedParts } from "./eastern-time";

export type IntradayId = "ASIA" | "LONDON" | "PREMARKET" | "NYAM" | "NYLUNCH" | "NYPM" | "POWERHOUR";

export type IntradaySession = {
  id: IntradayId;
  label: string;
  /** Minutes from ET midnight. Asia wraps past midnight. End is exclusive. */
  start: number;
  end: number;
  prior: IntradayId | null;
};

const m = (hour: number, minute = 0) => hour * 60 + minute;

/** Dee's intraday set. Overlaps are intentional: London covers pre-market and NY AM, and Power Hour sits inside NY PM. */
export const INTRADAY_SESSIONS: IntradaySession[] = [
  { id: "ASIA", label: "Asia", start: m(18), end: m(1, 30), prior: "POWERHOUR" },
  { id: "LONDON", label: "London", start: m(1, 30), end: m(11), prior: "ASIA" },
  { id: "PREMARKET", label: "Pre-Market", start: m(6), end: m(9, 30), prior: "LONDON" },
  { id: "NYAM", label: "NY AM", start: m(9, 30), end: m(11, 30), prior: "PREMARKET" },
  { id: "NYLUNCH", label: "NY Lunch", start: m(11, 30), end: m(13, 30), prior: "NYAM" },
  { id: "NYPM", label: "NY PM", start: m(13, 30), end: m(16), prior: "NYLUNCH" },
  { id: "POWERHOUR", label: "Power Hour", start: m(15), end: m(16), prior: "NYPM" },
];

const BY_ID = Object.fromEntries(INTRADAY_SESSIONS.map((session) => [session.id, session])) as Record<IntradayId, IntradaySession>;

export type SessionBar = { time: number; high: number; low: number; close: number };
export type SessionStatus = "live" | "done" | "upcoming";
export type SessionFlag = "sweep-high" | "break-hold-high" | "sweep-low" | "break-hold-low";

export type SessionSnapshot = {
  id: IntradayId;
  label: string;
  status: SessionStatus;
  overlaps: string[];
  start: string;
  end: string;
  high: number | null;
  low: number | null;
  range: number | null;
  priorId: IntradayId | null;
  priorLabel: string;
  priorHigh: number | null;
  priorLow: number | null;
  flags: SessionFlag[];
};

function intervals(session: IntradaySession): [number, number][] {
  if (session.start < session.end) return [[session.start, session.end]];
  return [[session.start, 24 * 60], [0, session.end]];
}

function rangesOverlap(a: IntradaySession, b: IntradaySession): boolean {
  return intervals(a).some((left) => intervals(b).some((right) => left[0] < right[1] && right[0] < left[1]));
}

export function overlapLabels(id: IntradayId): string[] {
  const session = BY_ID[id];
  return INTRADAY_SESSIONS.filter((other) => other.id !== id && rangesOverlap(session, other)).map((other) => other.label);
}

function cashDate(now: Date): ZonedParts {
  const parts = easternParts(now);
  return parts.hour * 60 + parts.minute >= 18 * 60 ? addCalendarDays(parts.year, parts.month, parts.day, 1) : parts;
}

function at(parts: ZonedParts, hour: number, minute: number): Date {
  return easternInstant(parts.year, parts.month, parts.day, hour, minute);
}

/** Bounds of a session inside the futures day that contains `now` (Asia opens at 18:00 the evening before the cash date). */
export function sessionWindow(id: IntradayId, now: Date): { start: Date; end: Date } {
  const cash = cashDate(now);
  const previous = addCalendarDays(cash.year, cash.month, cash.day, -1);
  if (id === "ASIA") {
    return { start: at(previous, 18, 0), end: at(cash, 1, 30) };
  }
  const session = BY_ID[id];
  return {
    start: at(cash, Math.floor(session.start / 60), session.start % 60),
    end: at(cash, Math.floor(session.end / 60), session.end % 60),
  };
}

/**
 * High/low reference for a session: the prior session, clipped so it ends when this session starts.
 * Power Hour therefore uses NY PM only from 13:30 to 15:00, not the overlapping 15:00–16:00 prints.
 */
export function referenceWindow(id: IntradayId, now: Date): { start: Date; end: Date; prior: IntradayId } | null {
  const session = BY_ID[id];
  if (!session.prior) return null;
  const own = sessionWindow(id, now);
  if (id === "ASIA") {
    const evening = easternParts(own.start);
    return {
      prior: "POWERHOUR",
      start: easternInstant(evening.year, evening.month, evening.day, 15, 0),
      end: easternInstant(evening.year, evening.month, evening.day, 16, 0),
    };
  }
  const prior = sessionWindow(session.prior, now);
  return { prior: session.prior, start: prior.start, end: new Date(Math.min(prior.end.getTime(), own.start.getTime())) };
}

function statusOf(now: Date, start: Date, end: Date): SessionStatus {
  const time = now.getTime();
  if (time < start.getTime()) return "upcoming";
  if (time >= end.getTime()) return "done";
  return "live";
}

function barsBetween(bars: SessionBar[], start: Date, end: Date, now: Date): SessionBar[] {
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

export function sessionFlags(bars: SessionBar[], priorHigh: number | null, priorLow: number | null): SessionFlag[] {
  if (bars.length === 0 || priorHigh == null || priorLow == null) return [];
  const last = bars[bars.length - 1]!.close;
  const flags: SessionFlag[] = [];
  if (bars.some((bar) => bar.high > priorHigh)) flags.push(last > priorHigh ? "break-hold-high" : "sweep-high");
  if (bars.some((bar) => bar.low < priorLow)) flags.push(last < priorLow ? "break-hold-low" : "sweep-low");
  return flags;
}

export function sessionBoard(bars: SessionBar[], now: Date): SessionSnapshot[] {
  return INTRADAY_SESSIONS.map((session) => {
    const window = sessionWindow(session.id, now);
    const reference = referenceWindow(session.id, now);
    const ownBars = barsBetween(bars, window.start, window.end, now);
    const priorBars = reference ? barsBetween(bars, reference.start, reference.end, now) : [];
    const own = extremes(ownBars);
    const prior = extremes(priorBars);
    const status = statusOf(now, window.start, window.end);
    return {
      id: session.id,
      label: session.label,
      status,
      overlaps: overlapLabels(session.id),
      start: window.start.toISOString(),
      end: window.end.toISOString(),
      high: status === "upcoming" ? null : own.high,
      low: status === "upcoming" ? null : own.low,
      range: status === "upcoming" || own.high == null || own.low == null ? null : own.high - own.low,
      priorId: reference?.prior ?? null,
      priorLabel: reference ? BY_ID[reference.prior].label : "",
      priorHigh: prior.high,
      priorLow: prior.low,
      flags: status === "upcoming" ? [] : sessionFlags(ownBars, prior.high, prior.low),
    };
  });
}

export function overnightWindow(now: Date): { start: Date; end: Date } {
  const parts = easternParts(now);
  const cash = parts.hour * 60 + parts.minute >= 18 * 60 ? addCalendarDays(parts.year, parts.month, parts.day, 1) : parts;
  const previous = addCalendarDays(cash.year, cash.month, cash.day, -1);
  return { start: at(previous, 16, 0), end: at(cash, 9, 30) };
}
