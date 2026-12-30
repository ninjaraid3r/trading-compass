import assert from "node:assert/strict";
import { test } from "node:test";
import { easternInstant } from "./eastern-time";
import {
  eventsFromFinnhub,
  eventsFromForexFactory,
  eventsOnEasternDay,
  forexFactoryCoverage,
  isEightThirty,
} from "./economic-calendar";

test("ForexFactory keeps USD impact tags and converts the stamp to an instant", () => {
  const events = eventsFromForexFactory([
    {
      title: "CPI m/m",
      country: "USD",
      date: "2026-11-30T08:30:00-05:00",
      impact: "High",
      forecast: "0.3%",
      previous: "0.2%",
    },
    {
      title: "ECB Speech",
      country: "EUR",
      date: "2026-11-30T08:30:00-05:00",
      impact: "High",
      forecast: "",
      previous: "",
    },
    {
      title: "Bill Auction",
      country: "USD",
      date: "2026-11-30T11:30:00-05:00",
      impact: "Low",
      forecast: "",
      previous: "2.1%",
    },
    {
      title: "Holiday",
      country: "USD",
      date: "2026-12-25T00:00:00-05:00",
      impact: "Holiday",
      forecast: "",
      previous: "",
    },
  ]);
  assert.equal(events.length, 3);
  assert.equal(events[0]?.title, "CPI m/m");
  assert.equal(events[0]?.impact, "High");
  assert.equal(events[0]?.forecast, "0.3%");
  assert.equal(events[0]?.actual, null);
  assert.equal(isEightThirty(events[0]!.at), true);
  assert.equal(isEightThirty(events[1]!.at), false);
  assert.deepEqual(
    eventsOnEasternDay(events, easternInstant(2026, 11, 30, 9, 0)).map((event) => event.title),
    ["CPI m/m", "Bill Auction"],
  );
});

test("Finnhub US rows with impact become the same event shape", () => {
  const events = eventsFromFinnhub({
    economicCalendar: [
      {
        event: "Non-Farm Payrolls",
        country: "US",
        time: "2026-12-04 13:30:00",
        impact: "high",
        estimate: 180,
        prev: 12,
        actual: 200,
      },
      { event: "No impact", country: "US", time: "2026-12-04 15:00:00", estimate: 1 },
    ],
  });
  assert.equal(events.length, 1);
  assert.equal(events[0]?.forecast, "180");
  assert.equal(events[0]?.previous, "12");
  assert.equal(events[0]?.actual, "200");
  assert.equal(isEightThirty(events[0]!.at), true);
});

test("the weekly file covers Sunday through Saturday, including quiet edge days", () => {
  const coverage = forexFactoryCoverage([
    { title: "CPI", country: "USD", date: "2026-12-30T08:30:00-05:00", impact: "High" },
    { title: "ECB", country: "EUR", date: "2026-12-28T04:00:00-05:00", impact: "High" },
  ]);
  assert.equal(coverage.coveredFrom, "2026-12-27");
  assert.equal(coverage.coveredTo, "2027-01-02");
});
