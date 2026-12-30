import assert from "node:assert/strict";
import { test } from "node:test";
import { billboardSession } from "./desk-billboard";
import { easternInstant } from "./eastern-time";
import { sessionLevels, type LevelBar } from "./session-levels";

function bar(at: Date, high: number, low: number): LevelBar {
  return { time: Math.floor(at.getTime() / 1000), open: low, high, low, close: high };
}

test("the billboard uses the requested session colors and windows", () => {
  assert.equal(billboardSession(easternInstant(2026, 12, 30, 20, 0)).label, "ASIA");
  assert.equal(billboardSession(easternInstant(2026, 12, 30, 20, 0)).color, "#c1121f");
  assert.equal(billboardSession(easternInstant(2026, 12, 30, 3, 0)).label, "LONDON");
  assert.equal(billboardSession(easternInstant(2026, 12, 30, 7, 0)).label, "PRE-MARKET");
  assert.equal(billboardSession(easternInstant(2026, 12, 30, 7, 0)).color, "#3f9d2f");
  assert.equal(billboardSession(easternInstant(2026, 12, 30, 15, 20)).window, "3:00–3:50 PM ET");
  assert.equal(billboardSession(easternInstant(2026, 12, 30, 15, 55)).label, "MOC");
});

test("opening range points and a London takeout of the Asia high are measured from the bars", () => {
  const now = easternInstant(2026, 12, 30, 10, 15);
  const levels = sessionLevels(
    [
      bar(easternInstant(2026, 12, 29, 15, 30), 96, 91),
      bar(easternInstant(2026, 12, 29, 19, 0), 100, 90),
      bar(easternInstant(2026, 12, 30, 2, 0), 104, 92),
      bar(easternInstant(2026, 12, 30, 9, 45), 108, 101),
    ],
    now,
  );
  const asia = levels.find((level) => level.id === "asia");
  const london = levels.find((level) => level.id === "london");
  const opening = levels.find((level) => level.id === "opening");
  assert.equal(asia?.high, 100);
  assert.equal(asia?.tookHigh, true);
  assert.equal(london?.tookHigh, true);
  assert.equal(opening?.points, 7);
  assert.equal(opening?.tookHigh, true);
});

test("a weekday with no cash-session prints is skipped when the bars cover that day", () => {
  const now = easternInstant(2026, 12, 29, 10, 15);
  const levels = sessionLevels(
    [
      bar(easternInstant(2026, 12, 24, 10, 0), 80, 70),
      bar(easternInstant(2026, 12, 24, 15, 30), 82, 74),
      bar(easternInstant(2026, 12, 28, 19, 0), 90, 84),
      bar(easternInstant(2026, 12, 29, 9, 45), 93, 88),
    ],
    now,
  );
  const overnight = levels.find((level) => level.id === "overnight");
  const asia = levels.find((level) => level.id === "asia");
  assert.equal(overnight?.high, 90);
  assert.equal(asia?.tookHigh, true);
});
