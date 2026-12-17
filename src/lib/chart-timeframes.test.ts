import { test } from "node:test";
import assert from "node:assert/strict";
import { TIMEFRAMES, yahooParams, aggregateFourHourBars } from "./chart-timeframes";

test("offers exactly the requested nine chart timeframes", () => {
  assert.deepEqual(TIMEFRAMES.map((frame) => frame.sec), [60, 300, 900, 1800, 3600, 14400, 86400, 604800, 2592000]);
});

test("monthly requests calendar-month bars rather than weekly bars", () => {
  assert.deepEqual(yahooParams(2592000), { interval: "1mo", range: "10y" });
});

test("four-hour candles combine hourly open, extremes and last close", () => {
  const bars = [
    { time: 0, open: 100, high: 110, low: 95, close: 105 },
    { time: 3600, open: 105, high: 120, low: 90, close: 115 },
    { time: 7200, open: 115, high: 118, low: 99, close: 100 },
    { time: 10800, open: 100, high: 108, low: 96, close: 107 },
    { time: 14400, open: 107, high: 112, low: 103, close: 109 },
  ];
  assert.deepEqual(aggregateFourHourBars(bars), [
    { time: 0, open: 100, high: 120, low: 90, close: 107 },
    bars[4],
  ]);
  assert.equal(bars[0]?.high, 110);
});