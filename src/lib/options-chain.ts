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
  source: "cboe-delayed" | "alpaca-indicative" | null;
  asOf: string | null;
  spot: number | null;
  callWall: number | null;
  putWall: number | null;
  gammaFlip: number | null;
  netGexMillions: number | null;
  regime: "Positive gamma" | "Negative gamma" | null;
  putCallOi: number | null;
  putCallVolume: number | null;
  atmIv: number | null;
  nearest: MoveEstimate | null;
  weekly: MoveEstimate | null;
  strikes: GexStrike[];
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

export function analyzeChain(input: {
  symbol: OptionSymbol;
  spot: number;
  asOf: string | null;
  source: "cboe-delayed" | "alpaca-indicative";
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
  let cumulative = 0;
  let gammaFlip: number | null = null;
  let flipDistance = Infinity;
  for (const row of strikes) {
    const previous = cumulative;
    cumulative += row.netGex;
    if (previous === 0) continue;
    const crossed =
      cumulative === 0 || (previous < 0 && cumulative > 0) || (previous > 0 && cumulative < 0);
    if (!crossed) continue;
    const distance = Math.abs(row.strike - input.spot);
    if (distance < flipDistance) {
      flipDistance = distance;
      gammaFlip = row.strike;
    }
  }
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
    asOf: input.asOf,
    spot: input.spot,
    callWall: callWall && callWall.callGex > 0 ? callWall.strike : null,
    putWall: putWall && putWall.putGex > 0 ? putWall.strike : null,
    gammaFlip,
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

export function emptyOptionsBoard(symbol: OptionSymbol): OptionsBoard {
  return {
    status: "unavailable",
    symbol,
    source: null,
    asOf: null,
    spot: null,
    callWall: null,
    putWall: null,
    gammaFlip: null,
    netGexMillions: null,
    regime: null,
    putCallOi: null,
    putCallVolume: null,
    atmIv: null,
    nearest: null,
    weekly: null,
    strikes: [],
    note: OPTIONS_NOTE,
  };
}

export { addDaysIso };
