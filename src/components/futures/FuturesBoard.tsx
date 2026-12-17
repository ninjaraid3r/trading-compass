import { useEffect, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { DeskNav } from "@/components/dashboard/DeskNav";
import { Button } from "@/components/ui/button";
import { FuturesChartCard } from "@/components/futures/FuturesChartCard";
import { SESSION_RANGE_MIN_REFRESH_MS } from "@/lib/feed-policy";
import { getFuturesGrid, type FuturesInterval } from "@/lib/futures-charts.functions";
import { formatDual } from "@/lib/format-time";
import { SESSIONS } from "@/lib/sessions";

const FRAMES: { label: string; sec: FuturesInterval }[] = [
  { label: "1m", sec: 60 },
  { label: "5m", sec: 300 },
  { label: "15m", sec: 900 },
];

export function FuturesBoard() {
  const [intervalSec, setIntervalSec] = useState<FuturesInterval>(60);
  const [now, setNow] = useState(() => new Date());
  const fetchGrid = useServerFn(getFuturesGrid);
  const query = useQuery({
    queryKey: ["futures-grid", intervalSec],
    queryFn: () => fetchGrid({ data: { intervalSec } }),
    refetchInterval: SESSION_RANGE_MIN_REFRESH_MS,
    refetchIntervalInBackground: false,
    staleTime: 15_000,
    placeholderData: keepPreviousData,
  });

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const pulled = formatDual(query.data?.fetchedAt);

  return (
    <main className="mx-auto min-h-screen w-full max-w-[1500px] space-y-5 bg-background px-4 py-8 text-foreground sm:px-8">
      <header className="flex flex-wrap items-end justify-between gap-3 border-b-2 border-foreground pb-4">
        <div>
          <h1 className="text-2xl font-bold tracking-[0.2em] sm:text-3xl">FUTURES</h1>
          <p className="mt-1 text-[0.65rem] tracking-[0.14em] text-muted-foreground">
            ES · NQ · YM · RTY · DELAYED
          </p>
        </div>
        <DeskNav />
      </header>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="group" aria-label="Shared timeframe" className="flex flex-wrap gap-1">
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
        <div className="flex items-center gap-3">
          {pulled && <p className="num text-[0.65rem] text-muted-foreground">Pulled {pulled}</p>}
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => void query.refetch()}
            disabled={query.isFetching}
          >
            {query.isFetching ? "REFRESHING" : "REFRESH"}
          </Button>
        </div>
      </div>

      <p className="max-w-3xl text-[0.7rem] leading-relaxed text-muted-foreground">
        Named CME quarterlies through the third Friday of the contract month, so a roll week does
        not jump from December to March inside one series. Yahoo Finance futures prints are delayed.
        The axis is Eastern Time. A continuous symbol is used only when the named contract returns
        no bars, and that chart is marked fallback.
      </p>

      <div className="flex flex-wrap gap-3" aria-label="Session colors">
        {SESSIONS.map((session) => (
          <span
            key={session.key}
            className="flex items-center gap-1.5 text-[0.6rem] tracking-[0.12em] text-muted-foreground"
          >
            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: session.color }} />
            {session.label}
          </span>
        ))}
      </div>

      {query.isError && (
        <p className="rounded-lg border border-[var(--tag-high)] px-4 py-3 text-sm">
          The delayed futures feed did not load. Refresh to try the named contracts again.
        </p>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {query.data
          ? query.data.cards.map((card) => (
              <FuturesChartCard
                key={card.root}
                card={card}
                now={now}
                intervalLabel={
                  FRAMES.find((frame) => frame.sec === query.data?.intervalSec)?.label ?? ""
                }
              />
            ))
          : ["ES", "NQ", "YM", "RTY"].map((root) => (
              <div
                key={root}
                className="h-[420px] animate-pulse rounded-lg border border-foreground/20 bg-card"
              />
            ))}
      </div>

      <p className="text-[0.65rem] leading-relaxed text-muted-foreground">
        Charts by{" "}
        <a
          className="underline"
          href="https://www.tradingview.com/lightweight-charts/"
          target="_blank"
          rel="noopener noreferrer"
        >
          TradingView Lightweight Charts
        </a>
        . TradingView Lightweight Charts™ © TradingView, Inc., licensed under Apache-2.0.{" "}
        <a
          className="underline"
          href="https://www.tradingview.com/"
          target="_blank"
          rel="noopener noreferrer"
        >
          TradingView
        </a>
      </p>
    </main>
  );
}
