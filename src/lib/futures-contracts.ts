import { easternParts } from "./eastern-time";

export type FuturesRoot = "ES" | "NQ" | "YM" | "RTY";

export type ContractDate = { year: number; month: number; day: number };

export type FrontContract = {
  root: FuturesRoot;
  name: string;
  code: string;
  monthCode: "H" | "M" | "U" | "Z";
  year: number;
  expiry: ContractDate;
  /** Named Yahoo symbols, preferred exchange suffix first. */
  yahooSymbols: string[];
  continuousSymbol: string;
};

/**
 * CME month codes. Equity-index quarterlies roll after the third Friday of the
 * contract month: that Friday is still the expiring contract, and the next
 * Eastern calendar day is the next quarterly.
 *
 * Yahoo suffixes were checked live on 2026-12-17:
 * ESZ26.CME, NQZ26.CME, YMZ26.CBT, and RTYZ26.CME returned bars.
 * YMZ26.CME and RTYZ26.CBT 404. The continuous ES=F / NQ=F / YM=F / RTY=F
 * feeds were already printing the March price while still describing December,
 * which is the silent roll this resolver avoids.
 */
const ROOTS: Record<
  FuturesRoot,
  { name: string; suffixes: readonly string[]; continuous: string }
> = {
  ES: { name: "E-mini S&P 500", suffixes: ["CME", "CBT"], continuous: "ES=F" },
  NQ: { name: "E-mini Nasdaq 100", suffixes: ["CME", "CBT"], continuous: "NQ=F" },
  YM: { name: "E-mini Dow", suffixes: ["CBT", "CME"], continuous: "YM=F" },
  RTY: { name: "E-mini Russell 2000", suffixes: ["CME", "CBT"], continuous: "RTY=F" },
};

const QUARTERS: { month: number; code: FrontContract["monthCode"] }[] = [
  { month: 3, code: "H" },
  { month: 6, code: "M" },
  { month: 9, code: "U" },
  { month: 12, code: "Z" },
];

export const FUTURES_ROOTS: FuturesRoot[] = ["ES", "NQ", "YM", "RTY"];

export function thirdFriday(year: number, month: number): ContractDate {
  const firstWeekday = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  const firstFriday = 1 + ((5 - firstWeekday + 7) % 7);
  return { year, month, day: firstFriday + 14 };
}

function onOrBefore(asOf: ContractDate, expiry: ContractDate): boolean {
  if (asOf.year !== expiry.year) return asOf.year < expiry.year;
  if (asOf.month !== expiry.month) return asOf.month < expiry.month;
  return asOf.day <= expiry.day;
}

function calendarDate(asOf: ContractDate | Date): ContractDate {
  if (asOf instanceof Date) {
    const parts = easternParts(asOf);
    return { year: parts.year, month: parts.month, day: parts.day };
  }
  return asOf;
}

function frontQuarter(asOf: ContractDate): {
  year: number;
  code: FrontContract["monthCode"];
  expiry: ContractDate;
} {
  for (const year of [asOf.year, asOf.year + 1]) {
    for (const quarter of QUARTERS) {
      const expiry = thirdFriday(year, quarter.month);
      if (onOrBefore(asOf, expiry)) return { year, code: quarter.code, expiry };
    }
  }
  throw new Error("No quarterly contract follows this date");
}

export function resolveFrontContract(root: FuturesRoot, asOf: ContractDate | Date): FrontContract {
  const spec = ROOTS[root];
  const quarter = frontQuarter(calendarDate(asOf));
  const code = `${root}${quarter.code}${String(quarter.year % 100).padStart(2, "0")}`;
  return {
    root,
    name: spec.name,
    code,
    monthCode: quarter.code,
    year: quarter.year,
    expiry: quarter.expiry,
    yahooSymbols: spec.suffixes.map((suffix) => `${code}.${suffix}`),
    continuousSymbol: spec.continuous,
  };
}

export type FeedAttempt = {
  symbol: string;
  kind: "named" | "continuous";
  bars: number;
};

/** Prefer any named contract that returned bars. Continuous is a fallback only. */
export function chooseFuturesFeed(
  attempts: FeedAttempt[],
): { symbol: string; fallback: boolean } | null {
  const named = attempts.find((attempt) => attempt.kind === "named" && attempt.bars > 0);
  if (named) return { symbol: named.symbol, fallback: false };
  const continuous = attempts.find((attempt) => attempt.kind === "continuous" && attempt.bars > 0);
  if (continuous) return { symbol: continuous.symbol, fallback: true };
  return null;
}

/** Yahoo's free futures chart is delayed. This label never says live. */
export function futuresDelayLabel(marketTimeSec: number | null, fetchedAtMs: number): string {
  if (marketTimeSec == null || !Number.isFinite(marketTimeSec)) return "DELAYED";
  const minutes = Math.round((fetchedAtMs / 1000 - marketTimeSec) / 60);
  if (!Number.isFinite(minutes) || minutes < 1) return "DELAYED";
  return `DELAYED · ~${minutes}m`;
}
