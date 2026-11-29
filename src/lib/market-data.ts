/**
 * Deterministic stand-ins for candlestick fallbacks when a live chart feed is down,
 * and the hand-entered Fed meter. Quotes, options, sessions, and the calendar load elsewhere.
 */

function rng(seed: number) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

const daySeed = (d: Date) => d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();

/* ---------------- Price series ---------------- */

export type Candle = { time: number; open: number; high: number; low: number; close: number };

export function getSpxWeek(now: Date): Candle[] {
  const r = rng(daySeed(now));
  const out: Candle[] = [];
  let price = 5710;
  // 5 sessions of 30-min bars, 13 bars per session
  const start = Math.floor(now.getTime() / 1000) - 5 * 24 * 3600;
  for (let i = 0; i < 65; i++) {
    const open = price;
    const drift = (r() - 0.48) * 12;
    const close = open + drift;
    const high = Math.max(open, close) + r() * 5;
    const low = Math.min(open, close) - r() * 5;
    out.push({
      time: start + i * 1800,
      open: Number(open.toFixed(2)),
      high: Number(high.toFixed(2)),
      low: Number(low.toFixed(2)),
      close: Number(close.toFixed(2)),
    });
    price = close;
  }
  return out;
}

/** Intraday candles at an arbitrary bar interval (seconds). */
export function getIntradayCandles(
  now: Date,
  intervalSec: number,
  count = 60,
  base = 5720,
): Candle[] {
  const r = rng(daySeed(now) + intervalSec * 13);
  const out: Candle[] = [];
  let price = base;
  const end = Math.floor(now.getTime() / 1000 / intervalSec) * intervalSec;
  const start = end - count * intervalSec;
  const vol = Math.sqrt(intervalSec / 60) * 2.2;
  for (let i = 0; i < count; i++) {
    const open = price;
    const close = open + (r() - 0.48) * vol * 2;
    const high = Math.max(open, close) + r() * vol;
    const low = Math.min(open, close) - r() * vol;
    out.push({
      time: start + i * intervalSec,
      open: Number(open.toFixed(2)),
      high: Number(high.toFixed(2)),
      low: Number(low.toFixed(2)),
      close: Number(close.toFixed(2)),
    });
    price = close;
  }
  return out;
}

/* ---------------- Fed sentiment meter ---------------- */

export function getFedSentiment(now: Date) {
  void now;
  const score = 78;
  return {
    score,
    label: "Hawkish" as const,
    lastSpeaker: "Chair Kevin Warsh",
    lastVenue: "FOMC press conference · Sep 16, 2026 · 2:30 PM ET",
    cutOdds: 8,
    quote:
      "“Inflation is too high and has been for too long. This Committee will deliver price stability.”",
    rationale: [
      "25 bp rate increase",
      "Inflation remains elevated",
      "Financial conditions not restrictive",
    ],
  };
}

/** Advance a candle one tick for live-sync charts. */
export function tickCandle(c: Candle, vol: number): Candle {
  const move = (Math.random() - 0.5) * vol;
  const close = Number((c.close + move).toFixed(2));
  return {
    ...c,
    close,
    high: Number(Math.max(c.high, close).toFixed(2)),
    low: Number(Math.min(c.low, close).toFixed(2)),
  };
}
