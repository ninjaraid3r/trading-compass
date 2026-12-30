import assert from "node:assert/strict";
import { test } from "node:test";
import {
  alpacaRequest,
  buildOrderPayload,
  clearPasscodeFailures,
  passcodeAttemptAllowed,
  passcodesMatch,
  recordPasscodeFailure,
  resolveTradingMode,
  tradingOrderUrl,
} from "./alpaca-trading";
import { interpolateGammaFlips, selectVolumeWalls } from "./options-chain";

test("trading stays on the paper endpoint unless the mode is live", () => {
  assert.deepEqual(resolveTradingMode(undefined), {
    mode: "paper",
    baseUrl: "https://paper-api.alpaca.markets",
  });
  assert.deepEqual(resolveTradingMode("paper"), {
    mode: "paper",
    baseUrl: "https://paper-api.alpaca.markets",
  });
  assert.equal(resolveTradingMode("live").mode, "live");
  assert.equal(resolveTradingMode(" LIVE ").baseUrl, "https://api.alpaca.markets");
  assert.equal(
    tradingOrderUrl(resolveTradingMode("paper").baseUrl),
    "https://paper-api.alpaca.markets/v2/orders",
  );
});

test("stock and option payloads omit the limit on market orders and reject index options", () => {
  const stock = buildOrderPayload({
    asset: "stock",
    symbol: "spy",
    side: "buy",
    type: "limit",
    qty: 2,
    timeInForce: "gtc",
    limitPrice: 650.5,
  });
  assert.equal(stock.ok, true);
  if (stock.ok) {
    assert.deepEqual(stock.body, {
      symbol: "SPY",
      qty: "2",
      side: "buy",
      type: "limit",
      time_in_force: "gtc",
      limit_price: "650.5",
    });
  }
  const option = buildOrderPayload({
    asset: "option",
    symbol: "QQQ261204C00650000",
    side: "sell",
    type: "market",
    qty: 1,
    timeInForce: "day",
  });
  assert.equal(option.ok, true);
  if (option.ok) assert.equal(option.body.limit_price, undefined);
  assert.equal(
    buildOrderPayload({
      asset: "option",
      symbol: "SPXW261204C07300000",
      side: "buy",
      type: "market",
      qty: 1,
      timeInForce: "day",
    }).ok,
    false,
  );
  assert.equal(
    buildOrderPayload({
      asset: "option",
      symbol: "QQQ261204C00650000",
      side: "buy",
      type: "limit",
      qty: 1,
      timeInForce: "gtc",
      limitPrice: 1.2,
    }).ok,
    false,
  );
});

test("the trading passcode must match and a missing server passcode never authorizes", () => {
  assert.equal(passcodesMatch("desk-1", "desk-1"), true);
  assert.equal(passcodesMatch("desk-2", "desk-1"), false);
  assert.equal(passcodesMatch("desk-1", undefined), false);
  assert.equal(passcodesMatch("desk-1", "no"), false);
});

test("five missed passcodes lock that viewer until the window ends", () => {
  const viewer = "user:lock-test";
  clearPasscodeFailures(viewer);
  const start = 1_000_000;
  for (let i = 0; i < 5; i++) {
    assert.equal(passcodeAttemptAllowed(viewer, start), true);
    recordPasscodeFailure(viewer, start);
  }
  assert.equal(passcodeAttemptAllowed(viewer, start), false);
  assert.equal(passcodeAttemptAllowed(viewer, start + 15 * 60_000), true);
  clearPasscodeFailures(viewer);
});

test("order requests use the selected base URL and do not put secrets in the body", async () => {
  const seen = { url: "", body: "", key: "" };
  const fetchImpl: typeof fetch = async (input, init) => {
    seen.url = String(input);
    seen.body = String(init?.body ?? "");
    seen.key = new Headers(init?.headers).get("APCA-API-KEY-ID") ?? "";
    return new Response(JSON.stringify({ id: "order-1" }), { status: 200 });
  };
  const mode = resolveTradingMode(undefined);
  const built = buildOrderPayload({
    asset: "stock",
    symbol: "QQQ",
    side: "buy",
    type: "market",
    qty: 1,
    timeInForce: "day",
  });
  assert.equal(built.ok, true);
  if (!built.ok) return;
  const result = await alpacaRequest({
    fetchImpl,
    baseUrl: mode.baseUrl,
    key: "key-id",
    secret: "key-secret",
    path: "/v2/orders",
    method: "POST",
    body: built.body,
  });
  assert.equal(result.ok, true);
  assert.equal(seen.url, "https://paper-api.alpaca.markets/v2/orders");
  assert.equal(seen.body.includes("key-secret"), false);
  assert.equal(JSON.parse(seen.body).symbol, "QQQ");
  assert.equal(seen.key, "key-id");
});

test("gamma flip interpolation finds every zero crossing between strikes", () => {
  const flips = interpolateGammaFlips([
    { strike: 100, netGex: -5 },
    { strike: 110, netGex: 15 },
    { strike: 120, netGex: -30 },
  ]);
  assert.equal(flips.length, 2);
  assert.ok(Math.abs(flips[0]!.strike - (100 + 10 / 3)) < 1e-9);
  assert.equal(flips[0]!.below, "negative");
  assert.equal(flips[0]!.above, "positive");
  assert.ok(Math.abs(flips[1]!.strike - (110 + 10 / 3)) < 1e-9);
  assert.equal(flips[1]!.below, "positive");
  assert.equal(flips[1]!.above, "negative");
  assert.deepEqual(
    interpolateGammaFlips([
      { strike: 100, netGex: 5 },
      { strike: 110, netGex: 5 },
    ]),
    [],
  );
});

test("volume walls are the highest-volume strikes and the top three are ordered", () => {
  const walls = selectVolumeWalls([
    { strike: 100, callVolume: 5, putVolume: 1 },
    { strike: 105, callVolume: 50, putVolume: 0 },
    { strike: 110, callVolume: 20, putVolume: 4 },
    { strike: 102, callVolume: 0, putVolume: 9 },
    { strike: 108, callVolume: 1, putVolume: 4 },
  ]);
  assert.equal(walls.callWall, 105);
  assert.equal(walls.putWall, 102);
  assert.deepEqual(
    walls.topCalls.map((row) => row.strike),
    [105, 110, 100],
  );
  assert.deepEqual(
    walls.topPuts.map((row) => row.strike),
    [102, 108, 110],
  );
});
