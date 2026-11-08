export const TIMEFRAMES = [
  { label: "1m", sec: 60 },
  { label: "5m", sec: 300 },
  { label: "15m", sec: 900 },
  { label: "30m", sec: 1800 },
  { label: "1h", sec: 3600 },
  { label: "4h", sec: 14400 },
  { label: "Daily", sec: 86400 },
  { label: "Weekly", sec: 604800 },
  { label: "Monthly", sec: 2592000 },
] as const;

export function yahooParams(intervalSec: number): { interval: string; range: string } {
  if (intervalSec <= 60) return { interval: "1m", range: "5d" };
  if (intervalSec <= 300) return { interval: "5m", range: "5d" };
  if (intervalSec <= 900) return { interval: "15m", range: "1mo" };
  if (intervalSec <= 1800) return { interval: "30m", range: "1mo" };
  if (intervalSec <= 5400) return { interval: "60m", range: "3mo" };
  if (intervalSec <= 14400) return { interval: "60m", range: "6mo" };
  if (intervalSec <= 86400) return { interval: "1d", range: "1y" };
  if (intervalSec <= 604800) return { interval: "1wk", range: "5y" };
  return { interval: "1mo", range: "10y" };
}

type Bar = { time: number; open: number; high: number; low: number; close: number };

/** Yahoo has no four-hour interval; combine reported hourly bars in UTC-aligned four-hour buckets. */
export function aggregateFourHourBars(bars: Bar[]): Bar[] {
  const buckets = new Map<number, Bar>();
  for (const bar of [...bars].sort((a, b) => a.time - b.time)) {
    const time = Math.floor(bar.time / 14400) * 14400;
    const current = buckets.get(time);
    if (current) {
      current.high = Math.max(current.high, bar.high);
      current.low = Math.min(current.low, bar.low);
      current.close = bar.close;
    } else {
      buckets.set(time, { ...bar, time });
    }
  }
  return [...buckets.values()];
}