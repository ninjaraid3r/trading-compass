export type MoveBand = {
  points: number;
  upPct: number;
  downPct: number;
  upper: number;
  lower: number;
};

/** Symmetric band from an ATM straddle. Up and down percents are the straddle divided by spot. */
export function expectedMoveBand(spot: number, points: number): MoveBand | null {
  if (!(spot > 0) || !(points >= 0)) return null;
  const pct = (points / spot) * 100;
  return { points, upPct: pct, downPct: pct, upper: spot + points, lower: spot - points };
}

export type MoveVerdict = "overpriced" | "underpriced" | "matched";

/** The straddle overpriced the day when the actual high-low range finished inside it. */
export function expectedMoveVerdict(actualRange: number, expectedPoints: number): MoveVerdict | null {
  if (!(actualRange >= 0) || !(expectedPoints > 0)) return null;
  if (Math.abs(actualRange - expectedPoints) / expectedPoints < 0.02) return "matched";
  return actualRange < expectedPoints ? "overpriced" : "underpriced";
}

export type MoveHistoryRow = {
  date: string;
  symbol: string;
  expectedPoints: number;
  actualRange: number;
  verdict: MoveVerdict;
};

export function scoreExpectedMove(date: string, symbol: string, expectedPoints: number, actualHigh: number, actualLow: number): MoveHistoryRow | null {
  const verdict = expectedMoveVerdict(actualHigh - actualLow, expectedPoints);
  if (!verdict || !(actualHigh >= actualLow)) return null;
  return { date, symbol, expectedPoints, actualRange: actualHigh - actualLow, verdict };
}
