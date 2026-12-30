import { createServerFn } from "@tanstack/react-start";
import { INDEX_BASKETS, toneOf, type Holding } from "./index-baskets";
import { getSparkPrints } from "./yahoo-market.server";

export type HeatCell = Holding & {
  last: number | null;
  changePct: number | null;
  tone: "up" | "down" | "flat";
};

export type HeatmapResult = {
  asOf: string;
  source: string;
  pulledAt: string;
  es: HeatCell[];
  nq: HeatCell[];
};

async function quotesFor(symbols: string[]) {
  const prints = new Map<string, { price: number; changePct: number | null }>();
  for (let i = 0; i < symbols.length; i += 20) {
    const chunk = symbols.slice(i, i + 20);
    const batch = await getSparkPrints(chunk);
    for (const [symbol, print] of batch) {
      prints.set(symbol, { price: print.price, changePct: print.changePct });
    }
  }
  return prints;
}

function cells(rows: Holding[], prints: Map<string, { price: number; changePct: number | null }>): HeatCell[] {
  return rows.map((row) => {
    const print = prints.get(row.symbol);
    const changePct = print?.changePct ?? null;
    return {
      ...row,
      last: print?.price ?? null,
      changePct,
      tone: toneOf(changePct),
    };
  });
}

/** Delayed quotes for the saved S&P 500 and Nasdaq-100 baskets. */
export const getIndexHeatmap = createServerFn({ method: "GET" }).handler(async (): Promise<HeatmapResult> => {
  const symbols = [...new Set([...INDEX_BASKETS.es, ...INDEX_BASKETS.nq].map((row) => row.symbol))];
  const prints = await quotesFor(symbols);
  return {
    asOf: INDEX_BASKETS.asOf,
    source: INDEX_BASKETS.source,
    pulledAt: new Date().toISOString(),
    es: cells(INDEX_BASKETS.es, prints),
    nq: cells(INDEX_BASKETS.nq, prints),
  };
});
