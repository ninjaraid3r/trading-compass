import { createServerFn } from "@tanstack/react-start";
import { addCalendarDays, easternDateIso } from "./eastern-time";
import { OPTIONS_CACHE_MS } from "./feed-policy";
import {
  analyzeChain,
  contractsFromAlpaca,
  contractsFromCboe,
  contractsFromPolygon,
  contractsFromTradier,
  emptyOptionsBoard,
  isOptionSymbol,
  underlyingIvFromCboe,
  type ChainContract,
  type OptionSymbol,
  type OptionsBoard,
} from "./options-chain";
import { getSparkPrints } from "./yahoo-market.server";

const CBOE_URL: Record<OptionSymbol, string> = {
  SPX: "https://cdn.cboe.com/api/global/delayed_quotes/options/_SPX.json",
  NDX: "https://cdn.cboe.com/api/global/delayed_quotes/options/_NDX.json",
  SPY: "https://cdn.cboe.com/api/global/delayed_quotes/options/SPY.json",
  QQQ: "https://cdn.cboe.com/api/global/delayed_quotes/options/QQQ.json",
};

const YAHOO_SYMBOL: Record<OptionSymbol, string> = {
  SPX: "^GSPC",
  NDX: "^NDX",
  SPY: "SPY",
  QQQ: "QQQ",
};

const cache = new Map<string, { at: number; value: OptionsBoard }>();
const inflight = new Map<string, Promise<OptionsBoard>>();

function isoShift(iso: string, days: number): string {
  const [year, month, day] = iso.split("-").map(Number);
  const shifted = addCalendarDays(year!, month!, day!, days);
  return `${shifted.year}-${String(shifted.month).padStart(2, "0")}-${String(shifted.day).padStart(2, "0")}`;
}

async function fetchCboe(symbol: OptionSymbol): Promise<OptionsBoard> {
  const response = await fetch(CBOE_URL[symbol], {
    headers: {
      "User-Agent": "Mozilla/5.0",
      Accept: "application/json",
      Referer: "https://www.cboe.com/",
    },
    redirect: "follow",
  });
  if (!response.ok) throw new Error(`cboe ${response.status}`);
  const text = await response.text();
  if (!text.startsWith("{")) throw new Error("cboe payload was not json");
  const payload = JSON.parse(text) as unknown;
  const parsed = contractsFromCboe(payload);
  const spark = parsed.spot == null ? await getSparkPrints([YAHOO_SYMBOL[symbol]]) : null;
  const spot = parsed.spot ?? spark?.get(YAHOO_SYMBOL[symbol])?.price ?? null;
  if (spot == null) return emptyOptionsBoard(symbol);
  return analyzeChain({
    symbol,
    spot,
    asOf: parsed.asOf,
    source: "cboe-delayed",
    contracts: parsed.contracts,
    now: new Date(),
    underlyingIv: underlyingIvFromCboe(payload),
  });
}

async function fetchAlpaca(
  symbol: "SPY" | "QQQ",
  feed: "opra" | "indicative",
): Promise<OptionsBoard | null> {
  const key = process.env["ALPACA_API_KEY_ID"];
  const secret = process.env["ALPACA_API_SECRET_KEY"];
  if (!key || !secret) return null;
  const spotPrint = await getSparkPrints([symbol]);
  const spot = spotPrint.get(symbol)?.price;
  if (spot == null) return null;
  const today = easternDateIso(new Date());
  const until = isoShift(today, 14);
  const contracts: ChainContract[] = [];
  let pageToken = "";
  for (let page = 0; page < 4; page++) {
    const url = new URL(`https://data.alpaca.markets/v1beta1/options/snapshots/${symbol}`);
    url.searchParams.set("feed", feed);
    url.searchParams.set("limit", "1000");
    url.searchParams.set("strike_price_gte", (spot * 0.9).toFixed(2));
    url.searchParams.set("strike_price_lte", (spot * 1.1).toFixed(2));
    url.searchParams.set("expiration_date_gte", today);
    url.searchParams.set("expiration_date_lte", until);
    if (pageToken) url.searchParams.set("page_token", pageToken);
    const response = await fetch(url, {
      headers: {
        "APCA-API-KEY-ID": key,
        "APCA-API-SECRET-KEY": secret,
        Accept: "application/json",
      },
    });
    if (!response.ok) return null;
    const payload = (await response.json()) as unknown;
    contracts.push(...contractsFromAlpaca(payload));
    const token = (payload as { next_page_token?: unknown }).next_page_token;
    if (typeof token !== "string" || token.length === 0) break;
    pageToken = token;
  }
  if (contracts.length === 0) return null;
  if (feed === "indicative" && !contracts.some((contract) => contract.openInterest > 0))
    return null;
  return analyzeChain({
    symbol,
    spot,
    asOf: new Date().toISOString(),
    source: feed === "opra" ? "alpaca-opra" : "alpaca-indicative",
    contracts,
    now: new Date(),
  });
}

function tradierDates(payload: unknown): string[] {
  const root = payload && typeof payload === "object" ? (payload as Record<string, unknown>) : null;
  const expirations = root?.["expirations"];
  const box =
    expirations && typeof expirations === "object"
      ? (expirations as Record<string, unknown>)
      : null;
  const date = box?.["date"];
  const list = Array.isArray(date) ? date : typeof date === "string" ? [date] : [];
  return list.filter((item): item is string => typeof item === "string");
}

async function fetchTradier(symbol: "SPX" | "NDX"): Promise<OptionsBoard | null> {
  const token = process.env["TRADIER_TOKEN"];
  if (!token) return null;
  const headers = { Authorization: `Bearer ${token}`, Accept: "application/json" };
  const expirations = await fetch(
    `https://api.tradier.com/v1/markets/options/expirations?symbol=${symbol}&includeAllRoots=true`,
    { headers },
  );
  if (!expirations.ok) return null;
  const today = easternDateIso(new Date());
  const dates = tradierDates(await expirations.json())
    .filter((date) => date >= today)
    .slice(0, 4);
  const contracts: ChainContract[] = [];
  for (const date of dates) {
    const chain = await fetch(
      `https://api.tradier.com/v1/markets/options/chains?symbol=${symbol}&expiration=${date}&greeks=true`,
      { headers },
    );
    if (!chain.ok) continue;
    contracts.push(...contractsFromTradier(await chain.json()));
  }
  if (contracts.length === 0) return null;
  const spot = (await getSparkPrints([YAHOO_SYMBOL[symbol]])).get(YAHOO_SYMBOL[symbol])?.price;
  if (spot == null) return null;
  const realtime = process.env["TRADIER_REALTIME"]?.trim().toLowerCase() === "live";
  return analyzeChain({
    symbol,
    spot,
    asOf: new Date().toISOString(),
    source: realtime ? "tradier-realtime" : "tradier-delayed",
    contracts,
    now: new Date(),
  });
}

async function fetchPolygon(symbol: "SPX" | "NDX"): Promise<OptionsBoard | null> {
  const key = process.env["POLYGON_API_KEY"];
  if (!key) return null;
  const spot = (await getSparkPrints([YAHOO_SYMBOL[symbol]])).get(YAHOO_SYMBOL[symbol])?.price;
  if (spot == null) return null;
  const underlying = symbol === "SPX" ? "I:SPX" : "I:NDX";
  const url = new URL(
    `https://api.polygon.io/v3/snapshot/options/${encodeURIComponent(underlying)}`,
  );
  url.searchParams.set("limit", "250");
  url.searchParams.set("strike_price.gte", String(Math.round(spot * 0.92)));
  url.searchParams.set("strike_price.lte", String(Math.round(spot * 1.08)));
  url.searchParams.set("apiKey", key);
  const response = await fetch(url, { headers: { Accept: "application/json" } });
  if (!response.ok) return null;
  const parsed = contractsFromPolygon(await response.json());
  if (parsed.contracts.length === 0) return null;
  return analyzeChain({
    symbol,
    spot,
    asOf: parsed.asOf ?? new Date().toISOString(),
    source: "polygon-realtime",
    contracts: parsed.contracts,
    now: new Date(),
  });
}

async function loadBoard(symbol: OptionSymbol): Promise<OptionsBoard> {
  try {
    if (symbol === "SPX" || symbol === "NDX") {
      const polygon = await fetchPolygon(symbol);
      if (polygon && polygon.status === "ok") return polygon;
      const tradier = await fetchTradier(symbol);
      if (tradier && tradier.status === "ok") return tradier;
    }
    if (symbol === "SPY" || symbol === "QQQ") {
      const opra = await fetchAlpaca(symbol, "opra");
      if (opra && opra.status === "ok") return opra;
      const indicative = await fetchAlpaca(symbol, "indicative");
      if (indicative && indicative.status === "ok") return indicative;
    }
    return await fetchCboe(symbol);
  } catch {
    return emptyOptionsBoard(symbol);
  }
}

/** SPX/NDX try Polygon, then Tradier, then the delayed Cboe chain. SPY/QQQ try Alpaca OPRA, then indicative, then Cboe. */
export const getOptionsBoard = createServerFn({ method: "GET" })
  .inputValidator((input: { symbol: string }) => {
    if (!isOptionSymbol(input.symbol)) throw new Error("Unsupported options symbol");
    return { symbol: input.symbol };
  })
  .handler(async ({ data }): Promise<OptionsBoard> => {
    const symbol = data.symbol;
    const hit = cache.get(symbol);
    if (hit && Date.now() - hit.at < OPTIONS_CACHE_MS) return hit.value;
    const pending = inflight.get(symbol);
    if (pending) return pending;
    const request = loadBoard(symbol).then((value) => {
      cache.set(symbol, { at: Date.now(), value });
      return value;
    });
    inflight.set(symbol, request);
    try {
      return await request;
    } finally {
      inflight.delete(symbol);
    }
  });
