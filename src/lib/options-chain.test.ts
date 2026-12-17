import assert from "node:assert/strict";
import { test } from "node:test";
import { easternInstant } from "./eastern-time";
import {
  analyzeChain,
  cboeTimestampIso,
  contractsFromAlpaca,
  contractsFromCboe,
  parseOcc,
  type ChainContract,
} from "./options-chain";

const now = easternInstant(2026, 11, 30, 10, 0);

function contract(
  partial: Partial<ChainContract> & Pick<ChainContract, "right" | "strike">,
): ChainContract {
  return {
    expiration: "2026-11-30",
    bid: 0,
    ask: 0,
    theo: null,
    iv: 0.16,
    gamma: 0.002,
    openInterest: 100,
    volume: 0,
    ...partial,
  };
}

test("OCC symbols keep the requested strike when the root has a prefix", () => {
  assert.deepEqual(parseOcc("SPXW261130C07300000"), {
    expiration: "2026-11-30",
    right: "C",
    strike: 7300,
  });
  assert.deepEqual(parseOcc("B1SPY261127C00695000"), {
    expiration: "2026-11-27",
    right: "C",
    strike: 695,
  });
  assert.equal(parseOcc("not-an-option"), null);
});

test("Cboe timestamps are Central and contracts ignore a broken IV", () => {
  assert.equal(cboeTimestampIso("2026-11-28 01:04:47"), "2026-11-28T07:04:47.000Z");
  const parsed = contractsFromCboe({
    timestamp: "2026-11-28 01:04:47",
    data: {
      current_price: 7300,
      iv30: 19.2,
      options: [
        {
          option: "SPXW261130C07300000",
          bid: 10,
          ask: 12,
          iv: 0.2,
          gamma: 0.01,
          open_interest: 50,
          volume: 4,
          theo: 11,
        },
        {
          option: "SPXW261130P07300000",
          bid: 0,
          ask: 0,
          iv: 8.5,
          gamma: 0.01,
          open_interest: 40,
          volume: 2,
          theo: 9,
        },
      ],
    },
  });
  assert.equal(parsed.spot, 7300);
  assert.equal(parsed.contracts[1]?.iv, null);
  assert.equal(parsed.contracts.length, 2);
});

test("walls, flip, ratios, and the ATM straddle come from the chain", () => {
  const board = analyzeChain({
    symbol: "SPX",
    spot: 100,
    asOf: now.toISOString(),
    source: "cboe-delayed",
    now,
    contracts: [
      contract({ strike: 95, right: "C", openInterest: 10, gamma: 0.001, bid: 6, ask: 8, iv: 0.2 }),
      contract({
        strike: 95,
        right: "P",
        openInterest: 400,
        gamma: 0.01,
        bid: 1,
        ask: 2,
        iv: 0.22,
      }),
      contract({
        strike: 100,
        right: "C",
        openInterest: 2000,
        gamma: 0.02,
        bid: 2,
        ask: 4,
        iv: 0.18,
        volume: 30,
      }),
      contract({
        strike: 100,
        right: "P",
        openInterest: 50,
        gamma: 0.02,
        bid: 2,
        ask: 4,
        iv: 0.19,
        volume: 10,
      }),
      contract({ strike: 105, right: "C", openInterest: 500, gamma: 0.01, theo: 1.5, iv: 0.17 }),
      contract({ strike: 105, right: "P", openInterest: 20, gamma: 0.001, theo: 6 }),
      contract({
        expiration: "2026-12-04",
        strike: 100,
        right: "C",
        openInterest: 0,
        bid: 5,
        ask: 7,
        iv: 0.2,
      }),
      contract({
        expiration: "2026-12-04",
        strike: 100,
        right: "P",
        openInterest: 0,
        bid: 5,
        ask: 7,
        iv: 0.2,
      }),
    ],
  });
  assert.equal(board.status, "ok");
  assert.equal(board.callWall, 100);
  assert.equal(board.putWall, 95);
  assert.ok(board.gammaFlip != null && Math.abs(board.gammaFlip - 95.51153846153846) < 1e-9);
  assert.equal(board.flips.length, 1);
  assert.equal(board.regime, "Positive gamma");
  assert.ok(board.putCallOi != null && board.putCallOi < 1);
  assert.equal(board.nearest?.label, "0DTE");
  assert.equal(board.nearest?.method, "straddle");
  assert.equal(board.nearest?.points, 6);
  assert.equal(board.weekly?.expiration, "2026-12-04");
  assert.equal(board.weekly?.method, "straddle");
  assert.ok(Math.abs((board.atmIv ?? 0) - 0.185) < 0.001);
  assert.equal(board.putCallVolume, 10 / 30);
});

test("an Alpaca snapshot without open interest does not invent a wall", () => {
  const contracts = contractsFromAlpaca({
    snapshots: {
      SPY261130C00730000: {
        latestQuote: { bp: 1.2, ap: 1.4 },
        impliedVolatility: 0.15,
        greeks: { gamma: 0.03 },
      },
      SPY261130P00730000: {
        latestQuote: { bp: 1.1, ap: 1.3 },
        impliedVolatility: 0.16,
        greeks: { gamma: 0.03 },
      },
    },
  });
  assert.equal(contracts[0]?.openInterest, 0);
  assert.equal(contracts[0]?.bid, 1.2);
  const board = analyzeChain({
    symbol: "SPY",
    spot: 730,
    asOf: null,
    source: "alpaca-indicative",
    now,
    contracts,
  });
  assert.equal(board.callWall, null);
  assert.equal(board.nearest?.method, "straddle");
});
