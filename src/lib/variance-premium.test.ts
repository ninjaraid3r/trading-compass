import assert from "node:assert/strict";
import { test } from "node:test";
import { closeToCloseVol, nearTermStress, parkinsonVol, termStructure, variancePremium } from "./variance-premium";
import { expectedMoveBand, expectedMoveVerdict, scoreExpectedMove } from "./expected-move";
import { classifyLevel, parseExternalLevels, relativeStrength } from "./level-reads";

test("close-to-close and Parkinson vols are annualized", () => {
  const closes = [100, 101, 99, 102, 100, 103];
  const vol = closeToCloseVol(closes, 5);
  assert.ok(vol != null && vol > 0 && vol < 2);
  const park = parkinsonVol([
    { high: 102, low: 98 },
    { high: 103, low: 99 },
    { high: 101, low: 97 },
  ], 3);
  assert.ok(park != null && park > 0);
  assert.equal(closeToCloseVol([100, 101], 5), null);
});

test("IV over realized vol uses the configurable rich and cheap bands", () => {
  assert.equal(variancePremium(0.24, 0.16).label, "Rich: premium selling favored");
  assert.equal(variancePremium(0.16, 0.16).label, "Fair");
  assert.equal(variancePremium(0.10, 0.16).label, "Cheap: avoid selling");
  assert.equal(variancePremium(0.2, 0.16, { rich: 1.5, cheap: 0.5 }).label, "Fair");
  assert.ok(Math.abs((variancePremium(0.24, 0.16).ratio ?? 0) - 1.5) < 1e-9);
});

test("term structure and VIX9D stress read the curve direction", () => {
  assert.equal(termStructure(18, 16), "backwardation");
  assert.equal(termStructure(15, 18), "contango");
  assert.equal(nearTermStress(20, 16), "stressed");
  assert.equal(nearTermStress(14, 16), "calm");
});

test("expected move percent is the straddle divided by spot", () => {
  const band = expectedMoveBand(500, 5);
  assert.equal(band?.upPct, 1);
  assert.equal(band?.downPct, 1);
  assert.equal(band?.upper, 505);
  assert.equal(band?.lower, 495);
  assert.equal(expectedMoveVerdict(8, 10), "overpriced");
  assert.equal(expectedMoveVerdict(12, 10), "underpriced");
  assert.equal(scoreExpectedMove("2026-12-03", "SPX", 40, 90, 40)?.verdict, "underpriced");
});

test("a level is untouched, respected, or broken from the day's bars", () => {
  assert.equal(classifyLevel(100, [{ high: 99, low: 95, close: 98 }]), "untouched");
  assert.equal(classifyLevel(100, [{ high: 101, low: 98, close: 99 }]), "respected");
  assert.equal(classifyLevel(100, [{ high: 101, low: 98, close: 99 }, { high: 104, low: 99, close: 103 }]), "broken");
});

test("relative strength names tech leadership from the spread", () => {
  assert.equal(relativeStrength(1.2, 0.4).badge, "tech leading");
  assert.equal(relativeStrength(-0.2, 0.4).badge, "tech lagging");
  assert.equal(relativeStrength(0.2, 0.15).badge, "inline");
});

test("external level JSON keeps only known sources", () => {
  const parsed = parseExternalLevels(JSON.stringify([
    { source: "SpotGamma", symbol: "spx", kind: "call wall", price: 7400 },
    { source: "Other", symbol: "SPX", kind: "flip", price: 1 },
  ]));
  assert.equal(parsed.levels.length, 1);
  assert.equal(parsed.levels[0]?.source, "SpotGamma");
  assert.equal(parsed.levels[0]?.symbol, "SPX");
});
