import assert from "node:assert/strict";
import { test } from "node:test";
import { journalToCsv, markedPnl, parseJournalCsv, parseJournalJson, pnlPercent, rMultiple, tradeMonthKey, type JournalTrade } from "./journal";

const sample: JournalTrade = {
  id: "1",
  date: "2026-12-03",
  agent: "Dee",
  symbol: "SPY",
  structure: "long call",
  legs: "650C",
  expiry: "2026-12-04",
  entryTime: "10:00",
  entryPrice: 2,
  exitTime: "",
  exitPrice: null,
  qty: 2,
  side: "long",
  multiplier: 100,
  creditDebit: -400,
  maxRisk: 400,
  pnl: null,
  status: "open",
  trigger: "held the open",
  notes: "",
};

test("an open option uses the live mark and reports R and percent of risk", () => {
  const pnl = markedPnl(sample, 3);
  assert.equal(pnl, 200);
  assert.equal(rMultiple(pnl, sample.maxRisk), 0.5);
  assert.equal(pnlPercent(pnl, sample.maxRisk), 50);
  assert.equal(markedPnl({ ...sample, side: "short", status: "closed", exitPrice: 1 }, null), 200);
});

test("CSV and JSON imports keep the trade columns", () => {
  const csv = parseJournalCsv("symbol,structure,qty,entryPrice,side,status\nQQQ,put spread,1,1.5,short,closed\n");
  assert.equal(csv.trades[0]?.symbol, "QQQ");
  assert.equal(csv.trades[0]?.side, "short");
  const json = parseJournalJson(JSON.stringify([{ symbol: "SPX", structure: "iron condor", qty: 1 }]));
  assert.equal(json.trades[0]?.structure, "iron condor");
  assert.match(journalToCsv(json.trades), /SPX/);
});

test("journal month keys accept ISO and US dates", () => {
  assert.equal(tradeMonthKey("2026-12-03"), "2026-12");
  assert.equal(tradeMonthKey("2026-3-09"), "2026-03");
  assert.equal(tradeMonthKey("12/03/2026"), "2026-12");
  assert.equal(tradeMonthKey("2026/11/30"), "2026-11");
  assert.equal(tradeMonthKey("Dec 3, 2026"), "2026-12");
  assert.equal(tradeMonthKey(""), null);
});
