import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { SourceBadge } from "@/components/dashboard/SourceBadge";
import { BOND_MIN_REFRESH_MS, effectiveRefreshMs } from "@/lib/feed-policy";
import { formatEastern, formatTreasuryDate } from "@/lib/format-time";
import { getLiveBondBoard } from "@/lib/market-bonds.functions";
import { formatFuturePrice } from "@/lib/treasury-curve";
import { useSettings } from "@/lib/settings";

function signedPrice(value: number): string {
  return `${value > 0 ? "+" : ""}${formatFuturePrice(value)}`;
}

export function BondsPanel() {
  const { settings } = useSettings();
  const fetchBoard = useServerFn(getLiveBondBoard);
  const every = effectiveRefreshMs(settings.refreshMs, BOND_MIN_REFRESH_MS);
  const { data, isPending, isError } = useQuery({
    queryKey: ["bond-board"],
    queryFn: () => fetchBoard(),
    staleTime: every,
    refetchInterval: settings.liveSync ? every : false,
    refetchIntervalInBackground: false,
  });
  const unavailable = isError || !data || data.status === "unavailable";
  const yieldsAsOf = formatTreasuryDate(data?.yieldsAsOf);
  const previousClose = formatTreasuryDate(data?.previousClose);
  const pricesAsOf = formatEastern(data?.pricesAsOf);

  return (
    <section className="rounded-lg border border-foreground/25 bg-card p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xs tracking-[0.3em] text-muted-foreground">BONDS VS YIELDS</h2>
        <div className="flex flex-wrap items-center gap-2">
          {data?.riskTone && (
            <span className="rounded border border-foreground px-2 py-1 text-[0.65rem] font-bold tracking-[0.2em]">
              {data.riskTone.toUpperCase()}
            </span>
          )}
          {!isPending && <SourceBadge kind={unavailable ? "unavailable" : "real"} />}
        </div>
      </div>

      {isPending && <p className="text-sm text-muted-foreground">Loading the Treasury curve…</p>}
      {!isPending && unavailable && (
        <p className="mb-4 text-sm">
          Yield feed unavailable. The Treasury par curve did not load, so no estimated yields are
          shown.
        </p>
      )}

      {data && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1.1fr_1fr]">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-foreground/30 text-[0.6rem] tracking-[0.2em] text-muted-foreground">
                <th className="pb-2">TENOR</th>
                <th className="pb-2 text-right">FUTURE</th>
                <th className="pb-2 text-right">CHG</th>
                <th className="pb-2 text-right">YIELD</th>
                <th className="pb-2 text-right">BP</th>
              </tr>
            </thead>
            <tbody className="num">
              {data.rows.map((row) => (
                <tr key={row.tenor} className="border-b border-foreground/10">
                  <td className="py-2 font-bold tracking-[0.15em]">
                    {row.tenor}
                    <span className="mt-0.5 block text-[0.6rem] font-normal tracking-normal text-muted-foreground">
                      {row.futureSymbol}
                    </span>
                  </td>
                  <td className="py-2 text-right">
                    {row.price == null ? "—" : formatFuturePrice(row.price)}
                  </td>
                  <td
                    className="py-2 text-right"
                    style={
                      row.priceChg == null
                        ? undefined
                        : { color: row.priceChg >= 0 ? "var(--session-nyam)" : "var(--tag-high)" }
                    }
                  >
                    {row.priceChg == null ? "—" : signedPrice(row.priceChg)}
                  </td>
                  <td className="py-2 text-right">
                    {row.yieldPct == null ? "—" : `${row.yieldPct.toFixed(3)}%`}
                  </td>
                  <td
                    className="py-2 text-right"
                    style={
                      row.yieldBp == null
                        ? undefined
                        : { color: row.yieldBp >= 0 ? "var(--tag-high)" : "var(--session-nyam)" }
                    }
                  >
                    {row.yieldBp == null ? "—" : `${row.yieldBp > 0 ? "+" : ""}${row.yieldBp}`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="space-y-3">
            {data.curve2s10s != null && data.curveState && (
              <div className="flex items-baseline gap-3 border-b border-foreground/20 pb-2">
                <span className="text-[0.6rem] tracking-[0.2em] text-muted-foreground">
                  2s10s CURVE
                </span>
                <span className="num text-xl font-bold">
                  {data.curve2s10s > 0 ? "+" : ""}
                  {data.curve2s10s} bp
                </span>
                <span className="text-[0.65rem] font-bold tracking-[0.2em]">
                  {data.curveState.toUpperCase()}
                </span>
              </div>
            )}
            {data.opinion && <p className="text-sm leading-relaxed">{data.opinion}</p>}
            <p className="text-xs text-muted-foreground">
              {yieldsAsOf ? `Par curve close ${yieldsAsOf}` : "Par curve close unavailable"}
              {previousClose ? ` versus ${previousClose}` : ""}.
              {pricesAsOf ? ` Futures as of ${pricesAsOf}.` : " Futures price unavailable."}
            </p>
            <p className="text-xs text-muted-foreground">{data.note}</p>
          </div>
        </div>
      )}
    </section>
  );
}
