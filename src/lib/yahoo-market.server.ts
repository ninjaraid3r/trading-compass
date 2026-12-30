import { CHART_CACHE_MS, SPARK_CACHE_MS } from "./feed-policy";
import { printsFromSpark, type SparkPrint } from "./quote-board";
import { createTtlCache } from "./ttl-cache";

const HEADERS = { "User-Agent": "Mozilla/5.0", Accept: "application/json,text/csv,text/plain" };

const textCache = createTtlCache();

export function cachedText(url: string, ttlMs = CHART_CACHE_MS): Promise<string> {
  return textCache.get(url, ttlMs, async () => {
    const response = await fetch(url, { headers: HEADERS });
    if (!response.ok) throw new Error(`upstream ${response.status}`);
    return response.text();
  });
}

type CachedPrint = { at: number; value: SparkPrint | null };

const sparkPrints = new Map<string, CachedPrint>();
const sparkQueue = new Set<string>();
let sparkInflight: Promise<void> | null = null;

function sparkFresh(symbol: string, now: number): boolean {
  const hit = sparkPrints.get(symbol);
  return hit != null && now - hit.at < SPARK_CACHE_MS;
}

async function drainSpark(): Promise<void> {
  while (sparkQueue.size > 0) {
    const batch = [...sparkQueue].slice(0, 20);
    for (const symbol of batch) sparkQueue.delete(symbol);
    const url =
      "https://query1.finance.yahoo.com/v7/finance/spark?symbols=" +
      `${batch.map((symbol) => encodeURIComponent(symbol)).join(",")}&range=1d&interval=1d`;
    try {
      const text = await cachedText(url, SPARK_CACHE_MS);
      const parsed = printsFromSpark(JSON.parse(text) as unknown);
      const at = Date.now();
      for (const symbol of batch)
        sparkPrints.set(symbol, { at, value: parsed.get(symbol) ?? null });
    } catch {
      const at = Date.now() - SPARK_CACHE_MS + 5_000;
      for (const symbol of batch) sparkPrints.set(symbol, { at, value: null });
    }
  }
}

/** One Yahoo spark call for every symbol that is missing or older than the cache. Concurrent callers share it. */
export async function getSparkPrints(symbols: string[]): Promise<Map<string, SparkPrint>> {
  const unique = [...new Set(symbols)];
  for (;;) {
    const now = Date.now();
    let missing = false;
    for (const symbol of unique) {
      if (!sparkFresh(symbol, now)) {
        sparkQueue.add(symbol);
        missing = true;
      }
    }
    if (!missing) break;
    const run =
      sparkInflight ??
      (sparkInflight = drainSpark().finally(() => {
        sparkInflight = null;
      }));
    await run;
  }
  const out = new Map<string, SparkPrint>();
  for (const symbol of unique) {
    const value = sparkPrints.get(symbol)?.value;
    if (value) out.set(symbol, value);
  }
  return out;
}
