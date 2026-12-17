import assert from "node:assert/strict";
import { test } from "node:test";
import {
  BOND_MIN_REFRESH_MS,
  effectiveRefreshMs,
  MIN_REFRESH_MS,
  SESSION_RANGE_MIN_REFRESH_MS,
} from "./feed-policy";

test("legacy one-second refresh settings clamp to the 15 second floor", () => {
  for (const legacy of [500, 1000, 3000]) {
    assert.equal(effectiveRefreshMs(legacy), MIN_REFRESH_MS);
  }
  assert.equal(effectiveRefreshMs(60_000), 60_000);
  assert.equal(effectiveRefreshMs(Number.NaN), 30_000);
});

test("session ranges and bonds keep a slower floor than the quote board", () => {
  assert.equal(effectiveRefreshMs(15_000, SESSION_RANGE_MIN_REFRESH_MS), 60_000);
  assert.equal(effectiveRefreshMs(15_000, BOND_MIN_REFRESH_MS), 60_000);
  assert.equal(effectiveRefreshMs(120_000, BOND_MIN_REFRESH_MS), 120_000);
});
