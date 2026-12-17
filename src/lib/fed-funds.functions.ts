import { createServerFn } from "@tanstack/react-start";
import { CHART_CACHE_MS } from "./feed-policy";
import { contractFromYahooChart, readingFromContracts, upcomingFedSymbols, type FedReading } from "./fed-funds";
import { cachedText } from "./yahoo-market.server";

export type FedFundsBoard = {
  status: "ok" | "unavailable";
  pulledAt: string;
  source: string;
  reading: FedReading | null;
};

const SOURCE = "Yahoo Finance chart · CME 30-day Fed funds futures (ZQ) · delayed";

async function loadContract(symbol: string) {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&range=5d`;
  try {
    return contractFromYahooChart(symbol, JSON.parse(await cachedText(url, CHART_CACHE_MS)) as unknown);
  } catch {
    return null;
  }
}

/** Delayed ZQ strip. A failed fetch stays empty rather than becoming an estimated path. */
export const getFedFunds = createServerFn({ method: "GET" }).handler(async (): Promise<FedFundsBoard> => {
  const now = new Date();
  const loaded = await Promise.all(upcomingFedSymbols(now).map((item) => loadContract(item.symbol)));
  const contracts = loaded.filter((contract): contract is NonNullable<typeof contract> => contract != null);
  if (contracts.length === 0) {
    return { status: "unavailable", pulledAt: now.toISOString(), source: SOURCE, reading: null };
  }
  return { status: "ok", pulledAt: now.toISOString(), source: SOURCE, reading: readingFromContracts(contracts, now) };
});
