import { useEffect, useMemo, useRef } from "react";
import {
  CandlestickSeries,
  LineStyle,
  TickMarkType,
  createChart,
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
  type Time,
  type UTCTimestamp,
} from "lightweight-charts";
import { chartSessionRead, sessionBands, type ChartSessionRead } from "@/lib/chart-sessions";
import type { FuturesCard } from "@/lib/futures-charts.functions";
import { formatDual } from "@/lib/format-time";
import { formatQuotePrice } from "@/lib/quote-board";
import { SESSIONS } from "@/lib/sessions";
import { SessionShade } from "./session-shade";

const BLACK = "#1a1815";
const TAKEN_HIGH = "#8f2d2d";
const TAKEN_LOW = "#1d4f8a";

function formatEt(time: Time, kind: "date" | "time" | "stamp"): string {
  if (typeof time !== "number") return "";
  const date = new Date(time * 1000);
  if (kind === "date") {
    return new Intl.DateTimeFormat("en-US", {
      timeZone: "America/New_York",
      month: "short",
      day: "numeric",
    }).format(date);
  }
  if (kind === "time") {
    return new Intl.DateTimeFormat("en-US", {
      timeZone: "America/New_York",
      hour: "numeric",
      minute: "2-digit",
    }).format(date);
  }
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

function sessionColor(id: ChartSessionRead["currentId"]): string {
  return SESSIONS.find((session) => session.key === id)?.color ?? "var(--session-closed)";
}

export function FuturesChartCard({
  card,
  now,
  intervalLabel,
}: {
  card: FuturesCard;
  now: Date;
  intervalLabel: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const shadeRef = useRef<SessionShade | null>(null);
  const linesRef = useRef<IPriceLine[]>([]);
  const read = useMemo(() => chartSessionRead(card.candles, now), [card.candles, now]);
  const dataKey = `${card.plottedSymbol}:${card.candles[0]?.time ?? 0}:${card.candles.length}:${card.candles.at(-1)?.time ?? 0}`;
  const pulled = formatDual(card.fetchedAt);

  useEffect(() => {
    const container = ref.current;
    if (!container) return;
    const chart = createChart(container, {
      autoSize: true,
      layout: {
        background: { color: "transparent" },
        textColor: BLACK,
        fontFamily: "'IBM Plex Mono', monospace",
        attributionLogo: true,
      },
      grid: {
        vertLines: { color: "rgba(26,24,21,0.08)" },
        horzLines: { color: "rgba(26,24,21,0.08)" },
      },
      rightPriceScale: { borderColor: "rgba(26,24,21,0.35)" },
      timeScale: {
        borderColor: "rgba(26,24,21,0.35)",
        timeVisible: true,
        secondsVisible: false,
        tickMarkFormatter: (time: Time, tickMarkType: TickMarkType) =>
          formatEt(time, tickMarkType <= TickMarkType.DayOfMonth ? "date" : "time"),
      },
      localization: {
        locale: "en-US",
        timeFormatter: (time: Time) => formatEt(time, "stamp"),
      },
      crosshair: { vertLine: { color: BLACK }, horzLine: { color: BLACK } },
    });
    const series = chart.addSeries(CandlestickSeries, {
      upColor: BLACK,
      downColor: BLACK,
      wickUpColor: BLACK,
      wickDownColor: BLACK,
      borderUpColor: BLACK,
      borderDownColor: BLACK,
      borderVisible: true,
    });
    const shade = new SessionShade();
    series.attachPrimitive(shade);
    chartRef.current = chart;
    seriesRef.current = series;
    shadeRef.current = shade;
    return () => {
      chart.remove();
      chartRef.current = null;
      seriesRef.current = null;
      shadeRef.current = null;
      linesRef.current = [];
    };
  }, []);

  useEffect(() => {
    const series = seriesRef.current;
    const chart = chartRef.current;
    if (!series || !chart || card.candles.length === 0) return;
    series.setData(
      card.candles.map((candle) => ({ ...candle, time: candle.time as UTCTimestamp })),
    );
    const first = card.candles[0]?.time;
    const last = card.candles[card.candles.length - 1]?.time;
    shadeRef.current?.setBands(first != null && last != null ? sessionBands(first, last + 1) : []);
    chart.timeScale().fitContent();
  }, [dataKey, card.candles]);

  useEffect(() => {
    const series = seriesRef.current;
    if (!series) return;
    for (const line of linesRef.current) series.removePriceLine(line);
    linesRef.current = [];
    const label = (read.priorLabel ?? "PRIOR").toUpperCase();
    if (read.priorHigh != null) {
      linesRef.current.push(
        series.createPriceLine({
          price: read.priorHigh,
          color: read.highTaken ? TAKEN_HIGH : BLACK,
          lineWidth: 1,
          lineStyle: read.highTaken ? LineStyle.Solid : LineStyle.Dashed,
          axisLabelVisible: true,
          title: `${label} HIGH`,
        }),
      );
    }
    if (read.priorLow != null) {
      linesRef.current.push(
        series.createPriceLine({
          price: read.priorLow,
          color: read.lowTaken ? TAKEN_LOW : BLACK,
          lineWidth: 1,
          lineStyle: read.lowTaken ? LineStyle.Solid : LineStyle.Dotted,
          axisLabelVisible: true,
          title: `${label} LOW`,
        }),
      );
    }
  }, [dataKey, read.priorHigh, read.priorLow, read.priorLabel, read.highTaken, read.lowTaken]);

  const relation = read.reference === "last" ? "last" : "prior";
  const level =
    read.priorHigh == null || read.priorLow == null
      ? "no prints"
      : `H ${formatQuotePrice(read.priorHigh)} ${read.highTaken ? "TAKEN" : "intact"} · L ${formatQuotePrice(read.priorLow)} ${read.lowTaken ? "TAKEN" : "intact"}`;

  return (
    <section
      aria-label={`${card.root} ${card.contract} candlestick chart`}
      className="flex min-w-0 flex-col rounded-lg border border-foreground/25 bg-card p-4"
    >
      <header className="mb-3 space-y-1">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-sm font-bold tracking-[0.16em]">
            {card.root} · {card.contract}
            <span className="ml-2 text-[0.65rem] font-semibold tracking-[0.14em] text-muted-foreground">
              {intervalLabel} · ET
            </span>
          </h2>
          {card.last != null && (
            <span className="num text-sm font-bold">{formatQuotePrice(card.last)}</span>
          )}
        </div>
        <p className="text-[0.65rem] text-muted-foreground">
          {card.name}
          {card.shortName ? ` · ${card.shortName}` : ""}
        </p>
        <div className="flex flex-wrap items-center gap-2 text-[0.6rem] font-bold tracking-[0.14em]">
          <span className="rounded border border-foreground/40 px-2 py-0.5 text-muted-foreground">
            {card.delayedLabel}
          </span>
          <span className="text-muted-foreground">
            {card.source} · {card.plottedSymbol}
          </span>
          <span
            className={
              card.fallback || card.unavailable ? "text-[var(--tag-high)]" : "text-muted-foreground"
            }
          >
            {card.unavailable
              ? "UNAVAILABLE"
              : card.fallback
                ? "CONTINUOUS FALLBACK"
                : "NAMED CONTRACT"}
          </span>
        </div>
        {pulled && <p className="num text-[0.65rem] text-muted-foreground">Pulled {pulled}</p>}
        {card.note && (
          <p className="text-[0.65rem] font-semibold text-[var(--tag-high)]">{card.note}</p>
        )}
        <p className="flex flex-wrap items-center gap-2 text-[0.65rem]">
          <span
            className="h-2 w-2 rounded-full"
            style={{ backgroundColor: sessionColor(read.currentId) }}
          />
          <span className="font-semibold tracking-[0.08em]">{read.currentLabel}</span>
          {read.priorLabel && (
            <span className="text-muted-foreground">
              · {relation} {read.priorLabel} · {level}
            </span>
          )}
        </p>
      </header>
      {card.candles.length === 0 ? (
        <p className="flex h-[280px] items-center justify-center text-sm text-muted-foreground sm:h-[320px]">
          No delayed bars for this contract.
        </p>
      ) : (
        <div ref={ref} className="h-[280px] w-full sm:h-[320px]" />
      )}
    </section>
  );
}
