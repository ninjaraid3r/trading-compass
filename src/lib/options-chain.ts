import { easternDateIso, easternInstant, weekdayInZone, zonedInstant } from "./eastern-time";

export const OPTION_SYMBOLS = ["SPX", "SPY", "QQQ", "NDX"] as const;
export type OptionSymbol = (typeof OPTION_SYMBOLS)[number];

export type ChainContract = {
  expiration: string;
  right: "C" | "P";
  strike: number;
  bid: number;
  ask: number;
  theo: number | null;
  iv: number | null;
  gamma: number | null;
  openInterest: number;
  volume: number;
};

export type GexStrike = { strike: number; callGex: number; putGex: number; netGex: number };

export type StrikeRow = {
  strike: number;
  callOi: number;
  putOi: number;
  callVolume: number;
  putVolume: number;
  callGex: number;
  putGex: number;
  netGex: number;
};

export type VolumeStrike = { strike: number; value: number };

/** Interpolated zero of cumulative net gamma. `below` is the sign under the level. */
export type GammaFlipLevel = {
  strike: number;
  below: "positive" | "negative";
  above: "positive" | "negative";
};

export type ExpiryLadder = {
  expiration: string;
  rows: StrikeRow[];
  flips: GammaFlipLevel[];
  callWallOi: number | null;
  putWallOi: number | null;
  callWallVol: number | null;
  putWallVol: number | null;
  topCallVolume: VolumeStrike[];
  topPutVolume: VolumeStrike[];
};

export type OptionsFeed =
  | "cboe-delayed"
  | "alpaca-indicative"
  | "alpaca-opra"
  | "tradier-delayed"
  | "tradier-realtime"
  | "polygon-realtime";

export type DataFreshness = "realtime" | "delayed";

export type MoveEstimate = {
  expiration: string;
  label: string;
  points: number | null;
  percent: number | null;
  method: "straddle" | "theo" | "iv" | null;
};

export type OptionsBoard = {
  status: "ok" | "unavailable";
  symbol: OptionSymbol;
  source: OptionsFeed | null;
  freshness: DataFreshness;
  asOf: string | null;
  spot: number | null;
  callWall: number | null;
  putWall: number | null;
  callWallOi: number | null;
  putWallOi: number | null;
  callWallVol: number | null;
  putWallVol: number | null;
  topCallVolume: VolumeStrike[];
  topPutVolume: VolumeStrike[];
  gammaFlip: number | null;
  flips: GammaFlipLevel[];
  netGexMillions: number | null;
  regime: "Positive gamma" | "Negative gamma" | null;
  putCallOi: number | null;
  putCallVolume: number | null;
  atmIv: number | null;
  nearest: MoveEstimate | null;
  weekly: MoveEstimate | null;
  strikes: GexStrike[];
  ladders: ExpiryLadder[];
  note: string;
};

export const OPTIONS_NOTE =
  "Delayed or indicative options. Call wall is the strike with the most call gamma × open interest; put wall is the same for puts. Net GEX uses the desk sign (calls positive, puts negative) in $ millions per 1% move, not a measured dealer book. IV rank is omitted until a daily IV history exists. Expected move is the ATM straddle when a quote or theo is present, otherwise spot × ATM IV × √(time).";

const OCC_TAIL = /(\d{6})([CP])(\d{8})$/;

export function isOptionSymbol(value: string): value is OptionSymbol {
  return (OPTION_SYMBOLS as readonly string[]).includes(value);
}

function num(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (value == null || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

export function decimalIv(value: number | null): number | null {
  if (value == null || value <= 0 || value > 3) return null;
  return value;
}

/** Dollars of gamma per 1% spot move. */
export function contractGex(gamma: number, openInterest: number, spot: number): number {
  return gamma * openInterest * 100 * spot * spot * 0.01;
}

export function parseOcc(
  symbol: string,
): { expiration: string; right: "C" | "P"; strike: number } | null {
  const match = OCC_TAIL.exec(symbol.trim());
  if (!match) return null;
  const yymmdd = match[1]!;
  const right = match[2] as "C" | "P";
  const strike = Number(match[3]) / 1000;
  if (!Number.isFinite(strike)) return null;
  return {
    expiration: `20${yymmdd.slice(0, 2)}-${yymmdd.slice(2, 4)}-${yymmdd.slice(4)}`,
    right,
    strike,
  };
}

export function cboeTimestampIso(stamp: string): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/.exec(stamp.trim());
  if (!match) return null;
  return zonedInstant(
    "America/Chicago",
    Number(match[1]),
    Number(match[2]),
    Number(match[3]),
    Number(match[4]),
    Number(match[5]),
    Number(match[6] ?? 0),
  ).toISOString();
}

export function contractsFromCboe(payload: unknown): {
  spot: number | null;
  asOf: string | null;
  contracts: ChainContract[];
} {
  const root = asRecord(payload);
  const data = asRecord(root?.["data"]);
  const asOfRaw = typeof root?.["timestamp"] === "string" ? root["timestamp"] : null;
  const contracts: ChainContract[] = [];
  const options = data?.["options"];
  if (Array.isArray(options)) {
    for (const item of options) {
      const row = asRecord(item);
      if (!row || typeof row["option"] !== "string") continue;
      const parsed = parseOcc(row["option"]);
      if (!parsed) continue;
      contracts.push({
        expiration: parsed.expiration,
        right: parsed.right,
        strike: parsed.strike,
        bid: num(row["bid"]) ?? 0,
        ask: num(row["ask"]) ?? 0,
        theo: num(row["theo"]),
        iv: decimalIv(num(row["iv"])),
        gamma: num(row["gamma"]),
        openInterest: num(row["open_interest"]) ?? 0,
        volume: num(row["volume"]) ?? 0,
      });
    }
  }
  return {
    spot: num(data?.["current_price"]),
    asOf: asOfRaw ? cboeTimestampIso(asOfRaw) : null,
    contracts,
  };
}

export function underlyingIvFromCboe(payload: unknown): number | null {
  const data = asRecord(asRecord(payload)?.["data"]);
  const iv30 = num(data?.["iv30"]);
  return iv30 != null && iv30 > 0 ? iv30 / 100 : null;
}

function premium(contract: ChainContract): { price: number; method: "straddle" | "theo" } | null {
  if (contract.bid > 0 && contract.ask >= contract.bid)
    return { price: (contract.bid + contract.ask) / 2, method: "straddle" };
  if (contract.theo != null && contract.theo > 0) return { price: contract.theo, method: "theo" };
  return null;
}

function addDaysIso(iso: string, days: number): string {
  const [year, month, day] = iso.split("-").map(Number);
  const shifted = new Date(Date.UTC(year!, month! - 1, day! + days));
  return `${shifted.getUTCFullYear()}-${String(shifted.getUTCMonth() + 1).padStart(2, "0")}-${String(shifted.getUTCDate()).padStart(2, "0")}`;
}

function yearFraction(expiration: string, now: Date, zeroDte: boolean): number {
  const [year, month, day] = expiration.split("-").map(Number);
  const close = easternInstant(year!, month!, day!, 16, 0);
  const seconds = Math.max(15 * 60, (close.getTime() - now.getTime()) / 1000);
  if (zeroDte) return seconds / (365 * 24 * 3600);
  return Math.max(seconds / (365 * 24 * 3600), 1 / 365);
}

function estimateMove(
  expiration: string,
  label: string,
  contracts: ChainContract[],
  spot: number,
  now: Date,
  zeroDte: boolean,
): MoveEstimate {
  const atStrike = new Map<number, { call?: ChainContract; put?: ChainContract }>();
  for (const contract of contracts) {
    if (contract.expiration !== expiration) continue;
    const row = atStrike.get(contract.strike) ?? {};
    if (contract.right === "C") row.call = contract;
    else row.put = contract;
    atStrike.set(contract.strike, row);
  }
  let bestStrike: number | null = null;
  let bestDistance = Infinity;
  for (const strike of atStrike.keys()) {
    const distance = Math.abs(strike - spot);
    if (distance < bestDistance) {
      bestDistance = distance;
      bestStrike = strike;
    }
  }
  const pair = bestStrike == null ? null : atStrike.get(bestStrike);
  const callPrem = pair?.call ? premium(pair.call) : null;
  const putPrem = pair?.put ? premium(pair.put) : null;
  if (callPrem && putPrem) {
    const points = callPrem.price + putPrem.price;
    const method =
      callPrem.method === "straddle" && putPrem.method === "straddle" ? "straddle" : "theo";
    return { expiration, label, points, percent: (points / spot) * 100, method };
  }
  const ivs = [pair?.call?.iv, pair?.put?.iv].filter((iv): iv is number => iv != null);
  const iv = ivs.length ? ivs.reduce((sum, value) => sum + value, 0) / ivs.length : null;
  if (iv == null) return { expiration, label, points: null, percent: null, method: null };
  const points = spot * iv * Math.sqrt(yearFraction(expiration, now, zeroDte));
  return { expiration, label, points, percent: (points / spot) * 100, method: "iv" };
}

/** Zero crossings of cumulative net GEX, linearly interpolated between strikes. */
export function interpolateGammaFlips(
  points: { strike: number; netGex: number }[],
): GammaFlipLevel[] {
  const rows = points
    .filter((point) => Number.isFinite(point.strike) && Number.isFinite(point.netGex))
    .sort((a, b) => a.strike - b.strike);
  const flips: GammaFlipLevel[] = [];
  let cumulative = 0;
  let previousStrike: number | null = null;
  for (const row of rows) {
    const previous = cumulative;
    cumulative += row.netGex;
    if (previousStrike == null || previous === 0) {
      previousStrike = row.strike;
      continue;
    }
    const crossed = (previous < 0 && cumulative > 0) || (previous > 0 && cumulative < 0);
    const landed = cumulative === 0;
    if (crossed || landed) {
      const span = row.strike - previousStrike;
      const weight = Math.abs(previous) + Math.abs(cumulative);
      const fraction = weight === 0 ? 1 : Math.abs(previous) / weight;
      const below = previous < 0 ? "negative" : "positive";
      flips.push({
        strike: previousStrike + span * fraction,
        below,
        above: landed
          ? below === "negative"
            ? "positive"
            : "negative"
          : cumulative < 0
            ? "negative"
            : "positive",
      });
    }
    previousStrike = row.strike;
  }
  return flips;
}

export function gammaRegions(
  flips: GammaFlipLevel[],
  low: number,
  high: number,
): { low: number; high: number; tone: "positive" | "negative" }[] {
  if (!(high > low) || flips.length === 0) return [];
  const sorted = [...flips].sort((a, b) => a.strike - b.strike);
  const regions: { low: number; high: number; tone: "positive" | "negative" }[] = [];
  const first = sorted[0]!;
  if (first.strike > low)
    regions.push({ low, high: Math.min(high, first.strike), tone: first.below });
  for (let index = 0; index < sorted.length; index++) {
    const flip = sorted[index]!;
    const start = Math.max(low, flip.strike);
    const end = index + 1 < sorted.length ? Math.min(high, sorted[index + 1]!.strike) : high;
    if (end > start) regions.push({ low: start, high: end, tone: flip.above });
  }
  return regions.filter((region) => region.high > region.low);
}

export function selectVolumeWalls(
  rows: { strike: number; callVolume: number; putVolume: number }[],
): {
  callWall: number | null;
  putWall: number | null;
  topCalls: VolumeStrike[];
  topPuts: VolumeStrike[];
} {
  const topCalls = rows
    .filter((row) => row.callVolume > 0)
    .sort((a, b) => b.callVolume - a.callVolume || a.strike - b.strike)
    .slice(0, 3)
    .map((row) => ({ strike: row.strike, value: row.callVolume }));
  const topPuts = rows
    .filter((row) => row.putVolume > 0)
    .sort((a, b) => b.putVolume - a.putVolume || a.strike - b.strike)
    .slice(0, 3)
    .map((row) => ({ strike: row.strike, value: row.putVolume }));
  return {
    callWall: topCalls[0]?.strike ?? null,
    putWall: topPuts[0]?.strike ?? null,
    topCalls,
    topPuts,
  };
}

export function selectOiWalls(rows: { strike: number; callOi: number; putOi: number }[]): {
  callWall: number | null;
  putWall: number | null;
} {
  const calls = rows
    .filter((row) => row.callOi > 0)
    .sort((a, b) => b.callOi - a.callOi || a.strike - b.strike);
  const puts = rows
    .filter((row) => row.putOi > 0)
    .sort((a, b) => b.putOi - a.putOi || a.strike - b.strike);
  return { callWall: calls[0]?.strike ?? null, putWall: puts[0]?.strike ?? null };
}

export function freshnessOf(source: OptionsFeed): DataFreshness {
  return source === "alpaca-opra" || source === "polygon-realtime" || source === "tradier-realtime"
    ? "realtime"
    : "delayed";
}

export function freshnessLabel(freshness: DataFreshness): string {
  return freshness === "realtime" ? "REALTIME" : "DELAYED ~15m";
}

export function analyzeChain(input: {
  symbol: OptionSymbol;
  spot: number;
  asOf: string | null;
  source: OptionsFeed;
  contracts: ChainContract[];
  now: Date;
  underlyingIv?: number | null;
}): OptionsBoard {
  const today = easternDateIso(input.now);
  const live = input.contracts.filter((contract) => contract.expiration >= today);
  const byStrike = new Map<
    number,
    {
      callGex: number;
      putGex: number;
      callOi: number;
      putOi: number;
      callVol: number;
      putVol: number;
    }
  >();
  let callOi = 0;
  let putOi = 0;
  let callVol = 0;
  let putVol = 0;
  for (const contract of live) {
    const row = byStrike.get(contract.strike) ?? {
      callGex: 0,
      putGex: 0,
      callOi: 0,
      putOi: 0,
      callVol: 0,
      putVol: 0,
    };
    const gex =
      contract.gamma != null && contract.gamma > 0 && contract.openInterest > 0
        ? contractGex(contract.gamma, contract.openInterest, input.spot)
        : 0;
    if (contract.right === "C") {
      row.callGex += gex;
      row.callOi += contract.openInterest;
      row.callVol += contract.volume;
      callOi += contract.openInterest;
      callVol += contract.volume;
    } else {
      row.putGex += gex;
      row.putOi += contract.openInterest;
      row.putVol += contract.volume;
      putOi += contract.openInterest;
      putVol += contract.volume;
    }
    byStrike.set(contract.strike, row);
  }
  const strikes: GexStrike[] = [...byStrike.entries()]
    .map(([strike, row]) => ({
      strike,
      callGex: row.callGex,
      putGex: row.putGex,
      netGex: row.callGex - row.putGex,
    }))
    .filter((row) => row.callGex > 0 || row.putGex > 0)
    .sort((a, b) => a.strike - b.strike);
  const callWall = strikes.reduce<GexStrike | null>(
    (best, row) => (!best || row.callGex > best.callGex ? row : best),
    null,
  );
  const putWall = strikes.reduce<GexStrike | null>(
    (best, row) => (!best || row.putGex > best.putGex ? row : best),
    null,
  );
  const net = strikes.reduce((sum, row) => sum + row.netGex, 0);
  const expirations = [...new Set(live.map((contract) => contract.expiration))].sort();
  const nearestExp = expirations[0] ?? null;
  const fridays = expirations.filter((expiration) => {
    const [year, month, day] = expiration.split("-").map(Number);
    return weekdayInZone(year!, month!, day!, "America/New_York") === "Fri";
  });
  let weeklyExp = fridays.find((expiration) => expiration !== nearestExp) ?? fridays[0] ?? null;
  if (weeklyExp === nearestExp) {
    const later = fridays.find((expiration) => expiration > (nearestExp ?? ""));
    weeklyExp = later ?? weeklyExp;
  }
  const nearest = nearestExp
    ? estimateMove(
        nearestExp,
        nearestExp === today ? "0DTE" : "NEXT",
        live,
        input.spot,
        input.now,
        nearestExp === today,
      )
    : null;
  const weekly =
    weeklyExp && weeklyExp !== nearestExp
      ? estimateMove(weeklyExp, "WEEKLY", live, input.spot, input.now, false)
      : null;
  const atmPair = nearestExp
    ? live.filter((contract) => contract.expiration === nearestExp && contract.iv != null)
    : [];
  const atmStrike = atmPair.reduce<number | null>((best, contract) => {
    if (best == null) return contract.strike;
    return Math.abs(contract.strike - input.spot) < Math.abs(best - input.spot)
      ? contract.strike
      : best;
  }, null);
  const atmIvs = atmPair
    .filter((contract) => contract.strike === atmStrike && contract.iv != null)
    .map((contract) => contract.iv!);
  const aggregateRows: StrikeRow[] = [...byStrike.entries()]
    .map(([strike, row]) => ({
      strike,
      callOi: row.callOi,
      putOi: row.putOi,
      callVolume: row.callVol,
      putVolume: row.putVol,
      callGex: row.callGex,
      putGex: row.putGex,
      netGex: row.callGex - row.putGex,
    }))
    .sort((a, b) => a.strike - b.strike);
  const oiWalls = selectOiWalls(aggregateRows);
  const volWalls = selectVolumeWalls(aggregateRows);
  const flips = interpolateGammaFlips(
    aggregateRows.map((row) => ({ strike: row.strike, netGex: row.netGex })),
  );
  const gammaFlip =
    flips.reduce<GammaFlipLevel | null>((best, flip) => {
      if (!best) return flip;
      return Math.abs(flip.strike - input.spot) < Math.abs(best.strike - input.spot) ? flip : best;
    }, null)?.strike ?? null;
  const ladderExpirations = expirations.slice(0, 8);
  const ladders: ExpiryLadder[] = ladderExpirations.map((expiration) => {
    const bucket = new Map<number, StrikeRow>();
    for (const contract of live) {
      if (contract.expiration !== expiration) continue;
      if (Math.abs(contract.strike - input.spot) / input.spot > 0.08) continue;
      const row = bucket.get(contract.strike) ?? {
        strike: contract.strike,
        callOi: 0,
        putOi: 0,
        callVolume: 0,
        putVolume: 0,
        callGex: 0,
        putGex: 0,
        netGex: 0,
      };
      const gex =
        contract.gamma != null && contract.gamma > 0 && contract.openInterest > 0
          ? contractGex(contract.gamma, contract.openInterest, input.spot)
          : 0;
      if (contract.right === "C") {
        row.callOi += contract.openInterest;
        row.callVolume += contract.volume;
        row.callGex += gex;
      } else {
        row.putOi += contract.openInterest;
        row.putVolume += contract.volume;
        row.putGex += gex;
      }
      row.netGex = row.callGex - row.putGex;
      bucket.set(contract.strike, row);
    }
    const rows = [...bucket.values()]
      .filter(
        (row) =>
          row.callOi > 0 ||
          row.putOi > 0 ||
          row.callVolume > 0 ||
          row.putVolume > 0 ||
          row.netGex !== 0,
      )
      .sort((a, b) => a.strike - b.strike);
    const ladderOi = selectOiWalls(rows);
    const ladderVol = selectVolumeWalls(rows);
    return {
      expiration,
      rows,
      flips: interpolateGammaFlips(rows.map((row) => ({ strike: row.strike, netGex: row.netGex }))),
      callWallOi: ladderOi.callWall,
      putWallOi: ladderOi.putWall,
      callWallVol: ladderVol.callWall,
      putWallVol: ladderVol.putWall,
      topCallVolume: ladderVol.topCalls,
      topPutVolume: ladderVol.topPuts,
    };
  });
  const nearSpot = strikes
    .filter((row) => Math.abs(row.strike - input.spot) / input.spot <= 0.03)
    .sort((a, b) => Math.abs(a.strike - input.spot) - Math.abs(b.strike - input.spot))
    .slice(0, 11)
    .sort((a, b) => a.strike - b.strike);
  const usable = input.spot > 0 && (strikes.length > 0 || nearest?.points != null);
  return {
    status: usable ? "ok" : "unavailable",
    symbol: input.symbol,
    source: input.source,
    freshness: freshnessOf(input.source),
    asOf: input.asOf,
    spot: input.spot,
    callWall: callWall && callWall.callGex > 0 ? callWall.strike : null,
    putWall: putWall && putWall.putGex > 0 ? putWall.strike : null,
    callWallOi: oiWalls.callWall,
    putWallOi: oiWalls.putWall,
    callWallVol: volWalls.callWall,
    putWallVol: volWalls.putWall,
    topCallVolume: volWalls.topCalls,
    topPutVolume: volWalls.topPuts,
    gammaFlip,
    flips,
    netGexMillions: strikes.length ? net / 1_000_000 : null,
    regime: strikes.length ? (net >= 0 ? "Positive gamma" : "Negative gamma") : null,
    putCallOi: callOi > 0 ? putOi / callOi : null,
    putCallVolume: callVol > 0 ? putVol / callVol : null,
    atmIv: atmIvs.length
      ? atmIvs.reduce((sum, value) => sum + value, 0) / atmIvs.length
      : (input.underlyingIv ?? null),
    nearest,
    weekly,
    strikes: nearSpot,
    ladders: ladders.filter((ladder) => ladder.rows.length > 0),
    note: OPTIONS_NOTE,
  };
}

export function contractsFromAlpaca(payload: unknown): ChainContract[] {
  const snapshots = asRecord(asRecord(payload)?.["snapshots"]);
  if (!snapshots) return [];
  const contracts: ChainContract[] = [];
  for (const [symbol, value] of Object.entries(snapshots)) {
    const parsed = parseOcc(symbol);
    const row = asRecord(value);
    if (!parsed || !row) continue;
    const quote = asRecord(row["latestQuote"]);
    const greeks = asRecord(row["greeks"]);
    const bar = asRecord(row["dailyBar"]);
    contracts.push({
      expiration: parsed.expiration,
      right: parsed.right,
      strike: parsed.strike,
      bid: num(quote?.["bp"]) ?? 0,
      ask: num(quote?.["ap"]) ?? 0,
      theo: null,
      iv: decimalIv(num(row["impliedVolatility"])),
      gamma: num(greeks?.["gamma"]),
      openInterest: num(row["openInterest"]) ?? num(row["open_interest"]) ?? 0,
      volume: num(bar?.["v"]) ?? 0,
    });
  }
  return contracts;
}

function occUnderlying(root: string): "SPY" | "QQQ" | null {
  if (root === "SPX" || root === "SPXW" || root === "NDX" || root === "NDXP") return null;
  if (root.endsWith("SPY")) return "SPY";
  if (root.endsWith("QQQ")) return "QQQ";
  return null;
}

/** Equity underlyings Alpaca can trade. Index options return null. */
export function tradableOptionUnderlying(symbol: string): "SPY" | "QQQ" | null {
  const match = /^([A-Z0-9]+)(\d{6})([CP])(\d{8})$/.exec(symbol.trim());
  if (!match) return null;
  return occUnderlying(match[1]!);
}

export function contractsFromTradier(payload: unknown): ChainContract[] {
  const root = asRecord(payload);
  const options = asRecord(root?.["options"]);
  const raw = options?.["option"];
  const list = Array.isArray(raw) ? raw : raw ? [raw] : [];
  const contracts: ChainContract[] = [];
  for (const item of list) {
    const row = asRecord(item);
    if (!row) continue;
    const expiration = typeof row["expiration_date"] === "string" ? row["expiration_date"] : null;
    const rightRaw = typeof row["option_type"] === "string" ? row["option_type"].toLowerCase() : "";
    const strike = num(row["strike_price"]) ?? num(row["strike"]);
    if (!expiration || (rightRaw !== "call" && rightRaw !== "put") || strike == null) continue;
    const greeks = asRecord(row["greeks"]);
    const iv = decimalIv(
      num(greeks?.["mid_iv"]) ?? num(greeks?.["smv_vol"]) ?? num(row["implied_volatility"]),
    );
    contracts.push({
      expiration,
      right: rightRaw === "call" ? "C" : "P",
      strike,
      bid: num(row["bid"]) ?? 0,
      ask: num(row["ask"]) ?? 0,
      theo: null,
      iv,
      gamma: num(greeks?.["gamma"]),
      openInterest: num(row["open_interest"]) ?? 0,
      volume: num(row["volume"]) ?? 0,
    });
  }
  return contracts;
}

export function contractsFromPolygon(payload: unknown): {
  contracts: ChainContract[];
  asOf: string | null;
} {
  const root = asRecord(payload);
  const results = root?.["results"];
  const list = Array.isArray(results) ? results : [];
  const contracts: ChainContract[] = [];
  let latest = 0;
  for (const item of list) {
    const row = asRecord(item);
    const details = asRecord(row?.["details"]);
    if (!details) continue;
    const expiration =
      typeof details["expiration_date"] === "string" ? details["expiration_date"] : null;
    const contractType =
      typeof details["contract_type"] === "string" ? details["contract_type"].toLowerCase() : "";
    const strike = num(details["strike_price"]);
    if (!expiration || (contractType !== "call" && contractType !== "put") || strike == null)
      continue;
    const greeks = asRecord(row?.["greeks"]);
    const quote = asRecord(row?.["last_quote"]);
    const day = asRecord(row?.["day"]);
    const updated = num(quote?.["last_updated"]);
    if (updated != null && updated > latest) latest = updated;
    contracts.push({
      expiration,
      right: contractType === "call" ? "C" : "P",
      strike,
      bid: num(quote?.["bid"]) ?? 0,
      ask: num(quote?.["ask"]) ?? 0,
      theo: null,
      iv: decimalIv(num(row?.["implied_volatility"])),
      gamma: num(greeks?.["gamma"]),
      openInterest: num(row?.["open_interest"]) ?? 0,
      volume: num(day?.["volume"]) ?? 0,
    });
  }
  let asOf: string | null = null;
  if (latest > 0) {
    const millis = latest > 1e15 ? latest / 1e6 : latest > 1e12 ? latest / 1e3 : latest;
    const date = new Date(millis);
    asOf = Number.isNaN(date.getTime()) ? null : date.toISOString();
  }
  return { contracts, asOf };
}

export function emptyOptionsBoard(symbol: OptionSymbol): OptionsBoard {
  return {
    status: "unavailable",
    symbol,
    source: null,
    freshness: "delayed",
    asOf: null,
    spot: null,
    callWall: null,
    putWall: null,
    callWallOi: null,
    putWallOi: null,
    callWallVol: null,
    putWallVol: null,
    topCallVolume: [],
    topPutVolume: [],
    gammaFlip: null,
    flips: [],
    netGexMillions: null,
    regime: null,
    putCallOi: null,
    putCallVolume: null,
    atmIv: null,
    nearest: null,
    weekly: null,
    strikes: [],
    ladders: [],
    note: OPTIONS_NOTE,
  };
}
