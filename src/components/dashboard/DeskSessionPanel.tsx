import { useEffect, useMemo, useState } from "react";
import { SourceBadge } from "@/components/dashboard/SourceBadge";
import { TodayEvents } from "@/components/dashboard/MonthCalendar";
import { SESSION_RANGE_MIN_REFRESH_MS } from "@/lib/feed-policy";
import {
  deskClock,
  formatCountdown,
  symbolSessions,
  type SymbolSessions,
} from "@/lib/desk-sessions";
import { formatEastern } from "@/lib/format-time";
import { useSettings } from "@/lib/settings";
import { useLiveSeries } from "@/lib/use-live-series";

const TRACKED = [
  { symbol: "ES", ticker: "ES=F" },
  { symbol: "NQ", ticker: "NQ=F" },
  { symbol: "SPX", ticker: "^GSPC" },
  { symbol: "NDX", ticker: "^NDX" },
] as const;

function useClock() {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    const tick = () => {
      if (document.visibilityState === "hidden") return;
      setNow(new Date());
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, []);
  return now;
}

function level(value: number | null): string {
  return value == null ? "—" : value.toLocaleString("en-US", { maximumFractionDigits: 2 });
}

function versus(last: number | null, high: number | null, low: number | null): string {
  if (last == null || high == null || low == null) return "—";
  if (last > high) return `${(last - high).toFixed(2)} above high`;
  if (last < low) return `${(low - last).toFixed(2)} below low`;
  return "inside the range";
}

function SymbolBlock({ book }: { book: SymbolSessions }) {
  const asia = book.windows.find((window) => window.id === "asia");
  const london = book.windows.find((window) => window.id === "london");
  return (
    <div className="border-t border-foreground/15 py-3">
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <span className="text-sm font-bold tracking-[0.14em]">{book.symbol}</span>
        <span className="num text-sm">{level(book.last)}</span>
      </div>
      <div className="grid grid-cols-2 gap-2 text-[0.65rem] sm:grid-cols-4">
        {book.windows.map((window) => (
          <div key={window.id}>
            <p className="tracking-[0.12em] text-muted-foreground">
              {window.label.toUpperCase()}
              {window.sessionDate ? ` · ${window.sessionDate.slice(5)}` : ""}
            </p>
            <p className="num">
              {level(window.high)} / {level(window.low)}
            </p>
            <p className="num text-muted-foreground">
              {window.range == null ? "—" : `${window.range.toFixed(2)} rng`}
            </p>
          </div>
        ))}
      </div>
      <p className="mt-2 text-[0.65rem] text-muted-foreground">
        vs Asia {versus(book.last, asia?.high ?? null, asia?.low ?? null)} · vs London{" "}
        {versus(book.last, london?.high ?? null, london?.low ?? null)}
      </p>
    </div>
  );
}

export function DeskSessionPanel() {
  const now = useClock();
  const { settings } = useSettings();
  const clock = now ? deskClock(now) : null;
  const es = useLiveSeries(
    "ES=F",
    60,
    settings.liveSync,
    settings.refreshMs,
    "5d",
    SESSION_RANGE_MIN_REFRESH_MS,
  );
  const nq = useLiveSeries(
    "NQ=F",
    60,
    settings.liveSync,
    settings.refreshMs,
    "5d",
    SESSION_RANGE_MIN_REFRESH_MS,
  );
  const spx = useLiveSeries(
    "^GSPC",
    60,
    settings.liveSync,
    settings.refreshMs,
    "5d",
    SESSION_RANGE_MIN_REFRESH_MS,
  );
  const ndx = useLiveSeries(
    "^NDX",
    60,
    settings.liveSync,
    settings.refreshMs,
    "5d",
    SESSION_RANGE_MIN_REFRESH_MS,
  );
  const books = useMemo(() => {
    if (!now) return [];
    const series = [es.data, nq.data, spx.data, ndx.data];
    return TRACKED.map((item, index) =>
      symbolSessions(item.symbol, series[index]?.candles ?? [], now),
    );
  }, [now, es.data, nq.data, spx.data, ndx.data]);
  const pending = es.isPending || nq.isPending || spx.isPending || ndx.isPending;
  const failed = [es, nq, spx, ndx].every(
    (query) => query.isError || (query.data && query.data.candles.length === 0),
  );

  return (
    <section className="rounded-lg border border-foreground/25 bg-card p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xs tracking-[0.3em] text-muted-foreground">
          DEE’S SESSIONS · NEW YORK
        </h2>
        {!pending && <SourceBadge kind={failed ? "unavailable" : "real"} />}
      </div>
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-foreground/20 pb-4">
        <div>
          <p className="text-[0.65rem] tracking-[0.2em] text-muted-foreground">CURRENT</p>
          <p className="text-2xl font-bold tracking-[0.12em]">{clock?.currentLabel ?? "—"}</p>
          <p className="text-xs text-muted-foreground">
            {clock?.current?.note ?? "4:00–6:00 PM ET, waiting for Asia"}
          </p>
        </div>
        <div className="text-right">
          <p className="text-[0.65rem] tracking-[0.2em] text-muted-foreground">
            NEXT · {clock?.nextLabel ?? "—"}
          </p>
          <p className="num text-2xl font-semibold">
            {clock ? formatCountdown(clock.secondsToNext) : "—"}
          </p>
          <p className="num text-[0.65rem] text-muted-foreground">{formatEastern(clock?.nextAt)}</p>
        </div>
      </div>
      <p className="mt-3 text-xs text-muted-foreground">
        {clock?.secondsToNews != null
          ? `Key news hit at 8:30 AM ET in ${formatCountdown(clock.secondsToNews)}.`
          : clock?.newsPassed
            ? "The 8:30 AM ET news hit has passed."
            : "8:30 AM ET is the key news hit on the cash-session morning."}{" "}
        Asia high and low include the 6:00 PM ET open, which can fall on the previous calendar day.
        London runs through 11:00 AM and overlaps pre-market and the open.
      </p>
      {pending && (
        <p className="mt-3 text-sm text-muted-foreground">Loading intraday highs and lows…</p>
      )}
      {books.map((book) => (
        <SymbolBlock key={book.symbol} book={book} />
      ))}
      <TodayEvents />
    </section>
  );
}
