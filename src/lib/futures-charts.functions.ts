import { createServerFn } from "@tanstack/react-start";
import { yahooParams } from "./chart-timeframes";
import { CHART_CACHE_MS } from "./feed-policy";
import {
  chooseFuturesFeed,
  futuresDelayLabel,
  FUTURES_ROOTS,
  resolveFrontContract,
  type FuturesRoot,
} from "./futures-contracts";
import { cachedText } from "./yahoo-market.server";

export type FuturesInterval = 60 | 300 | 900;

export type FuturesCandle = {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
};

export type FuturesCard = {
  root: FuturesRoot;
  name: string;
  contract: string;
  plottedSymbol: string;
  shortName: string | null;
  fallback: boolean;
  unavailable: boolean;
  note: string | null;
  source: "Yahoo Finance";
  delayedLabel: string;
  fetchedAt: string;
  last: number | null;
  candles: FuturesCandle[];
};

export type FuturesGrid = {
  intervalSec: FuturesInterval;
  fetchedAt: string;
  cards: FuturesCard[];
};

type ParsedChart = {
  candles: FuturesCandle[];
  last: number | null;
  marketTime: number | null;
  shortName: string | null;
};

function isFuturesInterval(value: number): value is FuturesInterval {
  return value === 60 || value === 300 || value === 900;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (value == null || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function asNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function parseYahooChart(text: string): ParsedChart | null {
  let payload: unknown;
  try {
    payload = JSON.parse(text) as unknown;
  } catch {
    return null;
  }
  const result = asRecord(asArray(asRecord(asRecord(payload)?.["chart"])?.["result"])[0]);
  const meta = asRecord(result?.["meta"]);
  const quote = asRecord(asArray(asRecord(result?.["indicators"])?.["quote"])[0]);
  const timestamps = asArray(result?.["timestamp"]);
  if (!quote || timestamps.length === 0) return null;
  const opens = asArray(quote["open"]);
  const highs = asArray(quote["high"]);
  const lows = asArray(quote["low"]);
  const closes = asArray(quote["close"]);
  const byTime = new Map<number, FuturesCandle>();
  for (let index = 0; index < timestamps.length; index++) {
    const time = asNumber(timestamps[index]);
    const open = asNumber(opens[index]);
    const high = asNumber(highs[index]);
    const low = asNumber(lows[index]);
    const close = asNumber(closes[index]);
    if (time == null || open == null || high == null || low == null || close == null) continue;
    if (high < low) continue;
    byTime.set(time, { time, open, high, low, close });
  }
  const candles = [...byTime.values()].sort((a, b) => a.time - b.time);
  if (candles.length === 0) return null;
  const shortName = meta?.["shortName"];
  return {
    candles,
    last: asNumber(meta?.["regularMarketPrice"]) ?? candles[candles.length - 1]?.close ?? null,
    marketTime: asNumber(meta?.["regularMarketTime"]),
    shortName: typeof shortName === "string" && shortName.length > 0 ? shortName : null,
  };
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

async function fetchChart(
  symbol: string,
  interval: string,
  range: string,
): Promise<ParsedChart | null> {
  const url =
    `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}` +
    `?interval=${encodeURIComponent(interval)}&range=${encodeURIComponent(range)}&includePrePost=true`;
  try {
    return parseYahooChart(await cachedText(url, CHART_CACHE_MS));
  } catch {
    return null;
  }
}

async function loadCard(
  root: FuturesRoot,
  interval: string,
  range: string,
  fetchedAt: string,
  fetchedAtMs: number,
): Promise<FuturesCard> {
  const contract = resolveFrontContract(root, new Date(fetchedAtMs));
  const attempts: { symbol: string; kind: "named" | "continuous"; parsed: ParsedChart | null }[] =
    [];
  for (const symbol of contract.yahooSymbols) {
    const parsed = await fetchChart(symbol, interval, range);
    attempts.push({ symbol, kind: "named", parsed });
    if ((parsed?.candles.length ?? 0) > 0) break;
  }
  if (!attempts.some((attempt) => (attempt.parsed?.candles.length ?? 0) > 0)) {
    const parsed = await fetchChart(contract.continuousSymbol, interval, range);
    attempts.push({ symbol: contract.continuousSymbol, kind: "continuous", parsed });
  }
  const choice = chooseFuturesFeed(
    attempts.map((attempt) => ({
      symbol: attempt.symbol,
      kind: attempt.kind,
      bars: attempt.parsed?.candles.length ?? 0,
    })),
  );
  const chosen = choice ? attempts.find((attempt) => attempt.symbol === choice.symbol) : undefined;
  const parsed = chosen?.parsed ?? null;
  const namedList = contract.yahooSymbols.join(", ");
  const note = !choice
    ? `No bars from ${namedList} or ${contract.continuousSymbol}.`
    : choice.fallback
      ? `FALLBACK · continuous ${choice.symbol}. Named ${contract.code} (${namedList}) returned no bars.`
      : null;
  return {
    root,
    name: contract.name,
    contract: contract.code,
    plottedSymbol: choice?.symbol ?? contract.yahooSymbols[0] ?? contract.continuousSymbol,
    shortName: parsed?.shortName ?? null,
    fallback: choice?.fallback ?? false,
    unavailable: choice == null,
    note,
    source: "Yahoo Finance",
    delayedLabel: futuresDelayLabel(parsed?.marketTime ?? null, fetchedAtMs),
    fetchedAt,
    last: parsed?.last ?? null,
    candles: parsed?.candles ?? [],
  };
}

/** Delayed named-contract bars for ES, NQ, YM, and RTY. The browser never calls Yahoo directly. */
export const getFuturesGrid = createServerFn({ method: "GET" })
  .inputValidator((input: { intervalSec: number }) => {
    if (!isFuturesInterval(input.intervalSec)) throw new Error("Unsupported futures interval");
    return { intervalSec: input.intervalSec };
  })
  .handler(async ({ data }): Promise<FuturesGrid> => {
    const fetchedAtMs = Date.now();
    const fetchedAt = new Date(fetchedAtMs).toISOString();
    const { interval, range } = yahooParams(data.intervalSec);
    const cards = await Promise.all(
      FUTURES_ROOTS.map((root) => loadCard(root, interval, range, fetchedAt, fetchedAtMs)),
    );
    return { intervalSec: data.intervalSec, fetchedAt, cards };
  });
