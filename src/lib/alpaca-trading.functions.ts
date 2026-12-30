import { createServerFn } from "@tanstack/react-start";
import {
  alpacaRequest,
  buildOrderPayload,
  clearPasscodeFailures,
  passcodeAttemptAllowed,
  passcodesMatch,
  recordPasscodeFailure,
  resolveTradingMode,
  type OrderDraft,
  type TradingMode,
} from "./alpaca-trading";
import { signedInTrader } from "./trading-guard.server";
import { getSparkPrints } from "./yahoo-market.server";

export type TradingAccount = {
  equity: number | null;
  buyingPower: number | null;
  optionsLevel: number | null;
  status: string | null;
};

export type TradingPosition = {
  symbol: string;
  qty: string;
  side: string;
  marketValue: number | null;
  currentPrice: number | null;
  unrealizedPl: number | null;
  assetClass: string;
};

export type TradingOrder = {
  id: string;
  symbol: string;
  side: string;
  qty: string;
  type: string;
  limitPrice: string | null;
  filledAvgPrice: string | null;
  filledQty: string | null;
  timeInForce: string;
  status: string;
  submittedAt: string | null;
};

export type OptionContractChoice = {
  symbol: string;
  expiration: string;
  type: "call" | "put";
  strike: number;
};

export type TradingDesk = {
  mode: TradingMode;
  keysConfigured: boolean;
  passcodeConfigured: boolean;
  account: TradingAccount | null;
  positions: TradingPosition[];
  openOrders: TradingOrder[];
  history: TradingOrder[];
  error: string | null;
};

function asRecord(value: unknown): Record<string, unknown> | null {
  if (value == null || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function num(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() && Number.isFinite(Number(value)))
    return Number(value);
  return null;
}

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value : null;
}

function credentials(): { key: string; secret: string; mode: TradingMode; baseUrl: string } | null {
  const key = process.env["ALPACA_API_KEY_ID"];
  const secret = process.env["ALPACA_API_SECRET_KEY"];
  if (!key || !secret) return null;
  const resolved = resolveTradingMode(process.env["ALPACA_TRADING_MODE"]);
  return { key, secret, mode: resolved.mode, baseUrl: resolved.baseUrl };
}

function readOrder(value: unknown): TradingOrder | null {
  const row = asRecord(value);
  const id = text(row?.["id"]);
  const symbol = text(row?.["symbol"]);
  if (!id || !symbol) return null;
  return {
    id,
    symbol,
    side: text(row?.["side"]) ?? "",
    qty: text(row?.["qty"]) ?? "",
    type: text(row?.["type"]) ?? "",
    limitPrice: text(row?.["limit_price"]),
    filledAvgPrice: text(row?.["filled_avg_price"]),
    filledQty: text(row?.["filled_qty"]),
    timeInForce: text(row?.["time_in_force"]) ?? "",
    status: text(row?.["status"]) ?? "",
    submittedAt: text(row?.["submitted_at"]),
  };
}

function authorize(passcode: string, viewer: string): string | null {
  if (!passcodeAttemptAllowed(viewer)) return "Too many passcode attempts. Try again later.";
  const expected = process.env["TRADING_PASSCODE"];
  if (!expected || expected.length < 4)
    return "Set TRADING_PASSCODE on the server before placing or canceling orders.";
  if (!passcodesMatch(passcode, expected)) {
    recordPasscodeFailure(viewer);
    return "Trading passcode was not accepted.";
  }
  clearPasscodeFailures(viewer);
  return null;
}

export const getTradingDesk = createServerFn({ method: "GET" }).handler(
  async (): Promise<TradingDesk> => {
    const viewer = await signedInTrader();
    const resolved = resolveTradingMode(process.env["ALPACA_TRADING_MODE"]);
    const auth = credentials();
    const base = {
      mode: resolved.mode,
      keysConfigured: Boolean(auth),
      passcodeConfigured: (process.env["TRADING_PASSCODE"]?.length ?? 0) >= 4,
      account: null,
      positions: [] as TradingPosition[],
      openOrders: [] as TradingOrder[],
      history: [] as TradingOrder[],
      error: null as string | null,
    };
    if (!viewer.ok) return { ...base, error: viewer.error };
    if (!auth) return { ...base, error: "Alpaca keys are not configured on the server." };
    try {
      const [accountRes, positionsRes, openRes, historyRes] = await Promise.all([
        alpacaRequest({ fetchImpl: fetch, ...auth, path: "/v2/account" }),
        alpacaRequest({ fetchImpl: fetch, ...auth, path: "/v2/positions" }),
        alpacaRequest({ fetchImpl: fetch, ...auth, path: "/v2/orders?status=open&limit=50" }),
        alpacaRequest({ fetchImpl: fetch, ...auth, path: "/v2/orders?status=closed&limit=20" }),
      ]);
      const accountRow = asRecord(accountRes.json);
      const account: TradingAccount | null = accountRes.ok
        ? {
            equity: num(accountRow?.["equity"]),
            buyingPower: num(accountRow?.["buying_power"]),
            optionsLevel:
              num(accountRow?.["options_trading_level"]) ??
              num(accountRow?.["options_approved_level"]),
            status: text(accountRow?.["status"]),
          }
        : null;
      const positions = Array.isArray(positionsRes.json)
        ? positionsRes.json.flatMap((item) => {
            const row = asRecord(item);
            const symbol = text(row?.["symbol"]);
            if (!symbol) return [];
            return [
              {
                symbol,
                qty: text(row?.["qty"]) ?? "",
                side: text(row?.["side"]) ?? "",
                marketValue: num(row?.["market_value"]),
                currentPrice: num(row?.["current_price"]),
                unrealizedPl: num(row?.["unrealized_pl"]),
                assetClass: text(row?.["asset_class"]) ?? "",
              },
            ];
          })
        : [];
      return {
        ...base,
        account,
        positions,
        openOrders: Array.isArray(openRes.json)
          ? openRes.json.flatMap((item) => readOrder(item) ?? [])
          : [],
        history: Array.isArray(historyRes.json)
          ? historyRes.json.flatMap((item) => readOrder(item) ?? [])
          : [],
        error: accountRes.ok ? null : "Alpaca did not return the account.",
      };
    } catch {
      return { ...base, error: "Alpaca trading request failed." };
    }
  },
);

export const listOptionContracts = createServerFn({ method: "GET" })
  .inputValidator((input: { underlying: string }) => {
    if (input.underlying !== "SPY" && input.underlying !== "QQQ")
      throw new Error("Unsupported underlying");
    return { underlying: input.underlying as "SPY" | "QQQ" };
  })
  .handler(
    async ({ data }): Promise<{ contracts: OptionContractChoice[]; error: string | null }> => {
      const viewer = await signedInTrader();
      if (!viewer.ok) return { contracts: [], error: viewer.error };
      const auth = credentials();
      if (!auth) return { contracts: [], error: "Alpaca keys are not configured on the server." };
      try {
        const spot = (await getSparkPrints([data.underlying])).get(data.underlying)?.price ?? null;
        const url = new URL(`${auth.baseUrl}/v2/options/contracts`);
        url.searchParams.set("underlying_symbols", data.underlying);
        url.searchParams.set("status", "active");
        url.searchParams.set("limit", "200");
        const response = await alpacaRequest({
          fetchImpl: fetch,
          ...auth,
          path: `${url.pathname}${url.search}`,
        });
        const rows = asRecord(response.json)?.["option_contracts"];
        if (!Array.isArray(rows))
          return { contracts: [], error: "Alpaca did not return option contracts." };
        const contracts = rows.flatMap((item): OptionContractChoice[] => {
          const row = asRecord(item);
          const symbol = text(row?.["symbol"]);
          const expiration = text(row?.["expiration_date"]);
          const type = text(row?.["type"]);
          const strike = num(row?.["strike_price"]);
          if (!symbol || !expiration || (type !== "call" && type !== "put") || strike == null)
            return [];
          if (row?.["tradable"] === false) return [];
          return [{ symbol, expiration, type, strike }];
        });
        const near =
          spot == null
            ? contracts
            : contracts.filter((contract) => Math.abs(contract.strike - spot) / spot <= 0.08);
        near.sort((a, b) => a.expiration.localeCompare(b.expiration) || a.strike - b.strike);
        return { contracts: near.slice(0, 80), error: null };
      } catch {
        return { contracts: [], error: "Option contract request failed." };
      }
    },
  );

export const placeOrder = createServerFn({ method: "POST" })
  .inputValidator((input: { passcode: string; draft: OrderDraft }) => {
    if (typeof input.passcode !== "string") throw new Error("A trading passcode is required");
    return input;
  })
  .handler(
    async ({
      data,
    }): Promise<{ ok: boolean; error: string | null; order: TradingOrder | null }> => {
      const viewer = await signedInTrader();
      if (!viewer.ok) return { ok: false, error: viewer.error, order: null };
      const denied = authorize(data.passcode, viewer.sub);
      if (denied) return { ok: false, error: denied, order: null };
      const auth = credentials();
      if (!auth)
        return { ok: false, error: "Alpaca keys are not configured on the server.", order: null };
      const built = buildOrderPayload(data.draft);
      if (!built.ok) return { ok: false, error: built.error, order: null };
      try {
        const response = await alpacaRequest({
          fetchImpl: fetch,
          ...auth,
          path: "/v2/orders",
          method: "POST",
          body: built.body,
        });
        if (!response.ok) {
          const message =
            text(asRecord(response.json)?.["message"]) ?? "Alpaca rejected the order.";
          return { ok: false, error: message, order: null };
        }
        return { ok: true, error: null, order: readOrder(response.json) };
      } catch {
        return { ok: false, error: "Order request failed.", order: null };
      }
    },
  );

export const cancelOrder = createServerFn({ method: "POST" })
  .inputValidator((input: { passcode: string; orderId: string }) => {
    if (typeof input.passcode !== "string") throw new Error("A trading passcode is required");
    if (!/^[A-Za-z0-9-]+$/.test(input.orderId)) throw new Error("Invalid order id");
    return input;
  })
  .handler(async ({ data }): Promise<{ ok: boolean; error: string | null }> => {
    const viewer = await signedInTrader();
    if (!viewer.ok) return { ok: false, error: viewer.error };
    const denied = authorize(data.passcode, viewer.sub);
    if (denied) return { ok: false, error: denied };
    const auth = credentials();
    if (!auth) return { ok: false, error: "Alpaca keys are not configured on the server." };
    try {
      const response = await alpacaRequest({
        fetchImpl: fetch,
        ...auth,
        path: `/v2/orders/${data.orderId}`,
        method: "DELETE",
      });
      return response.ok || response.status === 204
        ? { ok: true, error: null }
        : {
            ok: false,
            error: text(asRecord(response.json)?.["message"]) ?? "Alpaca did not cancel the order.",
          };
    } catch {
      return { ok: false, error: "Cancel request failed." };
    }
  });
