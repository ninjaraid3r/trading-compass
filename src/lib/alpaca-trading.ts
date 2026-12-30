export const PAPER_TRADING_URL = "https://paper-api.alpaca.markets";
export const LIVE_TRADING_URL = "https://api.alpaca.markets";

export type TradingMode = "paper" | "live";
export type OrderSide = "buy" | "sell";
export type OrderType = "market" | "limit";
export type TimeInForce = "day" | "gtc";

export type OrderDraft = {
  asset: "stock" | "option";
  symbol: string;
  side: OrderSide;
  type: OrderType;
  qty: number;
  timeInForce: TimeInForce;
  limitPrice?: number | null;
};

export type OrderPayload = {
  symbol: string;
  qty: string;
  side: OrderSide;
  type: OrderType;
  time_in_force: TimeInForce;
  limit_price?: string;
};

/** Paper unless the server explicitly sets ALPACA_TRADING_MODE=live. */
export function resolveTradingMode(raw: string | undefined): {
  mode: TradingMode;
  baseUrl: string;
} {
  if (raw?.trim().toLowerCase() === "live") return { mode: "live", baseUrl: LIVE_TRADING_URL };
  return { mode: "paper", baseUrl: PAPER_TRADING_URL };
}

export function passcodesMatch(provided: string, expected: string | undefined): boolean {
  if (!expected || expected.length < 4) return false;
  const given = provided.trim();
  if (given.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < given.length; i++) diff |= given.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}

const PASSCODE_WINDOW_MS = 15 * 60_000;
const PASSCODE_MAX_FAILURES = 5;
const passcodeFailures = new Map<string, { failures: number; resetAt: number }>();

/** Five misses lock that signed-in viewer out of order actions for 15 minutes. */
export function passcodeAttemptAllowed(viewer: string, now = Date.now()): boolean {
  const row = passcodeFailures.get(viewer);
  if (!row || row.resetAt <= now) return true;
  return row.failures < PASSCODE_MAX_FAILURES;
}

export function recordPasscodeFailure(viewer: string, now = Date.now()): void {
  const row = passcodeFailures.get(viewer);
  if (!row || row.resetAt <= now) {
    passcodeFailures.set(viewer, { failures: 1, resetAt: now + PASSCODE_WINDOW_MS });
    return;
  }
  row.failures += 1;
}

export function clearPasscodeFailures(viewer: string): void {
  passcodeFailures.delete(viewer);
}

const STOCKS = new Set(["SPY", "QQQ"]);

function optionRoot(symbol: string): string | null {
  const match = /^([A-Z0-9]+)\d{6}[CP]\d{8}$/.exec(symbol.trim());
  return match?.[1] ?? null;
}

export function tradableUnderlying(
  symbol: string,
  asset: "stock" | "option",
): "SPY" | "QQQ" | null {
  if (asset === "stock")
    return STOCKS.has(symbol.trim().toUpperCase())
      ? (symbol.trim().toUpperCase() as "SPY" | "QQQ")
      : null;
  const root = optionRoot(symbol);
  if (!root || root.includes("SPX") || root.includes("NDX")) return null;
  if (root.endsWith("SPY")) return "SPY";
  if (root.endsWith("QQQ")) return "QQQ";
  return null;
}

export function buildOrderPayload(
  draft: OrderDraft,
): { ok: true; body: OrderPayload } | { ok: false; error: string } {
  if (!Number.isInteger(draft.qty) || draft.qty < 1 || draft.qty > 1000) {
    return { ok: false, error: "Quantity must be a whole number from 1 to 1000." };
  }
  const symbol = draft.symbol.trim().toUpperCase();
  if (!tradableUnderlying(symbol, draft.asset)) {
    return {
      ok: false,
      error:
        draft.asset === "option"
          ? "Only single-leg SPY and QQQ contracts can be sent. SPX and NDX are not tradable on Alpaca."
          : "Stock orders are limited to SPY and QQQ.",
    };
  }
  if (draft.asset === "option" && draft.timeInForce !== "day") {
    return { ok: false, error: "Option orders use day time-in-force." };
  }
  if (draft.type === "limit" && (draft.limitPrice == null || !(draft.limitPrice > 0))) {
    return { ok: false, error: "A limit order needs a price above zero." };
  }
  const body: OrderPayload = {
    symbol,
    qty: String(draft.qty),
    side: draft.side,
    type: draft.type,
    time_in_force: draft.asset === "option" ? "day" : draft.timeInForce,
  };
  if (draft.type === "limit" && draft.limitPrice != null)
    body.limit_price = String(draft.limitPrice);
  return { ok: true, body };
}

export function tradingOrderUrl(baseUrl: string): string {
  return `${baseUrl.replace(/\/$/, "")}/v2/orders`;
}

export async function alpacaRequest(args: {
  fetchImpl: typeof fetch;
  baseUrl: string;
  key: string;
  secret: string;
  path: string;
  method?: "GET" | "POST" | "DELETE";
  body?: unknown;
}): Promise<{ ok: boolean; status: number; json: unknown }> {
  const init: RequestInit = {
    method: args.method ?? "GET",
    headers: {
      "APCA-API-KEY-ID": args.key,
      "APCA-API-SECRET-KEY": args.secret,
      Accept: "application/json",
      ...(args.body ? { "Content-Type": "application/json" } : {}),
    },
  };
  if (args.body) init.body = JSON.stringify(args.body);
  const response = await args.fetchImpl(`${args.baseUrl.replace(/\/$/, "")}${args.path}`, init);
  const text = await response.text();
  let json: unknown = null;
  if (text) {
    try {
      json = JSON.parse(text) as unknown;
    } catch {
      json = { message: text.slice(0, 180) };
    }
  }
  return { ok: response.ok, status: response.status, json };
}
