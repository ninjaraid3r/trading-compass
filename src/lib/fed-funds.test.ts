import assert from "node:assert/strict";
import { test } from "node:test";
import {
  contractFromYahooChart,
  fedFundsSymbol,
  impliedFundsRate,
  readingFromContracts,
  solveMeetingMove,
  type FundsContract,
} from "./fed-funds";

const contract = (year: number, month: number, rate: number): FundsContract => ({
  symbol: fedFundsSymbol(year, month),
  year,
  month,
  price: 100 - rate,
  impliedRate: rate,
  quotedAt: "2026-12-10T21:00:00.000Z",
});

test("the futures price is 100 minus the implied funds rate", () => {
  assert.equal(impliedFundsRate(95.835), 4.165);
  assert.equal(impliedFundsRate(40), null);
  assert.equal(fedFundsSymbol(2026, 12), "ZQZ26.CBT");
  assert.equal(fedFundsSymbol(2027, 1), "ZQF27.CBT");
});

test("a mid-month meeting is the blend of the old rate and the next clean month", () => {
  const solved = solveMeetingMove({
    year: 2027,
    month: 1,
    announcementDay: 27,
    meetingMonthRate: 4.165,
    postMeetingRate: 4.325,
  });
  assert.ok(solved);
  assert.ok(Math.abs(solved.beforeRate - 4.141296) < 0.0001);
  assert.ok(Math.abs(solved.moveBps - 18.37037) < 0.001);
});

test("a 5 bp drift is a hold and a 25 bp drop is one cut step", () => {
  const hold = solveMeetingMove({ year: 2027, month: 4, announcementDay: 15, meetingMonthRate: 3.975, postMeetingRate: 4 });
  assert.equal(hold && Math.round(hold.moveBps), 5);
  const cut = solveMeetingMove({ year: 2027, month: 4, announcementDay: 15, meetingMonthRate: 3.875, postMeetingRate: 3.75 });
  assert.equal(cut && Math.round(cut.moveBps), -25);
});

test("the December 10 2026 strip points at the January meeting and a hike lean", () => {
  const reading = readingFromContracts([
    contract(2026, 12, 4.065),
    contract(2027, 1, 4.165),
    contract(2027, 2, 4.325),
  ], new Date("2026-12-10T21:00:00Z"));
  assert.equal(reading.meeting?.day, 27);
  assert.equal(reading.meeting?.month, 1);
  assert.equal(reading.lean?.lean, "hike");
  assert.equal(reading.lean?.postSymbol, "ZQG27.CBT");
  assert.ok(reading.lean && reading.lean.stepShare != null && reading.lean.stepShare > 0);
});

test("a move larger than one step stays a lean without a single-step share", () => {
  const reading = readingFromContracts([
    contract(2027, 1, 4.5),
    contract(2027, 2, 3.5),
  ], new Date("2026-12-10T21:00:00Z"));
  assert.equal(reading.lean?.lean, "cut");
  assert.equal(reading.lean?.stepShare, null);
  assert.equal(reading.lean?.score, -100);
});

test("a Yahoo chart payload becomes one contract and a broken payload does not", () => {
  const parsed = contractFromYahooChart("ZQF27.CBT", {
    chart: { result: [{ meta: { regularMarketPrice: 95.835, regularMarketTime: 1796888779 } }] },
  });
  assert.equal(parsed?.impliedRate, 4.165);
  assert.equal(parsed?.month, 1);
  assert.equal(contractFromYahooChart("ZQ=F", { chart: { result: [{ meta: { regularMarketPrice: 95.8 } }] } }), null);
});
