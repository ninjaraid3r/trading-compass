import { useEffect, useMemo } from "react";
import { useLiveSeries } from "@/lib/use-live-series";
import { sessionLevels, type LevelBar } from "@/lib/session-levels";
import { easternDateIso } from "@/lib/eastern-time";
import { useSettings } from "@/lib/settings";

const BOOKS = [
  { symbol: "ES", ticker: "ES=F" },
  { symbol: "NQ", ticker: "NQ=F" },
] as const;

function LevelBook({ symbol, ticker }: { symbol: string; ticker: string }) {
  const { settings } = useSettings();
  const { data, isPending } = useLiveSeries(ticker, 60, settings.liveSync, settings.refreshMs, "5d");
  const bars = (data?.candles ?? []) as LevelBar[];
  const levels = useMemo(() => sessionLevels(bars, new Date()), [bars]);
  useEffect(() => {
    if (!bars.length) return;
    const key = `tj-levels-${symbol}-${easternDateIso(new Date())}`;
    localStorage.setItem(key, JSON.stringify(levels));
  }, [bars.length, levels, symbol]);
  return (
    <div className="rounded-md border border-black/10 bg-[#f7f4ee] p-3">
      <p className="mb-2 text-xs font-bold tracking-[0.16em]">{symbol} · DELAYED 1M</p>
      {isPending && <p className="text-xs text-black/55">Loading session bars…</p>}
      <ul className="space-y-1.5">
        {levels.map((level) => (
          <li key={level.id} className="text-xs">
            <span className="font-semibold">{level.label}</span>{" "}
            <span className="num">
              {level.points == null ? "no prints yet" : `${level.points.toFixed(2)} pts`}
            </span>
            <span className="num text-black/60">
              {" "}
              H {level.high?.toFixed(2) ?? "—"} · L {level.low?.toFixed(2) ?? "—"}
            </span>
            {(level.tookHigh || level.tookLow) && (
              <span className="ml-1 font-semibold">
                {level.tookHigh ? "took prior high" : ""}
                {level.tookHigh && level.tookLow ? " · " : ""}
                {level.tookLow ? "took prior low" : ""}
              </span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function SessionLevelsPanel() {
  return (
    <section className="rounded-lg border border-black/15 bg-white p-4 text-black">
      <h2 className="mb-1 text-xs font-bold tracking-[0.22em]">SESSION LEVELS · ES AND NQ</h2>
      <p className="mb-3 text-xs text-black/60">
        Opening range is the first 30 minutes after 9:30. The overnight range runs from 4:15 PM to the
        9:30 open and contains Asia and London. PM opening range is 1:30–2:00, ahead of the 2:00 PM
        four-hour candle. Power hour is 3:00–4:00. MOC is 3:50–4:00, when closing volume and the
        imbalance prints tend to hit. Points are the measured high minus the low. A takeout means this
        session traded through the previous session’s high or low.
      </p>
      <div className="grid gap-3 md:grid-cols-2">
        {BOOKS.map((book) => (
          <LevelBook key={book.symbol} {...book} />
        ))}
      </div>
    </section>
  );
}
