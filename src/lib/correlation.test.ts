import assert from "node:assert/strict";
import { test } from "node:test";
import { dailyReturns, pearson } from "./correlation";

test("matching daily returns correlate near 1 and opposite returns near -1", () => {
  const up = dailyReturns([100, 110, 121, 133.1]);
  const same = dailyReturns([50, 55, 60.5, 66.55]);
  const opposite = up.map((value) => -value);
  assert.ok((pearson(up, same) ?? 0) > 0.99);
  assert.ok((pearson(up, opposite) ?? 0) < -0.99);
});
