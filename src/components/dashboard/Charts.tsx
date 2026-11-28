import { useEffect, useRef, useState } from "react";
import {
  CandlestickSeries,
  createChart,
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
  type UTCTimestamp,
} from "lightweight-charts";
import {
  getIntradayCandles,
  getOptionsAnalytics,
  getSpxWeek,
  tickCandle,
  type Candle,
} from "@/lib/market-data";
import { effectiveRefreshMs } from "@/lib/feed-policy";
import { useLiveSeries } from "@/lib/use-live-series";
import { useSettings } from "@/lib/settings";
import { SessionRangeChart } from "./SessionRangeChart";
import { SourceBadge } from "./SourceBadge";
import { TimeframeControls } from "./TimeframeControls";

const BLACK = "#1a1815";
const CALL_WALL_COLOR = "#2f7a52";
const PUT_WALL_COLOR = "#b3402c";

/** Every candlestick series on the desk renders in black only. */
const BLACK_CANDLES = {
  upColor: BLACK,
  downColor: BLACK,
  wickUpColor: BLACK,
  wickDownColor: BLACK,
  borderUpColor: BLACK,
  borderDownColor: BLACK,
  borderVisible: true,
} as const;

function baseOptions(height: number) {
  return {
    height,
    localization: { locale: "en-US" },
    layout: {
      background: { color: "transparent" },
      textColor: BLACK,
      fontFamily: "'IBM Plex Mono', monospace",
    },
    grid: {
      vertLines: { color: "rgba(26,24,21,0.08)" },
      horzLines: { color: "rgba(26,24,21,0.08)" },
    },
    rightPriceScale: { borderColor: "rgba(26,24,21,0.35)" },
    timeScale: { borderColor: "rgba(26,24,21,0.35)", timeVisible: true, secondsVisible: false },
    crosshair: { vertLine: { color: BLACK }, horzLine: { color: BLACK } },
  };
}

/**
 * Streams simulated ticks into the last bar of a series (fallback only, used
 * when the real feed is unavailable). Returns a cleanup function.
 */
function startLive(
  series: ISeriesApi<"Candlestick">,
  last: Candle,
  intervalSec: number,
  refreshMs: number,
) {
  let current = last;
  const vol = Math.max(0.15, Math.sqrt(intervalSec / 60) * 0.9);
  const id = window.setInterval(() => {
    if (document.visibilityState === "hidden") return;
    const nowSec = Math.floor(Date.now() / 1000);
    const bucket = Math.floor(nowSec / intervalSec) * intervalSec;
    if (bucket > current.time) {
      const open = current.close;
      current = { time: bucket, open, high: open, low: open, close: open };
    } else {
      current = tickCandle(current, vol);
    }
    series.update({ ...current, time: current.time as UTCTimestamp });
  }, effectiveRefreshMs(refreshMs));
  return () => window.clearInterval(id);
}

/** Yahoo bars can repeat a timestamp; lightweight-charts needs strictly ascending unique times. */
function normalize(candles: Candle[]): Candle[] {
  const seen = new Set<number>();
  return candles
    .slice()
    .sort((a, b) => a.time - b.time)
    .filter((c) => (seen.has(c.time) ? false : (seen.add(c.time), true)));
}

export function SpxChart({
  showWalls = true,
  intervalSec = 86400,
}: {
  showWalls?: boolean;
  intervalSec?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const seriesRef = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const linesRef = useRef<IPriceLine[]>([]);
  const { settings } = useSettings();
  const live = settings.liveSync;
  const refreshMs = settings.refreshMs;
  const { data, isPending } = useLiveSeries("^GSPC", intervalSec, live, refreshMs);
  const real = (data?.candles.length ?? 0) > 0;
  const showMock = !isPending && !real;

  useEffect(() => {
    if (!ref.current) return;
    const chart: IChartApi = createChart(ref.current, {
      ...baseOptions(360),
      width: ref.current.clientWidth,
      timeScale: { ...baseOptions(360).timeScale, timeVisible: intervalSec < 86400 },
    });
    const fallback =
      intervalSec === 1800
        ? getSpxWeek(new Date())
        : getIntradayCandles(new Date(), intervalSec, 90, 5720);
    const candles = normalize(real && data ? data.candles : showMock ? fallback : []);

    const series = chart.addSeries(CandlestickSeries, { ...BLACK_CANDLES });
    series.setData(candles.map((c) => ({ ...c, time: c.time as UTCTimestamp })));
    seriesRef.current = series;

    chart.timeScale().fitContent();
    const stopLive =
      showMock && live && candles.length > 0
        ? startLive(series, candles[candles.length - 1] as Candle, intervalSec, refreshMs)
        : undefined;
    const ro = new ResizeObserver(() =>
      chart.applyOptions({ width: ref.current?.clientWidth ?? 600 }),
    );
    ro.observe(ref.current);
    return () => {
      stopLive?.();
      ro.disconnect();
      chart.remove();
      seriesRef.current = null;
      linesRef.current = [];
    };
  }, [live, refreshMs, real, showMock, data, intervalSec]);

  useEffect(() => {
    const series = seriesRef.current;
    if (!series) return;
    linesRef.current.forEach((l) => series.removePriceLine(l));
    linesRef.current = [];
    if (!showWalls) return;
    const analytics = getOptionsAnalytics(new Date());
    const spot = data?.last ?? analytics.spot;
    const callWall = Math.round((spot * (analytics.callWall / analytics.spot)) / 5) * 5;
    const putWall = Math.round((spot * (analytics.putWall / analytics.spot)) / 5) * 5;
    linesRef.current = [
      series.createPriceLine({
        price: callWall,
        color: CALL_WALL_COLOR,
        lineWidth: 2,
        title: `CALL WALL ${callWall}`,
        axisLabelVisible: true,
      }),
      series.createPriceLine({
        price: putWall,
        color: PUT_WALL_COLOR,
        lineWidth: 2,
        title: `PUT WALL ${putWall}`,
        axisLabelVisible: true,
      }),
    ];
  }, [showWalls, live, refreshMs, real, data, intervalSec]);

  return (
    <div className="w-full">
      <div className="mb-2 flex justify-end">
        {isPending ? null : <SourceBadge kind={real ? "real" : "mock"} />}
      </div>
      <div ref={ref} className="w-full" />
    </div>
  );
}

export function TimeframeChart({
  intervalSec,
  title,
  showWalls = false,
  ticker = "ES=F",
}: {
  intervalSec: number;
  title: string;
  showWalls?: boolean;
  ticker?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const seriesRef = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const linesRef = useRef<IPriceLine[]>([]);
  const { settings } = useSettings();
  const live = settings.liveSync;
  const refreshMs = settings.refreshMs;
  const { data, isPending } = useLiveSeries(ticker, intervalSec, live, refreshMs);
  const real = (data?.candles.length ?? 0) > 0;
  const showMock = !isPending && !real;

  useEffect(() => {
    if (!ref.current) return;
    const chart = createChart(ref.current, {
      ...baseOptions(260),
      width: ref.current.clientWidth,
      timeScale: {
        borderColor: "rgba(26,24,21,0.35)",
        timeVisible: true,
        secondsVisible: intervalSec < 60,
      },
    });
    const series = chart.addSeries(CandlestickSeries, { ...BLACK_CANDLES });
    const source = real
      ? data!.candles.slice(-90)
      : showMock
        ? getIntradayCandles(new Date(), intervalSec, 70)
        : [];
    const bars = normalize(source);
    series.setData(bars.map((c) => ({ ...c, time: c.time as UTCTimestamp })));
    seriesRef.current = series;
    chart.timeScale().fitContent();
    const lastBar = bars[bars.length - 1];
    const stopLive =
      showMock && live && lastBar ? startLive(series, lastBar, intervalSec, refreshMs) : undefined;
    const ro = new ResizeObserver(() =>
      chart.applyOptions({ width: ref.current?.clientWidth ?? 320 }),
    );
    ro.observe(ref.current);
    return () => {
      stopLive?.();
      ro.disconnect();
      chart.remove();
      seriesRef.current = null;
      linesRef.current = [];
    };
  }, [intervalSec, live, refreshMs, real, showMock, data]);

  useEffect(() => {
    const series = seriesRef.current;
    if (!series) return;
    linesRef.current.forEach((l) => series.removePriceLine(l));
    linesRef.current = [];
    if (!showWalls) return;
    const a = getOptionsAnalytics(new Date());
    const spot = data?.last ?? a.spot;
    const callWall = Math.round((spot * (a.callWall / a.spot)) / 5) * 5;
    const putWall = Math.round((spot * (a.putWall / a.spot)) / 5) * 5;
    linesRef.current = [
      series.createPriceLine({
        price: callWall,
        color: CALL_WALL_COLOR,
        lineWidth: 2,
        title: `CALL ${callWall}`,
        axisLabelVisible: true,
      }),
      series.createPriceLine({
        price: putWall,
        color: PUT_WALL_COLOR,
        lineWidth: 2,
        title: `PUT ${putWall}`,
        axisLabelVisible: true,
      }),
    ];
  }, [showWalls, intervalSec, live, refreshMs, real, data]);

  return (
    <div className="rounded-lg border border-foreground/25 bg-card p-4">
      <div className="mb-2 flex items-center justify-between">
        <h3 className="text-[0.7rem] font-bold tracking-[0.2em]">{title}</h3>
        {isPending ? null : <SourceBadge kind={real ? "real" : "mock"} />}
      </div>
      <div ref={ref} className="w-full" />
    </div>
  );
}

export function LiveDot() {
  return (
    <span
      title="Live sync is on. Market prints stay delayed."
      className="flex items-center gap-1.5 text-[0.6rem] font-bold tracking-[0.2em] text-muted-foreground"
    >
      <span className="h-2 w-2 animate-pulse rounded-full bg-[var(--session-nyam)]" />
      SYNC
    </span>
  );
}

/** Colored body, black border + wicks. */
export function SymbolChart({
  symbol,
  base,
  color,
  ticker,
}: {
  symbol: string;
  base: number;
  color: string;
  ticker?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [intervalSec, setIntervalSec] = useState(86400);
  const { settings } = useSettings();
  const live = settings.liveSync;
  const refreshMs = settings.refreshMs;
  const { data, isPending } = useLiveSeries(ticker, intervalSec, live, refreshMs);
  const real = (data?.candles.length ?? 0) > 0;
  const showMock = !isPending && !real;

  useEffect(() => {
    if (!ref.current) return;
    const chart = createChart(ref.current, {
      ...baseOptions(360),
      width: ref.current.clientWidth,
      timeScale: {
        borderColor: "rgba(26,24,21,0.35)",
        timeVisible: intervalSec < 86400,
        secondsVisible: intervalSec < 60,
      },
    });
    const series = chart.addSeries(CandlestickSeries, {
      upColor: color,
      downColor: color,
      wickUpColor: BLACK,
      wickDownColor: BLACK,
      borderUpColor: BLACK,
      borderDownColor: BLACK,
      borderVisible: true,
    });
    const source =
      real && data
        ? data.candles
        : showMock
          ? getIntradayCandles(new Date(), intervalSec, 70, base)
          : [];
    const bars = normalize(source);
    series.setData(bars.map((c) => ({ ...c, time: c.time as UTCTimestamp })));
    chart.timeScale().fitContent();
    const lastBar = bars[bars.length - 1];
    const stopLive =
      showMock && live && lastBar ? startLive(series, lastBar, intervalSec, refreshMs) : undefined;
    const ro = new ResizeObserver(() =>
      chart.applyOptions({ width: ref.current?.clientWidth ?? 320 }),
    );
    ro.observe(ref.current);
    return () => {
      stopLive?.();
      ro.disconnect();
      chart.remove();
    };
  }, [intervalSec, base, color, live, refreshMs, real, showMock, data]);

  const lastPx = real && data ? data.last : null;

  return (
    <div className="rounded-lg border border-foreground/25 bg-card p-4">
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span
            className="h-3 w-3 rounded-sm border border-foreground"
            style={{ backgroundColor: color }}
          />
          <h3 className="text-[0.7rem] font-bold tracking-[0.2em]">{symbol}</h3>
          {lastPx != null && (
            <span className="num text-[0.7rem] font-bold">{lastPx.toFixed(2)}</span>
          )}
        </div>
        {isPending ? null : <SourceBadge kind={real ? "real" : "mock"} />}
      </div>
      <TimeframeControls
        symbol={symbol.split(" · ")[0] ?? symbol}
        value={intervalSec}
        onChange={setIntervalSec}
      />
      <div ref={ref} className="w-full" />
      {ticker && <SessionRangeChart ticker={ticker} symbol={symbol.split(" · ")[0] ?? symbol} />}
    </div>
  );
}
