import assert from "node:assert/strict";
import { test } from "node:test";
import { monthlyExpiryMarks } from "./expiry-days";

test("December 2026 marks VIX expiration and monthly OPEX", () => {
  const marks = monthlyExpiryMarks(2026, 12);
  assert.equal(marks.get("2026-12-16"), "VIX");
  assert.equal(marks.get("2026-12-18"), "OPEX");
});

test("June 2026 OPEX moves to Thursday when the third Friday is Juneteenth", () => {
  const marks = monthlyExpiryMarks(2026, 6);
  assert.equal(marks.get("2026-06-18"), "OPEX");
  assert.equal(marks.has("2026-06-19"), false);
});
