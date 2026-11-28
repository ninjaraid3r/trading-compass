import assert from "node:assert/strict";
import { test } from "node:test";
import { assembleBondBoard, curveRead, parseTreasuryCsv, snapshotFromRows } from "./treasury-curve";
import type { SparkPrint } from "./quote-board";

const csv = `Date,"1 Mo","2 Yr","5 Yr","10 Yr","30 Yr"
11/27/2026,4.27,4.69,4.74,4.94,5.33
11/25/2026,4.27,4.61,4.65,4.85,5.24
01/02/2026,3.72,3.47,3.74,4.19,4.86
`;

test("par yields use the two latest complete Treasury closes", () => {
  const snapshot = snapshotFromRows(parseTreasuryCsv(csv));
  assert.equal(snapshot?.latestDate, "2026-11-27");
  assert.equal(snapshot?.previousDate, "2026-11-25");
  assert.deepEqual(
    snapshot?.points.map((point) => [point.tenor, point.yieldPct, point.yieldBp]),
    [
      ["2Y", 4.69, 8],
      ["5Y", 4.74, 9],
      ["10Y", 4.94, 9],
      ["30Y", 5.33, 9],
    ],
  );
});

test("2s10s and the risk line are a labeled heuristic on the real curve", () => {
  const snapshot = snapshotFromRows(parseTreasuryCsv(csv));
  assert.ok(snapshot);
  const read = curveRead(snapshot.points);
  assert.equal(read.curve2s10s, 25);
  assert.equal(read.curveState, "Positive");
  assert.equal(read.riskTone, "Risk-off tilt");
  assert.match(read.opinion, /Heuristic, not a forecast/);
  assert.match(read.opinion, /\+35 bp combined/);
});

test("missing yields stay blank and futures prices are attached by tenor", () => {
  const broken = parseTreasuryCsv(`Date,"2 Yr","10 Yr"\n11/27/2026,4.69,4.94\n`);
  assert.equal(snapshotFromRows(broken), null);
  const zn: SparkPrint = {
    symbol: "ZN=F",
    price: 106.53125,
    previousClose: 106.75,
    change: -0.21875,
    changePct: -0.2,
    volume: 100,
    asOf: 1_795_803_299,
  };
  const board = assembleBondBoard(null, new Map([["ZN=F", zn]]));
  assert.equal(board.status, "unavailable");
  assert.equal(board.opinion, null);
  assert.equal(board.rows.find((row) => row.tenor === "10Y")?.price, 106.53125);
  assert.equal(board.rows.find((row) => row.tenor === "10Y")?.yieldPct, null);
});

test("an inverted curve is named from the 2s10s level", () => {
  const read = curveRead([
    { tenor: "2Y", yieldPct: 4.5, yieldBp: -2 },
    { tenor: "5Y", yieldPct: 4.2, yieldBp: -1 },
    { tenor: "10Y", yieldPct: 4.1, yieldBp: -1 },
    { tenor: "30Y", yieldPct: 4.3, yieldBp: -1 },
  ]);
  assert.equal(read.curve2s10s, -40);
  assert.equal(read.curveState, "Inverted");
  assert.equal(read.riskTone, "Risk-on tilt");
});
