import { createServerFn } from "@tanstack/react-start";
import {
  buildQuoteGroups,
  latestPrintIso,
  quoteBoardHasPrices,
  quoteYahooSymbols,
  QUOTE_SOURCE_NOTE,
  type QuoteGroup,
} from "./quote-board";
import { getSparkPrints } from "./yahoo-market.server";

export type QuoteBoardResult = {
  status: "ok" | "unavailable";
  asOf: string | null;
  groups: QuoteGroup[];
  note: string;
};

const emptyBoard = (): QuoteBoardResult => ({
  status: "unavailable",
  asOf: null,
  groups: buildQuoteGroups(new Map()),
  note: QUOTE_SOURCE_NOTE,
});

/** Delayed Yahoo quotes for the desk's twenty symbols, one batched spark request, cached about 20 seconds. */
export const getQuoteBoard = createServerFn({ method: "GET" }).handler(
  async (): Promise<QuoteBoardResult> => {
    try {
      const prints = await getSparkPrints(quoteYahooSymbols());
      const groups = buildQuoteGroups(prints);
      return {
        status: quoteBoardHasPrices(groups) ? "ok" : "unavailable",
        asOf: latestPrintIso(prints.values()),
        groups,
        note: QUOTE_SOURCE_NOTE,
      };
    } catch {
      return emptyBoard();
    }
  },
);
