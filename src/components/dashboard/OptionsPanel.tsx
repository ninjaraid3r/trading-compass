import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { SourceBadge } from "@/components/dashboard/SourceBadge";
import { effectiveRefreshMs, OPTIONS_MIN_REFRESH_MS } from "@/lib/feed-policy";
import { formatEastern } from "@/lib/format-time";
import { getOptionsBoard } from "@/lib/market-options.functions";
import {
  OPTION_SYMBOLS,
  freshnessLabel,
  type MoveEstimate,
  type OptionSymbol,
} from "@/lib/options-chain";
import { StrikeButterfly } from "@/components/dashboard/StrikeButterfly";
import { useSettings } from "@/lib/settings";

function Stat({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <div className="rounded-md border border-foreground/20 p-3">
      <p className="text-[0.6rem] tracking-[0.2em] text-muted-foreground">{label}</p>
      <p className="num mt-1 text-lg font-semibold" style={color ? { color } : undefined}>
        {value}
      </p>
    </div>
  );
}

function moveLabel(move: MoveEstimate | null): string {
  if (!move || move.percent == null) return "—";
  const via =
    move.method === "straddle"
      ? "straddle"
      : move.method === "theo"
        ? "theo"
        : move.method === "iv"
          ? "IV"
          : "";
  return `±${move.percent.toFixed(2)}%${via ? ` · ${via}` : ""}`;
}

export function OptionsPanel() {
  const { settings } = useSettings();
  const [symbol, setSymbol] = useState<OptionSymbol>("SPX");
  const fetchBoard = useServerFn(getOptionsBoard);
  const every = effectiveRefreshMs(settings.refreshMs, OPTIONS_MIN_REFRESH_MS);
  const { data, isPending, isError } = useQuery({
    queryKey: ["options-board", symbol],
    queryFn: () => fetchBoard({ data: { symbol } }),
    staleTime: every,
    refetchInterval: settings.liveSync ? every : false,
    refetchIntervalInBackground: false,
  });
  const unavailable = isError || data?.status === "unavailable";

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-xs tracking-[0.3em] text-muted-foreground">OPTIONS ANALYTICS</h3>
        <div className="flex flex-wrap items-center gap-2">
          {data?.asOf && (
            <span className="num text-[0.65rem] text-muted-foreground">
              {formatEastern(data.asOf)}
            </span>
          )}
          {!isPending && unavailable && <SourceBadge kind="unavailable" />}
          {data && !unavailable && (
            <span
              className={`rounded border px-2 py-1 text-[0.6rem] font-bold tracking-[0.16em] ${
                data.freshness === "realtime"
                  ? "border-[var(--session-nyam)] text-[var(--session-nyam)]"
                  : "border-foreground/40 text-muted-foreground"
              }`}
            >
              {freshnessLabel(data.freshness)}
            </span>
          )}
        </div>
      </div>
      <div className="mb-3 flex gap-1">
        {OPTION_SYMBOLS.map((item) => (
          <button
            key={item}
            type="button"
            onClick={() => setSymbol(item)}
            aria-pressed={symbol === item}
            className={`flex-1 rounded border px-2 py-1 text-[0.65rem] font-semibold tracking-[0.15em] ${
              symbol === item
                ? "border-foreground bg-foreground text-background"
                : "border-foreground/40 text-foreground hover:bg-foreground/10"
            }`}
          >
            {item}
          </button>
        ))}
      </div>
      {isPending && <p className="text-sm text-muted-foreground">Loading the options chain…</p>}
      {unavailable && !isPending && (
        <p className="mb-3 text-sm">
          Options feed unavailable for {symbol}. No estimated greeks or walls are shown.
        </p>
      )}
      {data?.status === "ok" && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat
              label="SPOT"
              value={
                data.spot == null
                  ? "—"
                  : data.spot.toLocaleString("en-US", { maximumFractionDigits: 2 })
              }
            />
            <Stat
              label="ATM IV"
              value={data.atmIv == null ? "—" : `${(data.atmIv * 100).toFixed(1)}%`}
            />
            <Stat
              label="NET GEX"
              value={
                data.netGexMillions == null
                  ? "—"
                  : `${data.netGexMillions > 0 ? "+" : ""}${data.netGexMillions.toFixed(1)}M`
              }
              color={data.regime === "Positive gamma" ? "var(--up)" : "var(--down)"}
            />
            <Stat
              label="REGIME"
              value={data.regime?.toUpperCase() ?? "—"}
              color={data.regime === "Positive gamma" ? "var(--up)" : "var(--down)"}
            />
            <Stat
              label="CALL WALL (OI)"
              value={data.callWallOi == null ? "—" : data.callWallOi.toLocaleString("en-US")}
            />
            <Stat
              label="PUT WALL (OI)"
              value={data.putWallOi == null ? "—" : data.putWallOi.toLocaleString("en-US")}
            />
            <Stat
              label="CALL WALL (VOL)"
              value={data.callWallVol == null ? "—" : data.callWallVol.toLocaleString("en-US")}
            />
            <Stat
              label="PUT WALL (VOL)"
              value={data.putWallVol == null ? "—" : data.putWallVol.toLocaleString("en-US")}
            />
            <Stat
              label="GAMMA FLIP"
              value={data.gammaFlip == null ? "—" : data.gammaFlip.toLocaleString("en-US")}
            />
            <Stat label="P/C OI" value={data.putCallOi == null ? "—" : data.putCallOi.toFixed(2)} />
            <Stat
              label="P/C VOLUME"
              value={data.putCallVolume == null ? "—" : data.putCallVolume.toFixed(2)}
            />
            <Stat
              label={data.nearest?.label === "0DTE" ? "EXPECTED MOVE 0DTE" : "EXPECTED MOVE NEXT"}
              value={moveLabel(data.nearest)}
            />
            <Stat label="EXPECTED MOVE WEEKLY" value={moveLabel(data.weekly)} />
          </div>
          <StrikeButterfly spot={data.spot} ladders={data.ladders} />
        </>
      )}
      <p className="mt-3 text-[0.65rem] text-muted-foreground">
        {data?.note ??
          "IV rank is not shown. A rank needs stored daily IV, and this desk does not invent one."}
      </p>
    </div>
  );
}
