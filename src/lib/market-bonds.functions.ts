import { createServerFn } from "@tanstack/react-start";
import { TREASURY_CACHE_MS } from "./feed-policy";
import {
  assembleBondBoard,
  parseTreasuryCsv,
  snapshotFromRows,
  treasuryCsvUrl,
  TREASURY_FUTURES,
  type BondBoardResult,
} from "./treasury-curve";
import { cachedText, getSparkPrints } from "./yahoo-market.server";

async function loadTreasurySnapshot() {
  const year = new Date().getUTCFullYear();
  const current = parseTreasuryCsv(await cachedText(treasuryCsvUrl(year), TREASURY_CACHE_MS));
  const snapshot = snapshotFromRows(current);
  if (snapshot) return snapshot;
  const previous = parseTreasuryCsv(await cachedText(treasuryCsvUrl(year - 1), TREASURY_CACHE_MS));
  return snapshotFromRows([...current, ...previous]);
}

/** Treasury par yields plus delayed CME futures prices. Yields missing means the board is unavailable, not estimated. */
export const getLiveBondBoard = createServerFn({ method: "GET" }).handler(
  async (): Promise<BondBoardResult> => {
    try {
      const [snapshot, prints] = await Promise.all([
        loadTreasurySnapshot(),
        getSparkPrints(TREASURY_FUTURES.map((future) => future.symbol)),
      ]);
      return assembleBondBoard(snapshot, prints);
    } catch {
      return assembleBondBoard(null, new Map());
    }
  },
);
