export type Quote = {
  symbol: string;
  name: string;
  last: number | null;
  change: number | null;
  changePct: number | null;
  volume: number | null;
};

export type QuoteGroup = { title: string; quotes: Quote[] };

export type SparkPrint = {
  symbol: string;
  price: number;
  previousClose: number | null;
  change: number | null;
  changePct: number | null;
  volume: number | null;
  asOf: number | null;
};

type QuoteSpec = { symbol: string; name: string; yahoo: string };

export const QUOTE_CATALOG: { title: string; quotes: QuoteSpec[] }[] = [
  {
    title: "Index Futures",
    quotes: [
      { symbol: "NQ", name: "Nasdaq 100 future", yahoo: "NQ=F" },
      { symbol: "ES", name: "S&P 500 future", yahoo: "ES=F" },
      { symbol: "YM", name: "Dow future", yahoo: "YM=F" },
      { symbol: "NIFTY50", name: "Nifty 50 index", yahoo: "^NSEI" },
      { symbol: "FESX", name: "Euro Stoxx 50 index", yahoo: "^STOXX50E" },
      { symbol: "GER40", name: "DAX index", yahoo: "^GDAXI" },
    ],
  },
  {
    title: "FX & Rates",
    quotes: [
      { symbol: "6E", name: "Euro FX future", yahoo: "6E=F" },
      { symbol: "DXY", name: "Dollar index", yahoo: "DX-Y.NYB" },
      { symbol: "EURUSD", name: "Euro", yahoo: "EURUSD=X" },
      { symbol: "GBPUSD", name: "Cable", yahoo: "GBPUSD=X" },
      { symbol: "USDJPY", name: "Yen", yahoo: "USDJPY=X" },
      { symbol: "AUDUSD", name: "Aussie", yahoo: "AUDUSD=X" },
    ],
  },
  {
    title: "Commodities",
    quotes: [
      { symbol: "CL", name: "Crude oil", yahoo: "CL=F" },
      { symbol: "GC", name: "Gold", yahoo: "GC=F" },
      { symbol: "SI", name: "Silver", yahoo: "SI=F" },
      { symbol: "NG", name: "Nat gas", yahoo: "NG=F" },
      { symbol: "HG", name: "Copper", yahoo: "HG=F" },
      { symbol: "ZC", name: "Corn", yahoo: "ZC=F" },
    ],
  },
  {
    title: "Volatility",
    quotes: [
      { symbol: "VIX", name: "CBOE VIX", yahoo: "^VIX" },
      { symbol: "VX", name: "VIX front future", yahoo: "^VXIND1" },
    ],
  },
];

export const QUOTE_SOURCE_NOTE =
  "Delayed Yahoo prints from one batched request. ES, NQ, YM, 6E, and commodities are futures. Nifty, Euro Stoxx 50, and DAX are cash indexes. VX is the Cboe front VIX-futures index. Spot FX has no reported volume.";

export function quoteYahooSymbols(): string[] {
  return QUOTE_CATALOG.flatMap((group) => group.quotes.map((quote) => quote.yahoo));
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (value == null || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function num(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/** Pull last, day change, and volume out of a Yahoo spark payload. */
export function printsFromSpark(payload: unknown): Map<string, SparkPrint> {
  const out = new Map<string, SparkPrint>();
  const spark = asRecord(asRecord(payload)?.["spark"]);
  for (const item of asArray(spark?.["result"])) {
    const row = asRecord(item);
    const response = asRecord(asArray(row?.["response"])[0]);
    const meta = asRecord(response?.["meta"]);
    if (!meta) continue;
    const symbolFromMeta = meta["symbol"];
    const symbolFromRow = row?.["symbol"];
    const symbol =
      typeof symbolFromRow === "string"
        ? symbolFromRow
        : typeof symbolFromMeta === "string"
          ? symbolFromMeta
          : null;
    const price = num(meta["regularMarketPrice"]);
    if (!symbol || price == null) continue;
    const previousClose = num(meta["chartPreviousClose"]);
    const reportedChange = num(meta["fulldayChange"]);
    const change = reportedChange ?? (previousClose == null ? null : price - previousClose);
    const reportedPct = num(meta["fulldayChangePercent"]);
    const changePct =
      reportedPct ?? (change != null && previousClose ? (change / previousClose) * 100 : null);
    const volume = num(meta["regularMarketVolume"]);
    out.set(symbol, {
      symbol,
      price,
      previousClose,
      change,
      changePct,
      volume: volume != null && volume > 0 ? volume : null,
      asOf: num(meta["regularMarketTime"]),
    });
  }
  return out;
}

export function buildQuoteGroups(prints: ReadonlyMap<string, SparkPrint>): QuoteGroup[] {
  return QUOTE_CATALOG.map((group) => ({
    title: group.title,
    quotes: group.quotes.map((spec) => {
      const print = prints.get(spec.yahoo);
      return {
        symbol: spec.symbol,
        name: spec.name,
        last: print?.price ?? null,
        change: print?.change ?? null,
        changePct: print?.changePct ?? null,
        volume: print?.volume ?? null,
      };
    }),
  }));
}

export function quoteBoardHasPrices(groups: QuoteGroup[]): boolean {
  return groups.some((group) => group.quotes.some((quote) => quote.last != null));
}

export function latestPrintIso(prints: Iterable<SparkPrint>): string | null {
  let latest = 0;
  for (const print of prints) {
    if (print.asOf != null && print.asOf > latest) latest = print.asOf;
  }
  if (latest <= 0) return null;
  const date = new Date(latest * 1000);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export function formatQuotePrice(price: number): string {
  const digits = price >= 1000 ? 2 : price >= 10 ? 3 : 4;
  return price.toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

export function formatVolume(volume: number | null): string {
  if (volume == null) return "—";
  if (volume >= 1_000_000) return `${(volume / 1_000_000).toFixed(1)}M`;
  return `${Math.round(volume / 1000)}K`;
}
