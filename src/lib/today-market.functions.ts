import { createServerFn } from "@tanstack/react-start";
import { easternDateIso } from "./eastern-time";
import { CHART_CACHE_MS } from "./feed-policy";
import { closeToCloseVol, parkinsonVol } from "./variance-premium";
import { overnightWindow, sessionBoard, type SessionSnapshot } from "./intraday-sessions";
import { cachedText, getSparkPrints } from "./yahoo-market.server";

export type DailyBar = { time: number; open: number; high: number; low: number; close: number };

export type TodaySymbol = {
  id: string;
  label: string;
  yahoo: string;
  last: number | null;
  changePct: number | null;
  priorDay: { date: string; high: number; low: number; close: number } | null;
  overnight: { high: number | null; low: number | null };
  sessions: SessionSnapshot[];
  rv10: number | null;
  rv20: number | null;
  parkinson10: number | null;
  parkinson20: number | null;
  dayHigh: number | null;
  dayLow: number | null;
  dayOpen: number | null;
};

export type TodayMarket = {
  pulledAt: string;
  symbols: TodaySymbol[];
  vix: { vix: number | null; vix3m: number | null; vix9d: number | null; vxn: number | null };
};

const SYMBOLS = [
  { id: "SPX", label: "SPX", yahoo: "^GSPC" },
  { id: "ES", label: "ES", yahoo: "ES=F" },
  { id: "NDX", label: "NDX", yahoo: "^NDX" },
  { id: "NQ", label: "NQ", yahoo: "NQ=F" },
  { id: "SPY", label: "SPY", yahoo: "SPY" },
  { id: "QQQ", label: "QQQ", yahoo: "QQQ" },
] as const;

type YahooChart = {
  chart?: {
    result?: {
      timestamp?: number[];
      indicators?: { quote?: { open?: (number | null)[]; high?: (number | null)[]; low?: (number | null)[]; close?: (number | null)[] }[] };
    }[];
  };
};

async function loadBars(symbol: string, interval: string, range: string): Promise<DailyBar[]> {
  const url =
    `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}` +
    `?interval=${interval}&range=${range}&includePrePost=true`;
  const json = JSON.parse(await cachedText(url, CHART_CACHE_MS)) as YahooChart;
  const result = json.chart?.result?.[0];
  const quote = result?.indicators?.quote?.[0];
  const stamps = result?.timestamp ?? [];
  const bars: DailyBar[] = [];
  for (let index = 0; index < stamps.length; index++) {
    const time = stamps[index];
    const open = quote?.open?.[index];
    const high = quote?.high?.[index];
    const low = quote?.low?.[index];
    const close = quote?.close?.[index];
    if (time == null || open == null || high == null || low == null || close == null || high < low) continue;
    bars.push({ time, open, high, low, close });
  }
  return bars;
}

function priorDay(bars: DailyBar[], now: Date): TodaySymbol["priorDay"] {
  const today = easternDateIso(now);
  const complete = bars.filter((bar) => easternDateIso(new Date(bar.time * 1000)) < today);
  const last = complete[complete.length - 1];
  if (!last) return null;
  return { date: easternDateIso(new Date(last.time * 1000)), high: last.high, low: last.low, close: last.close };
}

function dayRange(bars: DailyBar[], now: Date): { high: number | null; low: number | null } {
  const today = easternDateIso(now);
  const todays = bars.filter((bar) => easternDateIso(new Date(bar.time * 1000)) === today);
  if (todays.length === 0) return { high: null, low: null };
  return { high: Math.max(...todays.map((bar) => bar.high)), low: Math.min(...todays.map((bar) => bar.low)) };
}

/** Yahoo daily and one-minute bars for the Today board, with session stats already measured. */
export const getTodayMarket = createServerFn({ method: "GET" }).handler(async (): Promise<TodayMarket> => {
  const now = new Date();
  const overnight = overnightWindow(now);
  const quotes = await getSparkPrints(["^VIX", "^VIX3M", "^VIX9D", "^VXN"]);
  const symbols: TodaySymbol[] = [];
  for (const symbol of SYMBOLS) {
    try {
      const [daily, intraday] = await Promise.all([
        loadBars(symbol.yahoo, "1d", "3mo"),
        loadBars(symbol.yahoo, "1m", "5d"),
      ]);
      const previous = priorDay(daily, now);
      const last = intraday[intraday.length - 1]?.close ?? daily[daily.length - 1]?.close ?? null;
      const overnightBars = intraday.filter((bar) => bar.time >= Math.floor(overnight.start.getTime() / 1000) && bar.time < Math.floor(Math.min(overnight.end.getTime(), now.getTime()) / 1000));
      const range = dayRange(intraday, now);
      const closes = daily.map((bar) => bar.close);
      symbols.push({
        id: symbol.id,
        label: symbol.label,
        yahoo: symbol.yahoo,
        last,
        changePct: last != null && previous ? ((last - previous.close) / previous.close) * 100 : null,
        priorDay: previous,
        overnight: {
          high: overnightBars.length ? Math.max(...overnightBars.map((bar) => bar.high)) : null,
          low: overnightBars.length ? Math.min(...overnightBars.map((bar) => bar.low)) : null,
        },
        sessions: sessionBoard(intraday, now),
        rv10: closeToCloseVol(closes, 10),
        rv20: closeToCloseVol(closes, 20),
        parkinson10: parkinsonVol(daily, 10),
        parkinson20: parkinsonVol(daily, 20),
        dayHigh: range.high,
        dayLow: range.low,
        dayOpen: intraday.find((bar) => easternDateIso(new Date(bar.time * 1000)) === easternDateIso(now))?.open ?? null,
      });
    } catch {
      symbols.push({
        id: symbol.id,
        label: symbol.label,
        yahoo: symbol.yahoo,
        last: null,
        changePct: null,
        priorDay: null,
        overnight: { high: null, low: null },
        sessions: sessionBoard([], now),
        rv10: null,
        rv20: null,
        parkinson10: null,
        parkinson20: null,
        dayHigh: null,
        dayLow: null,
        dayOpen: null,
      });
    }
  }
  return {
    pulledAt: now.toISOString(),
    symbols,
    vix: {
      vix: quotes.get("^VIX")?.price ?? null,
      vix3m: quotes.get("^VIX3M")?.price ?? null,
      vix9d: quotes.get("^VIX9D")?.price ?? null,
      vxn: quotes.get("^VXN")?.price ?? null,
    },
  };
});
