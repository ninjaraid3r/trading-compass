import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getLiveSeries, type LiveSeries } from "@/lib/market-live.functions";
import { aggregateFourHourBars, yahooParams } from "@/lib/chart-timeframes";
import { effectiveRefreshMs, MIN_REFRESH_MS } from "@/lib/feed-policy";

/**
 * Real OHLC bars for a Yahoo ticker at the closest supported interval.
 * Polls only while live sync is on, never faster than the feed floor, and pauses while the tab is hidden.
 * Empty candles mean the feed was unreachable so callers can say so or fall back to the labeled mock.
 */
export function useLiveSeries(
  ticker: string | undefined,
  intervalSec: number,
  live: boolean,
  refreshMs: number,
  rangeOverride?: string,
  minRefreshMs = MIN_REFRESH_MS,
) {
  const fetchSeries = useServerFn(getLiveSeries);
  const { interval, range: defaultRange } = yahooParams(intervalSec);
  const range = rangeOverride ?? defaultRange;
  const every = effectiveRefreshMs(refreshMs, minRefreshMs);

  return useQuery<LiveSeries>({
    queryKey: ["live-series", ticker, interval, range],
    enabled: Boolean(ticker),
    queryFn: () => {
      if (!ticker) throw new Error("A ticker is required");
      return fetchSeries({ data: { symbol: ticker, interval, range } });
    },
    refetchInterval: live ? every : false,
    refetchIntervalInBackground: false,
    staleTime: every,
    select: (series) =>
      intervalSec === 14400
        ? { ...series, candles: aggregateFourHourBars(series.candles) }
        : series,
  });
}
