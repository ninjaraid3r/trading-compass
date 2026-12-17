import assert from "node:assert/strict";
import { test } from "node:test";
import { chartSessionRead, sessionBands } from "./chart-sessions";
import { easternInstant } from "./eastern-time";

function bar(at: Date, high: number, low: number, close = (high + low) / 2) {
  return { time: Math.floor(at.getTime() / 1000), high, low, close };
}

test("NY AM is read against the pre-market high and low, and an equal print is not a takeout", () => {
  const now = easternInstant(2026, 12, 17, 10, 15);
  const read = chartSessionRead(
    [
      bar(easternInstant(2026, 12, 17, 8, 0), 100, 90, 96),
      bar(easternInstant(2026, 12, 17, 9, 45), 100, 95, 99),
    ],
    now,
  );
  assert.equal(read.currentId, "NYAM");
  assert.equal(read.priorLabel, "Pre-Market");
  assert.equal(read.priorHigh, 100);
  assert.equal(read.priorLow, 90);
  assert.equal(read.highTaken, false);
  assert.equal(read.lowTaken, false);
});

test("a later NY AM print through the pre-market high is taken out, and the pre-market low can be taken on its own", () => {
  const now = easternInstant(2026, 12, 17, 10, 15);
  const read = chartSessionRead(
    [
      bar(easternInstant(2026, 12, 17, 8, 0), 100, 90, 96),
      bar(easternInstant(2026, 12, 17, 9, 45), 103, 89, 99),
    ],
    now,
  );
  assert.equal(read.highTaken, true);
  assert.equal(read.lowTaken, true);
  assert.equal(read.priorHigh, 100);
  assert.equal(read.priorLow, 90);
});

test("power hour uses NY PM only through 15:00, so the 15:10 print is a takeout rather than part of the prior range", () => {
  const now = easternInstant(2026, 7, 15, 15, 30);
  const read = chartSessionRead(
    [
      bar(easternInstant(2026, 7, 15, 14, 0), 50, 40, 46),
      bar(easternInstant(2026, 7, 15, 15, 10), 55, 48, 54),
    ],
    now,
  );
  assert.equal(read.currentId, "POWERHOUR");
  assert.equal(read.priorLabel, "NY PM");
  assert.equal(read.priorHigh, 50);
  assert.equal(read.priorLow, 40);
  assert.equal(read.highTaken, true);
  assert.equal(read.lowTaken, false);
});

test("Sunday evening Asia looks back to Friday power hour, not a Sunday afternoon that did not trade", () => {
  const now = easternInstant(2026, 12, 13, 19, 0);
  const read = chartSessionRead(
    [
      bar(easternInstant(2026, 12, 11, 15, 10), 80, 70, 76),
      bar(easternInstant(2026, 12, 13, 15, 10), 999, 1, 500),
    ],
    now,
  );
  assert.equal(read.currentId, "ASIA");
  assert.equal(read.priorLabel, "Power Hour");
  assert.equal(read.priorHigh, 80);
  assert.equal(read.priorLow, 70);
  assert.equal(read.highTaken, false);
});

test("Saturday and Friday evening are between sessions and keep Friday power hour", () => {
  const bars = [bar(easternInstant(2026, 12, 11, 15, 20), 80, 70, 74)];
  const saturday = chartSessionRead(bars, easternInstant(2026, 12, 12, 12, 0));
  const fridayNight = chartSessionRead(bars, easternInstant(2026, 12, 11, 19, 0));
  assert.equal(saturday.currentId, "CLOSED");
  assert.equal(saturday.currentLabel, "Between sessions");
  assert.equal(saturday.priorHigh, 80);
  assert.equal(saturday.highTaken, false);
  assert.equal(fridayNight.currentId, "CLOSED");
  assert.equal(fridayNight.priorLabel, "Power Hour");
  assert.equal(fridayNight.priorLow, 70);
});

test("a prior window with no prints leaves the levels empty", () => {
  const read = chartSessionRead([], easternInstant(2026, 12, 17, 10, 0));
  assert.equal(read.currentId, "NYAM");
  assert.equal(read.priorHigh, null);
  assert.equal(read.priorLow, null);
  assert.equal(read.highTaken, false);
  assert.equal(read.lowTaken, false);
});

test("shading follows the priority session, including the overnight Asia band and the Friday close", () => {
  const at = (hour: number, minute: number) =>
    Math.floor(easternInstant(2026, 12, 17, hour, minute).getTime() / 1000);
  const bands = sessionBands(at(0, 0), at(23, 0));
  const cover = (sec: number) => bands.find((band) => sec >= band.start && sec < band.end);
  assert.equal(cover(at(0, 30))?.id, "ASIA");
  assert.equal(cover(at(2, 0))?.id, "LONDON");
  assert.equal(cover(at(7, 0))?.id, "PREMARKET");
  assert.equal(cover(at(10, 0))?.id, "NYAM");
  assert.equal(cover(at(12, 0))?.id, "NYLUNCH");
  assert.equal(cover(at(14, 0))?.id, "NYPM");
  assert.equal(cover(at(15, 30))?.id, "POWERHOUR");
  assert.equal(cover(at(19, 0))?.id, "ASIA");

  const fridayEvening = Math.floor(easternInstant(2026, 12, 18, 19, 0).getTime() / 1000);
  const friday = sessionBands(fridayEvening - 3600, fridayEvening + 3600);
  assert.equal(
    friday.some((band) => fridayEvening >= band.start && fridayEvening < band.end),
    false,
  );

  const sundayEvening = Math.floor(easternInstant(2026, 12, 13, 19, 0).getTime() / 1000);
  const sunday = sessionBands(sundayEvening - 60, sundayEvening + 60);
  assert.equal(
    sunday.find((band) => sundayEvening >= band.start && sundayEvening < band.end)?.id,
    "ASIA",
  );
});
