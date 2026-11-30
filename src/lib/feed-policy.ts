/** Shared refresh floors. Sub-second chart ticks and a 15s fan-out of individual quotes were doing more harm than good. */

export const DEFAULT_REFRESH_MS = 30_000;
export const MIN_REFRESH_MS = 15_000;
/** One-minute session bars do not need the quote-board cadence. */
export const SESSION_RANGE_MIN_REFRESH_MS = 60_000;
/** The par curve is a daily close. Futures can wait with it. */
export const BOND_MIN_REFRESH_MS = 60_000;
export const SPARK_CACHE_MS = 20_000;
export const CHART_CACHE_MS = 20_000;
export const TREASURY_CACHE_MS = 60_000;
export const OPTIONS_CACHE_MS = 45_000;
export const OPTIONS_MIN_REFRESH_MS = 15_000;
export const CALENDAR_CACHE_MS = 10 * 60_000;
export const CALENDAR_MIN_REFRESH_MS = 5 * 60_000;

export const REFRESH_SPEEDS = [
  { label: "15s", ms: 15_000 },
  { label: "30s", ms: 30_000 },
  { label: "60s", ms: 60_000 },
] as const;

export function effectiveRefreshMs(refreshMs: number, floor = MIN_REFRESH_MS): number {
  if (!Number.isFinite(refreshMs) || refreshMs <= 0) return Math.max(floor, DEFAULT_REFRESH_MS);
  return Math.max(floor, Math.round(refreshMs));
}
