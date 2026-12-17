import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildQuoteGroups,
  formatQuotePrice,
  formatVolume,
  latestPrintIso,
  printsFromSpark,
  QUOTE_CATALOG,
  quoteBoardHasPrices,
  quoteYahooSymbols,
} from "./quote-board";

const spark = {
  spark: {
    result: [
      {
        symbol: "ES=F",
        response: [
          {
            meta: {
              symbol: "ES=F",
              regularMarketPrice: 7308.25,
              chartPreviousClose: 7195.75,
              fulldayChange: 112.5,
              fulldayChangePercent: 1.563,
              regularMarketVolume: 1165662,
              regularMarketTime: 1_795_803_299,
            },
          },
        ],
      },
      {
        symbol: "USDJPY=X",
        response: [
          {
            meta: {
              symbol: "JPY=X",
              regularMarketPrice: 159.515,
              chartPreviousClose: 159.226,
              fulldayChange: 0.289,
              fulldayChangePercent: 0.1816,
              regularMarketVolume: 0,
            },
          },
        ],
      },
    ],
  },
};

test("the quote catalog stays the desk's twenty symbols and one yahoo batch", () => {
  assert.equal(quoteYahooSymbols().length, 20);
  assert.equal(new Set(quoteYahooSymbols()).size, 20);
  assert.equal(
    QUOTE_CATALOG.reduce((sum, group) => sum + group.quotes.length, 0),
    20,
  );
});

test("spark prints keep the reported day change and drop unreported volume", () => {
  const prints = printsFromSpark(spark);
  const es = prints.get("ES=F");
  assert.equal(es?.price, 7308.25);
  assert.equal(es?.change, 112.5);
  assert.equal(es?.changePct, 1.563);
  assert.equal(es?.volume, 1165662);
  const yen = prints.get("USDJPY=X");
  assert.equal(yen?.price, 159.515);
  assert.equal(yen?.change, 0.289);
  assert.equal(yen?.volume, null);
  const board = buildQuoteGroups(prints);
  assert.equal(
    board
      .find((group) => group.title === "FX & Rates")
      ?.quotes.find((quote) => quote.symbol === "USDJPY")?.last,
    159.515,
  );
  assert.equal(latestPrintIso(prints.values()), new Date(1_795_803_299 * 1000).toISOString());
});

test("a failed payload becomes an empty board instead of invented prices", () => {
  const groups = buildQuoteGroups(printsFromSpark({ spark: { result: null } }));
  assert.equal(quoteBoardHasPrices(groups), false);
  assert.equal(groups[0]?.quotes[0]?.symbol, "NQ");
  assert.equal(groups[0]?.quotes[0]?.last, null);
  assert.equal(formatQuotePrice(7308.25), "7,308.25");
  assert.equal(formatQuotePrice(1.0939), "1.0939");
  assert.equal(formatVolume(null), "—");
  assert.equal(formatVolume(1165662), "1.2M");
});
