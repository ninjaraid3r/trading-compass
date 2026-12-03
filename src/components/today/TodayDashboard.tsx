import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { DeskNav } from "@/components/dashboard/DeskNav";
import { TodayEvents } from "@/components/dashboard/MonthCalendar";
import { SettingsProvider } from "@/lib/settings";
import { getOptionsBoard } from "@/lib/market-options.functions";
import { getTodayMarket, type TodaySymbol } from "@/lib/today-market.functions";
import { expectedMoveBand, scoreExpectedMove, type MoveHistoryRow } from "@/lib/expected-move";
import { formatDual } from "@/lib/format-time";
import { classifyLevel, parseExternalLevels, relativeStrength } from "@/lib/level-reads";
import { easternDateIso } from "@/lib/eastern-time";
import { freshnessLabel, type OptionSymbol, type OptionsBoard } from "@/lib/options-chain";
import { nearTermStress, termStructure, variancePremium, type PremiumThresholds } from "@/lib/variance-premium";

const GROUPS: { title: string; ids: string[]; option: OptionSymbol | null }[] = [
  { title: "SPX / ES", ids: ["SPX", "ES"], option: "SPX" },
  { title: "NDX / NQ", ids: ["NDX", "NQ"], option: "NDX" },
  { title: "SPY", ids: ["SPY"], option: "SPY" },
  { title: "QQQ", ids: ["QQQ"], option: "QQQ" },
];

function useLocal<T>(key: string, initial: T) {
  const [value, setValue] = useState(initial);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    try {
      const raw = localStorage.getItem(key);
      if (raw) setValue(JSON.parse(raw) as T);
    } catch {
      /* ignore malformed storage */
    }
    setReady(true);
  }, [key]);
  const save = (next: T) => {
    setValue(next);
    localStorage.setItem(key, JSON.stringify(next));
  };
  return [value, save, ready] as const;
}

function price(value: number | null | undefined): string {
  return value == null ? "—" : value.toLocaleString("en-US", { maximumFractionDigits: 2 });
}

function Level({ name, value, source, at }: { name: string; value: string; source: string; at: string | null }) {
  return (
    <div className="grid grid-cols-[1.2fr_0.8fr_1.4fr] gap-2 border-b border-foreground/10 py-1 text-xs">
      <span>{name}</span>
      <span className="num">{value}</span>
      <span className="text-muted-foreground">{source}{at ? ` · ${formatDual(at)}` : ""}</span>
    </div>
  );
}

function useOption(symbol: OptionSymbol) {
  const fetchBoard = useServerFn(getOptionsBoard);
  return useQuery({
    queryKey: ["options-board", symbol],
    queryFn: () => fetchBoard({ data: { symbol } }),
    staleTime: 30_000,
    refetchInterval: 60_000,
    refetchIntervalInBackground: false,
  });
}

export function TodayDashboard() {
  return (
    <SettingsProvider>
      <TodayBody />
    </SettingsProvider>
  );
}

function TodayBody() {
  const fetchMarket = useServerFn(getTodayMarket);
  const market = useQuery({
    queryKey: ["today-market"],
    queryFn: () => fetchMarket(),
    staleTime: 30_000,
    refetchInterval: 60_000,
    refetchIntervalInBackground: false,
  });
  const spx = useOption("SPX");
  const ndx = useOption("NDX");
  const spy = useOption("SPY");
  const qqq = useOption("QQQ");
  const boards: Record<string, OptionsBoard | undefined> = { SPX: spx.data, NDX: ndx.data, SPY: spy.data, QQQ: qqq.data };
  const [thresholds, setThresholds] = useLocal<PremiumThresholds>("tj-vrp-thresholds", { rich: 1.2, cheap: 0.9 });
  const [postedVrp, setPostedVrp] = useLocal<string>("tj-posted-vrp", "");
  const [externalText, setExternalText] = useLocal<string>("tj-external-levels", "");
  const [history, setHistory] = useLocal<MoveHistoryRow[]>("tj-em-history", []);
  const [morning, setMorning, morningReady] = useLocal<MorningSnap[]>("tj-em-morning", []);
  const [accuracy, setAccuracy] = useLocal<{ date: string; symbol: string; source: string; name: string; outcome: string }[]>("tj-level-log", []);
  const externalResult = useMemo(() => parseExternalLevels(externalText), [externalText]);
  const external = externalResult.levels;
  const morningRef = useRef(morning);
  morningRef.current = morning;
  const byId = Object.fromEntries((market.data?.symbols ?? []).map((symbol) => [symbol.id, symbol]));
  const qqqVsSpy = relativeStrength(byId["QQQ"]?.changePct ?? null, byId["SPY"]?.changePct ?? null);
  const ndxVsSpx = relativeStrength(byId["NDX"]?.changePct ?? null, byId["SPX"]?.changePct ?? null);
  const curve = termStructure(market.data?.vix.vix ?? null, market.data?.vix.vix3m ?? null);
  const stress = nearTermStress(market.data?.vix.vix9d ?? null, market.data?.vix.vix ?? null);

  useEffect(() => {
    if (!morningReady) return;
    const date = easternDateIso(new Date());
    const pairs: [string, OptionsBoard | undefined][] = [
      ["SPX", spx.data],
      ["NDX", ndx.data],
      ["SPY", spy.data],
      ["QQQ", qqq.data],
    ];
    const current = morningRef.current;
    const additions = pairs.flatMap(([symbol, board]) => {
      const points = board?.nearest?.points;
      if (points == null || current.some((row) => row.date === date && row.symbol === symbol)) return [];
      return [{ date, symbol, points }];
    });
    if (additions.length) setMorning([...additions, ...current].slice(0, 80));
  }, [morningReady, setMorning, spx.data, ndx.data, spy.data, qqq.data]);

  function logClose(symbol: TodaySymbol, board: OptionsBoard | undefined) {
    const date = easternDateIso(new Date());
    const points = morning.find((row) => row.date === date && row.symbol === symbol.id)?.points ?? board?.nearest?.points;
    if (points == null || symbol.dayHigh == null || symbol.dayLow == null) return;
    const row = scoreExpectedMove(date, symbol.id, points, symbol.dayHigh, symbol.dayLow);
    if (!row) return;
    setHistory([row, ...history.filter((item) => !(item.date === row.date && item.symbol === row.symbol))].slice(0, 40));
  }

  function scoreLevels(symbol: TodaySymbol, board: OptionsBoard | undefined) {
    if (symbol.dayHigh == null || symbol.dayLow == null || symbol.last == null) return;
    const bars = [
      { high: symbol.dayHigh, low: symbol.dayLow, close: symbol.dayOpen ?? symbol.last },
      { high: symbol.dayHigh, low: symbol.dayLow, close: symbol.last },
    ];
    const levels: { name: string; source: string; price: number | null }[] = [
      { name: "Call wall OI", source: "computed chain", price: board?.callWallOi ?? null },
      { name: "Put wall OI", source: "computed chain", price: board?.putWallOi ?? null },
      { name: "Call wall vol", source: "computed chain", price: board?.callWallVol ?? null },
      { name: "Put wall vol", source: "computed chain", price: board?.putWallVol ?? null },
      { name: "Gamma flip", source: "computed chain", price: board?.gammaFlip ?? null },
      { name: "Prior high", source: "Yahoo daily", price: symbol.priorDay?.high ?? null },
      { name: "Prior low", source: "Yahoo daily", price: symbol.priorDay?.low ?? null },
      { name: "Overnight high", source: "Yahoo 1m", price: symbol.overnight.high },
      { name: "Overnight low", source: "Yahoo 1m", price: symbol.overnight.low },
      ...external.filter((level) => level.symbol === symbol.id).map((level) => ({
        name: level.kind,
        source: level.source,
        price: level.price,
      })),
    ];
    const date = easternDateIso(new Date());
    const next = levels.flatMap((level) => {
      if (level.price == null) return [];
      return [{ date, symbol: symbol.id, source: level.source, name: level.name, outcome: classifyLevel(level.price, bars) }];
    });
    setAccuracy([...next, ...accuracy.filter((row) => !(row.date === date && row.symbol === symbol.id))].slice(0, 200));
  }

  return (
    <main className="mx-auto min-h-screen w-full max-w-[1500px] space-y-6 bg-background px-4 py-8 text-foreground sm:px-8">
      <header className="flex flex-wrap items-end justify-between gap-3 border-b-2 border-foreground pb-4">
        <div>
          <h1 className="text-2xl font-bold tracking-[0.2em]">TODAY</h1>
          <p className="mt-1 text-[0.65rem] text-muted-foreground">
            {market.data ? formatDual(market.data.pulledAt) : "Loading the board…"}
          </p>
        </div>
        <DeskNav />
      </header>

      <section className="grid gap-3 rounded-lg border border-foreground/25 bg-card p-4 md:grid-cols-4">
        <p className="text-sm">QQQ vs SPY <strong>{qqqVsSpy.badge ?? "—"}</strong> <span className="num">{qqqVsSpy.spread == null ? "" : `${qqqVsSpy.spread.toFixed(2)}%`}</span></p>
        <p className="text-sm">NDX vs SPX <strong>{ndxVsSpx.badge ?? "—"}</strong> <span className="num">{ndxVsSpx.spread == null ? "" : `${ndxVsSpx.spread.toFixed(2)}%`}</span></p>
        <p className="text-sm">VIX/VIX3M <strong>{curve ?? "—"}</strong> <span className="num">{market.data?.vix.vix ?? "—"} / {market.data?.vix.vix3m ?? "—"}</span></p>
        <p className="text-sm">VIX9D vs VIX <strong>{stress === "stressed" ? "near-term stress" : stress === "calm" ? "front calm" : "—"}</strong> <span className="num">{market.data?.vix.vix9d ?? "—"}</span></p>
      </section>

      <section className="grid gap-3 rounded-lg border border-foreground/25 bg-card p-4 md:grid-cols-3">
        <label className="text-xs">Rich if IV/RV at or above
          <input className="num mt-1 w-full rounded border border-foreground/30 bg-background px-2 py-1" value={thresholds.rich} onChange={(event) => setThresholds({ ...thresholds, rich: Number(event.target.value) })} />
        </label>
        <label className="text-xs">Cheap if IV/RV at or below
          <input className="num mt-1 w-full rounded border border-foreground/30 bg-background px-2 py-1" value={thresholds.cheap} onChange={(event) => setThresholds({ ...thresholds, cheap: Number(event.target.value) })} />
        </label>
        <label className="text-xs">Posted VRP % (Menthor Q or other)
          <input className="num mt-1 w-full rounded border border-foreground/30 bg-background px-2 py-1" value={postedVrp} onChange={(event) => setPostedVrp(event.target.value)} placeholder="NQ VRP" />
        </label>
        <label className="text-xs md:col-span-3">External levels JSON · VolSignals, SpotGamma, Menthor Q
          <textarea className="mt-1 h-20 w-full rounded border border-foreground/30 bg-background p-2 font-mono text-xs" value={externalText} onChange={(event) => setExternalText(event.target.value)} placeholder='[{"source":"SpotGamma","symbol":"SPX","kind":"call wall","price":7400}]' />
          {externalResult.error && <span className="mt-1 block text-muted-foreground">{externalResult.error}</span>}
        </label>
      </section>

      <TodayEvents />
      {market.isPending && <p className="text-sm text-muted-foreground">Loading Yahoo sessions and realized vol…</p>}
      {market.isError && <p className="text-sm">Market board unavailable. No estimated levels are shown.</p>}

      {GROUPS.map((group) => {
        const rows = group.ids.map((id) => byId[id]).filter((row): row is TodaySymbol => Boolean(row));
        const board = group.option ? boards[group.option] : undefined;
        const primary = rows[0];
        const date = easternDateIso(new Date());
        const morningPoints = primary ? morning.find((row) => row.date === date && row.symbol === primary.id)?.points ?? null : null;
        const band = primary && board?.nearest?.points != null && primary.last != null ? expectedMoveBand(primary.last, board.nearest.points) : null;
        const weekly = primary && board?.weekly?.points != null && primary.last != null ? expectedMoveBand(primary.last, board.weekly.points) : null;
        const iv = board?.atmIv ?? null;
        const premium = variancePremium(iv, primary?.rv20 ?? null, thresholds);
        const indexVol = group.option === "SPX" ? market.data?.vix.vix : group.option === "NDX" ? market.data?.vix.vxn : null;
        const indexPremium = variancePremium(indexVol == null ? null : indexVol / 100, primary?.rv20 ?? null, thresholds);
        return (
          <section key={group.title} className="rounded-lg border border-foreground/25 bg-card p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xs tracking-[0.2em]">{group.title}</h2>
              {board && (
                <span className="rounded border border-foreground/30 px-2 py-1 text-[0.6rem] font-bold tracking-[0.14em]">
                  {freshnessLabel(board.freshness)} · {board.regime ?? "gamma n/a"}
                </span>
              )}
            </div>
            {rows.map((symbol) => (
              <div key={symbol.id} className="mb-4 border-t border-foreground/10 pt-3">
                <div className="mb-2 flex items-baseline justify-between">
                  <h3 className="font-bold tracking-[0.12em]">{symbol.label}</h3>
                  <span className="num text-sm">{price(symbol.last)} {symbol.changePct == null ? "" : `(${symbol.changePct.toFixed(2)}%)`}</span>
                </div>
                <Level name="Prior day H / L / C" value={`${price(symbol.priorDay?.high ?? null)} / ${price(symbol.priorDay?.low ?? null)} / ${price(symbol.priorDay?.close ?? null)}`} source="Yahoo daily" at={market.data?.pulledAt ?? null} />
                <Level name="Overnight H / L" value={`${price(symbol.overnight.high)} / ${price(symbol.overnight.low)}`} source="Yahoo 1m 16:00–09:30 ET" at={market.data?.pulledAt ?? null} />
                <Level name="Call / put wall (OI, all expiries)" value={`${price(board?.callWallOi)} / ${price(board?.putWallOi)}`} source={board?.source ?? "options chain"} at={board?.asOf ?? null} />
                <Level name="Call / put wall (vol, all expiries)" value={`${price(board?.callWallVol)} / ${price(board?.putWallVol)}`} source={board?.source ?? "options chain"} at={board?.asOf ?? null} />
                <Level name="0DTE walls OI" value={zeroDte(board, "oi")} source={board?.source ?? "options chain"} at={board?.asOf ?? null} />
                <Level name="0DTE walls vol" value={zeroDte(board, "vol")} source={board?.source ?? "options chain"} at={board?.asOf ?? null} />
                <Level name="Gamma flip" value={(board?.flips ?? []).map((flip) => flip.strike.toFixed(2)).join(", ") || "—"} source="computed chain" at={board?.asOf ?? null} />
                {external.filter((level) => level.symbol === symbol.id).map((level) => (
                  <Level key={`${level.source}-${level.kind}-${level.price}`} name={`${level.source} ${level.kind}`} value={price(level.price)} source="external post" at={null} />
                ))}
                <div className="mt-2 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="text-[0.6rem] tracking-[0.12em] text-muted-foreground">
                        <th>Session</th><th>ET / PT</th><th>Status</th><th>H / L</th><th>Prior H / L</th><th>Flag</th>
                      </tr>
                    </thead>
                    <tbody>
                      {symbol.sessions.map((session) => (
                        <tr key={session.id} className="border-t border-foreground/10">
                          <td className="py-1">{session.label}{session.overlaps.length ? ` · overlaps ${session.overlaps.join(", ")}` : ""}</td>
                          <td className="num">{formatDual(session.start)}</td>
                          <td>{session.status}</td>
                          <td className="num">{price(session.high)} / {price(session.low)}</td>
                          <td className="num">{session.priorLabel} {price(session.priorHigh)} / {price(session.priorLow)}</td>
                          <td>{session.flags.join(", ") || "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <p className="mt-1 text-[0.65rem] text-muted-foreground">Session highs and lows · Yahoo 1-minute · {formatDual(market.data?.pulledAt) ?? "—"}</p>
                </div>
              </div>
            ))}
            <div className="grid gap-2 border-t border-foreground/15 pt-3 text-sm md:grid-cols-2">
              <p>Today’s expected move {band ? `${band.points.toFixed(2)} pts · +${band.upPct.toFixed(2)}% / -${band.downPct.toFixed(2)}% · ${price(band.lower)} to ${price(band.upper)}` : "—"}{morningPoints != null ? ` · morning straddle ${morningPoints.toFixed(2)}` : ""}</p>
              <p>Weekly expected move {weekly ? `${weekly.points.toFixed(2)} pts · ±${weekly.upPct.toFixed(2)}%` : "—"}</p>
              <p>ATM IV / 20-day RV {premium.ratio == null ? "—" : premium.ratio.toFixed(2)} · {premium.label ?? "not enough history"}</p>
              <p>{group.option === "NDX" ? "VXN" : group.option === "SPX" ? "VIX" : "Index vol"} / RV {indexPremium.ratio == null ? "—" : `${indexPremium.ratio.toFixed(2)} · ${indexPremium.label}`} · 10-day RV {primary?.rv10 == null ? "—" : `${(primary.rv10 * 100).toFixed(1)}%`} · Parkinson 20d {primary?.parkinson20 == null ? "—" : `${(primary.parkinson20 * 100).toFixed(1)}%`}</p>
              {(group.option === "NDX" || group.ids.includes("NQ")) && postedVrp && <p>Posted VRP {postedVrp}%</p>}
            </div>
            {primary && (
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" className="rounded border border-foreground/40 px-2 py-1 text-[0.65rem] tracking-[0.12em]" onClick={() => logClose(primary, board)}>Log close vs straddle</button>
                <button type="button" className="rounded border border-foreground/40 px-2 py-1 text-[0.65rem] tracking-[0.12em]" onClick={() => scoreLevels(primary, board)}>Score level accuracy</button>
              </div>
            )}
          </section>
        );
      })}

      <section className="rounded-lg border border-foreground/25 bg-card p-5">
        <h2 className="mb-2 text-xs tracking-[0.2em]">EXPECTED MOVE HISTORY</h2>
        {history.length === 0 && <p className="text-xs text-muted-foreground">Nothing logged yet. Log the close after the cash session.</p>}
        {history.map((row) => (
          <p key={`${row.date}-${row.symbol}`} className="num border-b border-foreground/10 py-1 text-xs">{row.date} {row.symbol} expected {row.expectedPoints.toFixed(2)} actual {row.actualRange.toFixed(2)} · {row.verdict}</p>
        ))}
        <h2 className="mb-2 mt-4 text-xs tracking-[0.2em]">LEVEL ACCURACY</h2>
        {accuracy.slice(0, 12).map((row) => (
          <p key={`${row.date}-${row.symbol}-${row.name}`} className="border-b border-foreground/10 py-1 text-xs">{row.date} {row.symbol} {row.name} · {row.source} · {row.outcome}</p>
        ))}
      </section>
    </main>
  );
}

type MorningSnap = { date: string; symbol: string; points: number };

function zeroDte(board: OptionsBoard | undefined, kind: "oi" | "vol"): string {
  const today = easternDateIso(new Date());
  const ladder = board?.ladders.find((item) => item.expiration === today);
  if (!ladder) return "—";
  return kind === "oi"
    ? `${price(ladder.callWallOi)} / ${price(ladder.putWallOi)}`
    : `${price(ladder.callWallVol)} / ${price(ladder.putWallVol)}`;
}
