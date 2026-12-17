import { useEffect, useRef, useState } from "react";
import {
  CandlestickSeries,
  LineStyle,
  createChart,
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
  type UTCTimestamp,
} from "lightweight-charts";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getIntradayCandles, getSpxWeek, tickCandle, type Candle } from "@/lib/market-data";
import { effectiveRefreshMs, OPTIONS_MIN_REFRESH_MS } from "@/lib/feed-policy";
import { getOptionsBoard } from "@/lib/market-options.functions";
import { gammaRegions } from "@/lib/options-chain";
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
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const linesRef = useRef<IPriceLine[]>([]);
  const [bands, setBands] = useState<
    { top: number; height: number; tone: "positive" | "negative" }[]
  >([]);
  const { settings } = useSettings();
  const live = settings.liveSync;
  const refreshMs = settings.refreshMs;
  const { data, isPending } = useLiveSeries("^GSPC", intervalSec, live, refreshMs);
  const real = (data?.candles.length ?? 0) > 0;
  const showMock = !isPending && !real;
  const every = effectiveRefreshMs(refreshMs, OPTIONS_MIN_REFRESH_MS);
  const fetchBoard = useServerFn(getOptionsBoard);
  const options = useQuery({
    queryKey: ["options-board", "SPX"],
    queryFn: () => fetchBoard({ data: { symbol: "SPX" } }),
    staleTime: every,
    refetchInterval: live ? every : false,
    refetchIntervalInBackground: false,
  });
  const board = options.data?.status === "ok" ? options.data : null;
  const levelKey = board
    ? [
        board.callWallOi,
        board.putWallOi,
        board.callWallVol,
        board.putWallVol,
        board.flips.map((flip) => flip.strike).join(","),
      ]
    : [];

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
    chartRef.current = chart;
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
      chartRef.current = null;
      linesRef.current = [];
    };
  }, [live, refreshMs, real, showMock, data, intervalSec]);

  useEffect(() => {
    const series = seriesRef.current;
    if (!series) return;
    linesRef.current.forEach((line) => series.removePriceLine(line));
    linesRef.current = [];
    if (!showWalls || !board) {
      setBands([]);
      return;
    }
    const add = (price: number | null, title: string, color: string, dashed = false) => {
      if (price == null) return;
      linesRef.current.push(
        series.createPriceLine({
          price,
          color,
          lineWidth: 2,
          lineStyle: dashed ? LineStyle.Dashed : LineStyle.Solid,
          title,
          axisLabelVisible: true,
        }),
      );
    };
    add(board.callWallOi, `CALL WALL (OI) ${board.callWallOi ?? ""}`, CALL_WALL_COLOR);
    add(board.putWallOi, `PUT WALL (OI) ${board.putWallOi ?? ""}`, PUT_WALL_COLOR);
    if (board.callWallVol !== board.callWallOi)
      add(board.callWallVol, `CALL WALL (VOL) ${board.callWallVol ?? ""}`, CALL_WALL_COLOR, true);
    if (board.putWallVol !== board.putWallOi)
      add(board.putWallVol, `PUT WALL (VOL) ${board.putWallVol ?? ""}`, PUT_WALL_COLOR, true);
    for (const flip of board.flips)
      add(flip.strike, `GAMMA FLIP ${flip.strike.toFixed(2)}`, BLACK, true);
    const height = ref.current?.clientHeight ?? 0;
    const high = height ? series.coordinateToPrice(0) : null;
    const low = height ? series.coordinateToPrice(height) : null;
    if (high == null || low == null) {
      setBands([]);
      return;
    }
    setBands(
      gammaRegions(board.flips, Math.min(low, high), Math.max(low, high)).flatMap((region) => {
        const yHigh = series.priceToCoordinate(region.high);
        const yLow = series.priceToCoordinate(region.low);
        if (yHigh == null || yLow == null) return [];
        return [{ top: Math.min(yHigh, yLow), height: Math.abs(yLow - yHigh), tone: region.tone }];
      }),
    );
  }, [showWalls, board, data, intervalSec, levelKey.join("|")]);

  return (
    <div className="w-full">
      <div className="mb-2 flex justify-end">
        {isPending ? null : <SourceBadge kind={real ? "real" : "mock"} />}
      </div>
      <div className="relative w-full">
        <div ref={ref} className="w-full" />
        {showWalls &&
          bands.map((band) => (
            <div
              key={`${band.tone}-${band.top.toFixed(1)}`}
              className="pointer-events-none absolute left-0 right-12"
              style={{
                top: band.top,
                height: band.height,
                backgroundColor:
                  band.tone === "positive"
                    ? "color-mix(in oklab, var(--up) 12%, transparent)"
                    : "color-mix(in oklab, var(--down) 12%, transparent)",
              }}
            />
          ))}
      </div>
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
  }, [showWalls]);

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
