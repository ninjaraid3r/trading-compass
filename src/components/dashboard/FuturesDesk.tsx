import { useEffect, useMemo, useRef, useState } from "react";
import {
  CandlestickSeries,
  createChart,
  type IPriceLine,
  type UTCTimestamp,
} from "lightweight-charts";
import { Button } from "@/components/ui/button";
import { chartLevels, sessionLevels, type LevelBar } from "@/lib/session-levels";
import { useLiveSeries } from "@/lib/use-live-series";
import { useSettings } from "@/lib/settings";

const FRAMES = [
  { label: "15s", sec: 15 },
  { label: "30s", sec: 30 },
  { label: "1m", sec: 60 },
  { label: "5m", sec: 300 },
  { label: "15m", sec: 900 },
  { label: "1h", sec: 3600 },
  { label: "4h", sec: 14400 },
  { label: "Daily", sec: 86400 },
  { label: "Weekly", sec: 604800 },
  { label: "Monthly", sec: 2592000 },
] as const;

const BOOKS = [
  { symbol: "ES", ticker: "ES=F" },
  { symbol: "NQ", ticker: "NQ=F" },
  { symbol: "YM", ticker: "YM=F" },
  { symbol: "RTY", ticker: "RTY=F" },
] as const;

function FutureChart({ symbol, ticker, intervalSec }: { symbol: string; ticker: string; intervalSec: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const { settings } = useSettings();
  const subMinute = intervalSec < 60;
  const chartInterval = subMinute ? 60 : intervalSec;
  const { data } = useLiveSeries(ticker, chartInterval, settings.liveSync, settings.refreshMs);
  const minute = useLiveSeries(ticker, 60, settings.liveSync, settings.refreshMs, "5d");
  const levels = useMemo(
    () => chartLevels(sessionLevels((minute.data?.candles ?? []) as LevelBar[], new Date())),
    [minute.data],
  );

  useEffect(() => {
    if (!ref.current || subMinute) return;
    const chart = createChart(ref.current, {
      height: 280,
      width: ref.current.clientWidth,
      layout: { background: { color: "transparent" }, textColor: "#1a1815", attributionLogo: true },
      grid: { vertLines: { color: "rgba(26,24,21,0.08)" }, horzLines: { color: "rgba(26,24,21,0.08)" } },
      timeScale: { timeVisible: chartInterval < 86400, borderColor: "rgba(26,24,21,0.3)" },
    });
    const series = chart.addSeries(CandlestickSeries, {
      upColor: "#1a1815",
      downColor: "#1a1815",
      wickUpColor: "#1a1815",
      wickDownColor: "#1a1815",
      borderVisible: false,
    });
    const seen = new Set<number>();
    const candles = [...(data?.candles ?? [])]
      .sort((a, b) => a.time - b.time)
      .filter((candle) => (seen.has(candle.time) ? false : (seen.add(candle.time), true)));
    series.setData(candles.map((candle) => ({ ...candle, time: candle.time as UTCTimestamp })));
    const lines: IPriceLine[] = levels.map((level) =>
      series.createPriceLine({
        price: level.price,
        color: "#6b645c",
        lineWidth: 1,
        title: level.title,
        axisLabelVisible: false,
      }),
    );
    chart.timeScale().fitContent();
    const resize = new ResizeObserver(() => chart.applyOptions({ width: ref.current?.clientWidth ?? 320 }));
    resize.observe(ref.current);
    return () => {
      lines.forEach((line) => series.removePriceLine(line));
      resize.disconnect();
      chart.remove();
    };
  }, [chartInterval, data, levels, subMinute]);

  return (
    <div className="rounded-md border border-black/10 bg-[#f7f4ee] p-3">
      <p className="mb-2 text-xs font-bold tracking-[0.16em]">{symbol} · DELAYED</p>
      {subMinute ? (
        <p className="flex h-[280px] items-center text-sm text-black/70">
          Yahoo’s free chart stops at 1-minute bars. 15-second and 30-second candles need a tick feed,
          which this desk does not have.
        </p>
      ) : (
        <div ref={ref} className="w-full" />
      )}
    </div>
  );
}

export function FuturesDesk() {
  const [intervalSec, setIntervalSec] = useState(300);
  return (
    <section className="rounded-lg border border-black/15 bg-white p-4 text-black">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xs font-bold tracking-[0.22em]">ES · NQ · YM · RTY</h2>
        <div className="flex flex-wrap gap-1">
          {FRAMES.map((frame) => (
            <Button
              key={frame.sec}
              type="button"
              size="sm"
              variant={intervalSec === frame.sec ? "default" : "outline"}
              aria-pressed={intervalSec === frame.sec}
              onClick={() => setIntervalSec(frame.sec)}
            >
              {frame.label}
            </Button>
          ))}
        </div>
      </div>
      <p className="mb-3 text-xs text-black/60">
        Session highs and lows are drawn on each chart. Bars are delayed Yahoo prints. Tick data for ES
        and NQ is not on the free chart feed: CME tick history is sold by vendors such as Databento, and
        a live tick stream needs a broker or exchange entitlement.
      </p>
      <div className="grid gap-3 lg:grid-cols-2">
        {BOOKS.map((book) => (
          <FutureChart key={book.symbol} {...book} intervalSec={intervalSec} />
        ))}
      </div>
    </section>
  );
}
