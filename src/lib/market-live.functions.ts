import { createServerFn } from "@tanstack/react-start";
import { CHART_CACHE_MS } from "./feed-policy";
import { cachedText } from "./yahoo-market.server";

export type LiveCandle = { time: number; open: number; high: number; low: number; close: number };

export type LiveSeries = {
  symbol: string;
  candles: LiveCandle[];
  last: number | null;
  previousClose: number | null;
};

export { yahooParams } from "./chart-timeframes";

type YahooChart = {
  chart?: {
    result?: {
      meta?: { regularMarketPrice?: number; chartPreviousClose?: number; previousClose?: number };
      timestamp?: number[];
      indicators?: {
        quote?: {
          open?: (number | null)[];
          high?: (number | null)[];
          low?: (number | null)[];
          close?: (number | null)[];
        }[];
      };
    }[];
  };
};

/** Real OHLC bars from the public Yahoo Finance chart endpoint. */
export const getLiveSeries = createServerFn({ method: "GET" })
  .inputValidator((input: { symbol: string; interval: string; range: string }) => input)
  .handler(async ({ data }): Promise<LiveSeries> => {
    const url =
      `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(data.symbol)}` +
      `?interval=${encodeURIComponent(data.interval)}&range=${encodeURIComponent(data.range)}&includePrePost=true`;

    const empty: LiveSeries = { symbol: data.symbol, candles: [], last: null, previousClose: null };
    try {
      const json = JSON.parse(await cachedText(url, CHART_CACHE_MS)) as YahooChart;
      const result = json.chart?.result?.[0];
      const q = result?.indicators?.quote?.[0];
      const ts = result?.timestamp ?? [];
      if (!q || ts.length === 0) return empty;

      const candles: LiveCandle[] = [];
      for (let i = 0; i < ts.length; i++) {
        const o = q.open?.[i];
        const h = q.high?.[i];
        const l = q.low?.[i];
        const c = q.close?.[i];
        const time = ts[i];
        if (time == null || o == null || h == null || l == null || c == null) continue;
        candles.push({ time, open: o, high: h, low: l, close: c });
      }
      return {
        symbol: data.symbol,
        candles,
        last: result?.meta?.regularMarketPrice ?? candles[candles.length - 1]?.close ?? null,
        previousClose: result?.meta?.chartPreviousClose ?? result?.meta?.previousClose ?? null,
      };
    } catch {
      return empty;
    }
  });
