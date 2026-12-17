import assert from "node:assert/strict";
import { test } from "node:test";
import { easternInstant } from "./eastern-time";
import { overlapLabels, referenceWindow, sessionBoard, sessionFlags, sessionWindow } from "./intraday-sessions";

test("NY AM follows daylight saving on both sides of the year", () => {
  const summer = sessionWindow("NYAM", easternInstant(2026, 7, 15, 10, 0));
  const winter = sessionWindow("NYAM", easternInstant(2026, 1, 15, 10, 0));
  assert.equal(summer.start.toISOString(), "2026-07-15T13:30:00.000Z");
  assert.equal(summer.end.toISOString(), "2026-07-15T15:30:00.000Z");
  assert.equal(winter.start.toISOString(), "2026-01-15T14:30:00.000Z");
  assert.equal(winter.end.toISOString(), "2026-01-15T16:30:00.000Z");
});

test("power hour references NY PM only up to 15:00", () => {
  const now = easternInstant(2026, 7, 15, 15, 30);
  const reference = referenceWindow("POWERHOUR", now);
  assert.equal(reference?.start.toISOString(), "2026-07-15T17:30:00.000Z");
  assert.equal(reference?.end.toISOString(), "2026-07-15T19:00:00.000Z");
});

test("London overlaps pre-market and NY AM, and power hour overlaps NY PM", () => {
  assert.deepEqual(overlapLabels("LONDON"), ["Pre-Market", "NY AM"]);
  assert.deepEqual(overlapLabels("POWERHOUR"), ["NY PM"]);
  assert.deepEqual(overlapLabels("PREMARKET"), ["London"]);
});

test("a push through the prior high that comes back is a sweep, and a close beyond it is a break and hold", () => {
  assert.deepEqual(sessionFlags([{ time: 1, high: 101, low: 98, close: 99 }], 100, 90), ["sweep-high"]);
  assert.deepEqual(sessionFlags([{ time: 1, high: 105, low: 99, close: 104 }], 100, 90), ["break-hold-high"]);
  assert.deepEqual(sessionFlags([{ time: 1, high: 95, low: 88, close: 89 }], 100, 90), ["break-hold-low"]);
});

test("NY AM high is measured only after 9:30 and is compared with the pre-market range", () => {
  const now = easternInstant(2026, 7, 15, 10, 15);
  const pre = easternInstant(2026, 7, 15, 8, 0);
  const open = easternInstant(2026, 7, 15, 9, 45);
  const board = sessionBoard([
    { time: Math.floor(pre.getTime() / 1000), high: 100, low: 90, close: 96 },
    { time: Math.floor(open.getTime() / 1000), high: 103, low: 95, close: 99 },
  ], now);
  const nyam = board.find((session) => session.id === "NYAM");
  assert.equal(nyam?.status, "live");
  assert.equal(nyam?.high, 103);
  assert.equal(nyam?.priorLabel, "Pre-Market");
  assert.equal(nyam?.priorHigh, 100);
  assert.deepEqual(nyam?.flags, ["sweep-high"]);
  assert.equal(board.find((session) => session.id === "NYLUNCH")?.status, "upcoming");
});
