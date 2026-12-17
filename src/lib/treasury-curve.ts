import type { SparkPrint } from "./quote-board";

export const TENORS = ["2Y", "5Y", "10Y", "30Y"] as const;
export type Tenor = (typeof TENORS)[number];

const COLUMN_TO_TENOR: Record<string, Tenor> = {
  "2 Yr": "2Y",
  "5 Yr": "5Y",
  "10 Yr": "10Y",
  "30 Yr": "30Y",
};

export const TREASURY_FUTURES: { tenor: Tenor; symbol: string }[] = [
  { tenor: "2Y", symbol: "ZT=F" },
  { tenor: "5Y", symbol: "ZF=F" },
  { tenor: "10Y", symbol: "ZN=F" },
  { tenor: "30Y", symbol: "ZB=F" },
];

export const BOND_SOURCE_NOTE =
  "Yields are the U.S. Treasury daily par curve, close to close. Prices are delayed CME futures — ZT (2Y), ZF (5Y), ZN (10Y), and ZB (30Y) — not cash notes, so the price change is not the exact inverse of the yield change. Risk tone is a desk heuristic on today’s yield move, not a model.";

export type TreasuryRow = { date: string; yields: Partial<Record<Tenor, number>> };

export type YieldPoint = { tenor: Tenor; yieldPct: number; yieldBp: number };

export type TreasurySnapshot = {
  latestDate: string;
  previousDate: string;
  points: YieldPoint[];
};

export type CurveState = "Inverted" | "Flat" | "Positive";
export type RiskTone = "Risk-off tilt" | "Risk-on tilt" | "Neutral";

export type BondRow = {
  tenor: Tenor;
  futureSymbol: string;
  price: number | null;
  priceChg: number | null;
  yieldPct: number | null;
  yieldBp: number | null;
};

export type BondBoardResult = {
  status: "ok" | "unavailable";
  yieldsAsOf: string | null;
  previousClose: string | null;
  pricesAsOf: string | null;
  rows: BondRow[];
  curve2s10s: number | null;
  curveState: CurveState | null;
  riskTone: RiskTone | null;
  opinion: string | null;
  note: string;
};

export function treasuryCsvUrl(year: number): string {
  return `https://home.treasury.gov/resource-center/data-chart-center/interest-rates/daily-treasury-rates.csv/${year}/all?type=daily_treasury_yield_curve&field_tdr_date_value=${year}&page&_format=csv`;
}

function parseCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const char = line[i]!;
    if (quoted) {
      if (char === '"') {
        if (line[i + 1] === '"') {
          current += '"';
          i += 1;
        } else {
          quoted = false;
        }
      } else {
        current += char;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === ",") {
      cells.push(current);
      current = "";
    } else {
      current += char;
    }
  }
  cells.push(current);
  return cells;
}

function isoDate(value: string): string | null {
  const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value.trim());
  if (!match) return null;
  return `${match[3]}-${match[1]!.padStart(2, "0")}-${match[2]!.padStart(2, "0")}`;
}

export function parseTreasuryCsv(csv: string): TreasuryRow[] {
  const lines = csv
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  const header = lines[0];
  if (!header) return [];
  const columns = parseCsvLine(header);
  const rows: TreasuryRow[] = [];
  for (const line of lines.slice(1)) {
    const cells = parseCsvLine(line);
    const date = isoDate(cells[0] ?? "");
    if (!date) continue;
    const yields: Partial<Record<Tenor, number>> = {};
    columns.forEach((column, index) => {
      const tenor = COLUMN_TO_TENOR[column.trim()];
      if (!tenor) return;
      const raw = (cells[index] ?? "").trim();
      if (!raw || raw === "N/A") return;
      const value = Number(raw);
      if (Number.isFinite(value)) yields[tenor] = value;
    });
    rows.push({ date, yields });
  }
  return rows;
}

function isComplete(row: TreasuryRow): boolean {
  return TENORS.every((tenor) => row.yields[tenor] != null);
}

/** Two most recent complete daily curves. Newest date wins, whatever the file order. */
export function snapshotFromRows(rows: TreasuryRow[]): TreasurySnapshot | null {
  const complete = rows
    .filter(isComplete)
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  const latest = complete[0];
  const previous = complete[1];
  if (!latest || !previous) return null;
  const points = TENORS.map((tenor) => {
    const yieldPct = latest.yields[tenor]!;
    const prior = previous.yields[tenor]!;
    return { tenor, yieldPct, yieldBp: Math.round((yieldPct - prior) * 100) };
  });
  return { latestDate: latest.date, previousDate: previous.date, points };
}

export function curveRead(points: YieldPoint[]): {
  curve2s10s: number;
  curveState: CurveState;
  riskTone: RiskTone;
  opinion: string;
} {
  const two = points.find((point) => point.tenor === "2Y");
  const ten = points.find((point) => point.tenor === "10Y");
  if (!two || !ten) {
    throw new Error("2Y and 10Y are required");
  }
  const curve2s10s = Math.round((ten.yieldPct - two.yieldPct) * 100);
  const curveState: CurveState =
    curve2s10s < 0 ? "Inverted" : curve2s10s < 25 ? "Flat" : "Positive";
  const netBp = points.reduce((sum, point) => sum + point.yieldBp, 0);
  const riskTone: RiskTone = netBp > 0 ? "Risk-off tilt" : netBp < 0 ? "Risk-on tilt" : "Neutral";
  const direction = netBp > 0 ? "higher" : netBp < 0 ? "lower" : "unchanged";
  const signed = `${netBp > 0 ? "+" : ""}${netBp} bp combined`;
  const tilt =
    netBp > 0
      ? "This desk treats a higher curve as a duration headwind for high-multiple tech."
      : netBp < 0
        ? "This desk treats easier yields as support for index risk."
        : "Unchanged yields leave this desk with no yield-based tilt.";
  return {
    curve2s10s,
    curveState,
    riskTone,
    opinion: `Heuristic, not a forecast: 2Y, 5Y, 10Y, and 30Y par yields are ${direction} versus the prior Treasury close (${signed}). ${tilt}`,
  };
}

export function assembleBondBoard(
  snapshot: TreasurySnapshot | null,
  prints: ReadonlyMap<string, SparkPrint>,
): BondBoardResult {
  const read = snapshot ? curveRead(snapshot.points) : null;
  const points = new Map(snapshot?.points.map((point) => [point.tenor, point]) ?? []);
  let latestPriceAt = 0;
  const rows: BondRow[] = TREASURY_FUTURES.map((future) => {
    const print = prints.get(future.symbol);
    const point = points.get(future.tenor);
    if (print?.asOf != null && print.asOf > latestPriceAt) latestPriceAt = print.asOf;
    return {
      tenor: future.tenor,
      futureSymbol: future.symbol,
      price: print?.price ?? null,
      priceChg: print?.change ?? null,
      yieldPct: point?.yieldPct ?? null,
      yieldBp: point?.yieldBp ?? null,
    };
  });
  const pricesAsOf = latestPriceAt > 0 ? new Date(latestPriceAt * 1000).toISOString() : null;
  return {
    status: snapshot ? "ok" : "unavailable",
    yieldsAsOf: snapshot?.latestDate ?? null,
    previousClose: snapshot?.previousDate ?? null,
    pricesAsOf,
    rows,
    curve2s10s: read?.curve2s10s ?? null,
    curveState: read?.curveState ?? null,
    riskTone: read?.riskTone ?? null,
    opinion: read?.opinion ?? null,
    note: BOND_SOURCE_NOTE,
  };
}

export function formatFuturePrice(value: number): string {
  return value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 5 });
}
