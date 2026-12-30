import { createServerFn } from "@tanstack/react-start";
import { dailyReturns, pearson } from "./correlation";
import { cachedText } from "./yahoo-market.server";

const SERIES = [
  { id: "ES", symbol: "ES=F" },
  { id: "NQ", symbol: "NQ=F" },
  { id: "YM", symbol: "YM=F" },
  { id: "RTY", symbol: "RTY=F" },
  { id: "VIX", symbol: "^VIX" },
  { id: "SPY", symbol: "SPY" },
  { id: "QQQ", symbol: "QQQ" },
] as const;

export type CorrelationRow = {
  left: string;
  right: string;
  value: number | null;
  samples: number;
};

async function closes(symbol: string): Promise<Map<string, number>> {
  const url =
    `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}` +
    "?interval=1d&range=6mo";
  const json = JSON.parse(await cachedText(url, 30 * 60_000)) as {
    chart?: {
      result?: {
        timestamp?: number[];
        indicators?: { quote?: { close?: (number | null)[] }[] };
      }[];
    };
  };
  const result = json.chart?.result?.[0];
  const stamps = result?.timestamp ?? [];
  const raw = result?.indicators?.quote?.[0]?.close ?? [];
  const out = new Map<string, number>();
  for (let i = 0; i < stamps.length; i++) {
    const close = raw[i];
    const stamp = stamps[i];
    if (stamp == null || typeof close !== "number" || !Number.isFinite(close)) continue;
    out.set(new Date(stamp * 1000).toISOString().slice(0, 10), close);
  }
  return out;
}

function alignedReturns(left: Map<string, number>, right: Map<string, number>): [number[], number[]] {
  const days = [...left.keys()].filter((day) => right.has(day)).sort();
  const leftCloses = days.map((day) => left.get(day)!);
  const rightCloses = days.map((day) => right.get(day)!);
  return [dailyReturns(leftCloses), dailyReturns(rightCloses)];
}

/** Six-month daily-return correlations. Yahoo futures prints are delayed. */
export const getCorrelations = createServerFn({ method: "GET" }).handler(
  async (): Promise<{ rows: CorrelationRow[]; note: string; pulledAt: string }> => {
    const loaded = new Map<string, Map<string, number>>();
    for (const series of SERIES) {
      try {
        loaded.set(series.id, await closes(series.symbol));
      } catch {
        loaded.set(series.id, new Map());
      }
    }
    const pairs: [string, string][] = [
      ["ES", "NQ"],
      ["ES", "VIX"],
      ["NQ", "VIX"],
      ["ES", "YM"],
      ["ES", "RTY"],
      ["NQ", "RTY"],
      ["ES", "SPY"],
      ["NQ", "QQQ"],
    ];
    const rows = pairs.map(([left, right]) => {
      const [a, b] = alignedReturns(loaded.get(left) ?? new Map(), loaded.get(right) ?? new Map());
      return { left, right, value: pearson(a, b), samples: Math.min(a.length, b.length) };
    });
    return {
      rows,
      pulledAt: new Date().toISOString(),
      note: "Correlations use six months of delayed daily closes. A reading near +1 means the two moved together. VIX usually reads negative against ES and NQ because volatility tends to rise when those futures fall. This is a description of the recent sample, not a forecast.",
    };
  },
);
