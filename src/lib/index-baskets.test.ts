import assert from "node:assert/strict";
import { test } from "node:test";
import { basketSplit, INDEX_BASKETS, toneOf } from "./index-baskets";

test("the saved baskets keep the largest weights first and split shared names", () => {
  assert.equal(INDEX_BASKETS.es[0]?.symbol, "AAPL");
  assert.ok(INDEX_BASKETS.es.length > 400);
  assert.ok(INDEX_BASKETS.nq.length > 90);
  assert.equal(INDEX_BASKETS.es.some((row) => row.symbol === "2602335D"), false);
  assert.equal(INDEX_BASKETS.nq.some((row) => row.symbol === "HWBH7"), false);
  const split = basketSplit(INDEX_BASKETS.es, INDEX_BASKETS.nq);
  assert.ok(split.shared.includes("AAPL"));
  assert.ok(split.esOnly.length > 0);
  assert.ok(split.nqOnly.length > 0);
  assert.equal(toneOf(0.4), "up");
  assert.equal(toneOf(-0.4), "down");
  assert.equal(toneOf(0.01), "flat");
});
