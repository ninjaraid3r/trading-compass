/**
 * Deterministic stand-ins for panels that are still mock: the macro calendar,
 * options analytics, and candlestick fallbacks when a live chart feed is down.
 * Quotes and Treasury yields are loaded from server functions, not from here.
 */

function rng(seed: number) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

const daySeed = (d: Date) => d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();

/* ---------------- Economic / expiration calendar ---------------- */

export type EventTag = "H" | "M" | "L" | "K" | "O" | "V" | "FED";

export type DayEvent = {
  tag: EventTag;
  time: string;
  title: string;
  region: "US" | "WORLD";
  detail: string;
};

const US_HIGH = [
  "Non-Farm Payrolls",
  "CPI m/m",
  "FOMC Rate Decision",
  "Core PCE Price Index",
  "ISM Manufacturing PMI",
];
const US_MED = [
  "Retail Sales",
  "PPI m/m",
  "Durable Goods Orders",
  "Consumer Confidence",
  "Housing Starts",
];
const US_LOW = [
  "Wholesale Inventories",
  "API Crude Stock",
  "Baker Hughes Rig Count",
  "Redbook Index",
];
const KEY_RELEASES = ["Unemployment Claims", "GDP Advance", "JOLTS Job Openings"];
const WORLD = [
  {
    title: "China Caixin Manufacturing PMI",
    detail: "Beijing – factory activity read for the mainland.",
  },
  { title: "ECB Press Conference", detail: "Frankfurt – policy tone for the euro bloc." },
  { title: "BoJ Policy Statement", detail: "Tokyo – yield curve control guidance." },
  { title: "UK Employment Change", detail: "London – labour market update." },
  { title: "China Industrial Production", detail: "Beijing – y/y output growth." },
  { title: "German Ifo Business Climate", detail: "Munich – sentiment survey." },
];

function nthWeekday(year: number, month: number, weekday: number, n: number) {
  const first = new Date(year, month, 1);
  const offset = (weekday - first.getDay() + 7) % 7;
  return 1 + offset + (n - 1) * 7;
}

export function getMonthEvents(year: number, month: number): Record<number, DayEvent[]> {
  const days = new Date(year, month + 1, 0).getDate();
  const opex = nthWeekday(year, month, 5, 3);
  const map: Record<number, DayEvent[]> = {};

  for (let d = 1; d <= days; d++) {
    const date = new Date(year, month, d);
    const dow = date.getDay();
    const r = rng(daySeed(date));
    const list: DayEvent[] = [];

    if (dow === 0 || dow === 6) {
      map[d] = list;
      continue;
    }

    if (r() > 0.68)
      list.push({
        tag: "H",
        time: "8:30 AM ET",
        title: US_HIGH[Math.floor(r() * US_HIGH.length)]!,
        region: "US",
        detail: "High impact – expect elevated volatility into the release.",
      });
    if (r() > 0.5)
      list.push({
        tag: "M",
        time: "10:00 AM ET",
        title: US_MED[Math.floor(r() * US_MED.length)]!,
        region: "US",
        detail: "Medium impact – can shift intraday trend.",
      });
    if (r() > 0.45)
      list.push({
        tag: "L",
        time: "2:00 PM ET",
        title: US_LOW[Math.floor(r() * US_LOW.length)]!,
        region: "US",
        detail: "Low impact – background data point.",
      });
    if (dow === 4)
      list.push({
        tag: "K",
        time: "8:30 AM ET",
        title: KEY_RELEASES[Math.floor(r() * KEY_RELEASES.length)]!,
        region: "US",
        detail: "Key weekly release tracked by the desk.",
      });
    if (d === opex)
      list.push({
        tag: "O",
        time: "4:00 PM ET",
        title: "Monthly Options Expiration",
        region: "US",
        detail: "Third Friday – monthly equity and index option expiry.",
      });
    if (dow === 3)
      list.push({
        tag: "V",
        time: "9:30 AM ET",
        title: "VIX Expiration",
        region: "US",
        detail: "Weekly VIX futures/options settlement.",
      });
    if (r() > 0.85)
      list.push({
        tag: "FED",
        time: "1:00 PM ET",
        title: "Fed Chair Speech",
        region: "US",
        detail: "Prepared remarks followed by Q&A – headline risk.",
      });

    for (let i = 0; i < 2; i++) {
      if (r() > 0.55) {
        const w = WORLD[Math.floor(r() * WORLD.length)]!;
        list.push({
          tag: r() > 0.5 ? "H" : "M",
          time: "3:00 AM ET",
          title: w.title,
          region: "WORLD",
          detail: w.detail,
        });
      }
    }

    map[d] = list;
  }
  return map;
}

export const TAG_STYLE: Record<EventTag, { color: string; label: string }> = {
  H: { color: "var(--tag-high)", label: "High impact" },
  M: { color: "var(--tag-medium)", label: "Medium impact" },
  L: { color: "var(--tag-low)", label: "Low impact" },
  K: { color: "var(--tag-key)", label: "Key release" },
  O: { color: "var(--tag-opex)", label: "Options expiration" },
  V: { color: "var(--tag-vix)", label: "VIX expiration" },
  FED: { color: "var(--tag-fed)", label: "Fed chair speech" },
};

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

export function getOptionsAnalytics(now: Date) {
  const r = rng(daySeed(now) + 7);
  const gamma = Number(((r() - 0.4) * 900).toFixed(0));
  const spot = 5720;
  return {
    ivRank: Math.round(r() * 100),
    ivPercentile: Math.round(r() * 100),
    netGamma: gamma,
    regime: gamma >= 0 ? ("Positive Gamma" as const) : ("Negative Gamma" as const),
    callWall: Math.round((spot + 40 + r() * 60) / 5) * 5,
    putWall: Math.round((spot - 40 - r() * 60) / 5) * 5,
    expectedMove1D: Number((0.5 + r() * 0.7).toFixed(2)),
    expectedMove5D: Number((1.3 + r() * 1.6).toFixed(2)),
    spot,
  };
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
