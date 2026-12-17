import assert from "node:assert/strict";
import { test } from "node:test";
import { easternInstant } from "./eastern-time";
import {
  chooseFuturesFeed,
  futuresDelayLabel,
  resolveFrontContract,
  thirdFriday,
} from "./futures-contracts";

test("third Friday of the contract month is the roll date", () => {
  assert.deepEqual(thirdFriday(2026, 3), { year: 2026, month: 3, day: 20 });
  assert.deepEqual(thirdFriday(2026, 6), { year: 2026, month: 6, day: 19 });
  assert.deepEqual(thirdFriday(2026, 9), { year: 2026, month: 9, day: 18 });
  assert.deepEqual(thirdFriday(2026, 12), { year: 2026, month: 12, day: 18 });
  assert.deepEqual(thirdFriday(2027, 3), { year: 2027, month: 3, day: 19 });
});

test("December 17 2026 is still the December contract, and the day after the third Friday rolls to March", () => {
  const before = resolveFrontContract("ES", { year: 2026, month: 12, day: 17 });
  const onRoll = resolveFrontContract("ES", easternInstant(2026, 12, 18, 23, 0));
  const after = resolveFrontContract("ES", easternInstant(2026, 12, 19, 0, 30));
  assert.equal(before.code, "ESZ26");
  assert.equal(before.monthCode, "Z");
  assert.equal(before.continuousSymbol, "ES=F");
  assert.equal(before.yahooSymbols[0], "ESZ26.CME");
  assert.equal(onRoll.code, "ESZ26");
  assert.equal(after.code, "ESH27");
  assert.equal(after.yahooSymbols[0], "ESH27.CME");
  assert.equal(after.year, 2027);
});

test("each root uses the Yahoo suffix that actually returns that named contract", () => {
  const asOf = { year: 2026, month: 12, day: 17 };
  assert.deepEqual(resolveFrontContract("ES", asOf).yahooSymbols, ["ESZ26.CME", "ESZ26.CBT"]);
  assert.deepEqual(resolveFrontContract("NQ", asOf).yahooSymbols, ["NQZ26.CME", "NQZ26.CBT"]);
  assert.deepEqual(resolveFrontContract("YM", asOf).yahooSymbols, ["YMZ26.CBT", "YMZ26.CME"]);
  assert.deepEqual(resolveFrontContract("RTY", asOf).yahooSymbols, ["RTYZ26.CME", "RTYZ26.CBT"]);
  assert.equal(resolveFrontContract("YM", asOf).continuousSymbol, "YM=F");
  assert.equal(resolveFrontContract("RTY", asOf).continuousSymbol, "RTY=F");
});

test("a quarter rolls only after its own third Friday", () => {
  assert.equal(resolveFrontContract("NQ", { year: 2026, month: 9, day: 18 }).code, "NQU26");
  assert.equal(resolveFrontContract("NQ", { year: 2026, month: 9, day: 19 }).code, "NQZ26");
  assert.equal(resolveFrontContract("YM", { year: 2026, month: 1, day: 5 }).code, "YMH26");
  assert.equal(resolveFrontContract("RTY", { year: 2027, month: 3, day: 19 }).code, "RTYH27");
  assert.equal(resolveFrontContract("RTY", { year: 2027, month: 3, day: 20 }).code, "RTYM27");
});

test("a named contract with bars wins, and the continuous symbol is only a labeled fallback", () => {
  assert.deepEqual(
    chooseFuturesFeed([
      { symbol: "ESZ26.CME", kind: "named", bars: 0 },
      { symbol: "ESZ26.CBT", kind: "named", bars: 40 },
      { symbol: "ES=F", kind: "continuous", bars: 40 },
    ]),
    { symbol: "ESZ26.CBT", fallback: false },
  );
  assert.deepEqual(
    chooseFuturesFeed([
      { symbol: "YMZ26.CBT", kind: "named", bars: 0 },
      { symbol: "YMZ26.CME", kind: "named", bars: 0 },
      { symbol: "YM=F", kind: "continuous", bars: 12 },
    ]),
    { symbol: "YM=F", fallback: true },
  );
  assert.equal(
    chooseFuturesFeed([
      { symbol: "RTYZ26.CME", kind: "named", bars: 0 },
      { symbol: "RTY=F", kind: "continuous", bars: 0 },
    ]),
    null,
  );
});

test("the futures delay label never calls a lagged print live", () => {
  const market = 1_797_520_000;
  const tenMinutesLater = (market + 10 * 60) * 1000;
  assert.equal(futuresDelayLabel(market, tenMinutesLater), "DELAYED · ~10m");
  assert.equal(futuresDelayLabel(null, tenMinutesLater), "DELAYED");
  assert.equal(futuresDelayLabel(market, market * 1000), "DELAYED");
  for (const label of [
    futuresDelayLabel(market, tenMinutesLater),
    futuresDelayLabel(null, tenMinutesLater),
  ]) {
    assert.equal(label.toLowerCase().includes("live"), false);
  }
});
