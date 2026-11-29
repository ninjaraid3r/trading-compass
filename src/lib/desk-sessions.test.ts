import assert from "node:assert/strict";
import { test } from "node:test";
import { easternInstant } from "./eastern-time";
import { deskClock, formatCountdown, symbolSessions, windowBounds } from "./desk-sessions";

test("eastern wall time follows daylight saving", () => {
  const summer = easternInstant(2026, 7, 15, 18, 0);
  const winter = easternInstant(2026, 11, 29, 18, 0);
  assert.equal(summer.toISOString(), "2026-07-15T22:00:00.000Z");
  assert.equal(winter.toISOString(), "2026-11-29T23:00:00.000Z");
});

test("Sunday evening is Asia, with London next", () => {
  const now = easternInstant(2026, 11, 29, 19, 0);
  const clock = deskClock(now);
  assert.equal(clock.currentLabel, "Asia");
  assert.equal(clock.nextLabel, "London");
  assert.equal(clock.secondsToNext, 6.5 * 3600);
  assert.equal(clock.newsPassed, false);
  assert.ok((clock.secondsToNews ?? 0) > 0);
});

test("pre-market counts down to the 8:30 ET news hit, then to the cash open", () => {
  const before = deskClock(easternInstant(2026, 11, 30, 7, 15));
  assert.equal(before.currentLabel, "Pre-market");
  assert.equal(before.nextLabel, "8:30 news");
  assert.equal(before.secondsToNext, 75 * 60);
  const after = deskClock(easternInstant(2026, 11, 30, 8, 45));
  assert.equal(after.currentLabel, "Pre-market");
  assert.equal(after.nextLabel, "Regular hours");
  assert.equal(after.newsPassed, true);
});

test("regular hours count down to the cash close", () => {
  const clock = deskClock(easternInstant(2026, 11, 30, 10, 0));
  assert.equal(clock.currentLabel, "Regular hours");
  assert.equal(clock.nextLabel, "Cash close");
  assert.equal(clock.secondsToNext, 6 * 3600);
  assert.equal(formatCountdown(clock.secondsToNext), "6h 00m");
});

test("the gap after the cash close waits for Asia", () => {
  const clock = deskClock(easternInstant(2026, 11, 28, 17, 0));
  assert.equal(clock.currentLabel, "Between sessions");
  assert.equal(clock.nextLabel, "Asia");
  assert.equal(clock.secondsToNext, 3600);
});

test("a weekend morning keeps the last session that actually traded", () => {
  const friday = easternInstant(2026, 11, 27, 10, 15);
  const now = easternInstant(2026, 11, 29, 7, 40);
  const sessions = symbolSessions(
    "ES=F",
    [{ time: Math.floor(friday.getTime() / 1000), high: 140, low: 130, close: 135 }],
    now,
  );
  const regular = sessions.windows.find((window) => window.id === "regular");
  assert.equal(regular?.high, 140);
  assert.equal(regular?.low, 130);
  assert.equal(regular?.open, false);
  assert.equal(regular?.sessionDate, "2026-11-27");
  assert.equal(sessions.last, 135);
});

test("Asia high includes the previous evening and London is separate", () => {
  const now = easternInstant(2026, 11, 30, 10, 0);
  const asia = windowBounds(now, "asia");
  const london = windowBounds(now, "london");
  const bars = [
    { time: Math.floor(asia.start.getTime() / 1000) + 60, high: 110, low: 100, close: 105 },
    {
      time: Math.floor(easternInstant(2026, 11, 30, 1, 0).getTime() / 1000),
      high: 112,
      low: 101,
      close: 108,
    },
    { time: Math.floor(london.start.getTime() / 1000) + 120, high: 120, low: 109, close: 118 },
    {
      time: Math.floor(easternInstant(2026, 11, 30, 9, 45).getTime() / 1000),
      high: 130,
      low: 125,
      close: 128,
    },
  ];
  const sessions = symbolSessions("ES=F", bars, now);
  const asiaStats = sessions.windows.find((window) => window.id === "asia");
  const londonStats = sessions.windows.find((window) => window.id === "london");
  const regular = sessions.windows.find((window) => window.id === "regular");
  assert.equal(asiaStats?.high, 112);
  assert.equal(asiaStats?.low, 100);
  assert.equal(londonStats?.high, 130);
  assert.equal(londonStats?.low, 109);
  assert.equal(regular?.high, 130);
  assert.equal(sessions.last, 128);
});
