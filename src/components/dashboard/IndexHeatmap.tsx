import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { basketSplit } from "@/lib/index-baskets";
import { getIndexHeatmap, type HeatCell } from "@/lib/heatmap.functions";
import { formatDual } from "@/lib/format-time";

function counts(rows: HeatCell[]) {
  return {
    up: rows.filter((row) => row.tone === "up").length,
    flat: rows.filter((row) => row.tone === "flat").length,
    down: rows.filter((row) => row.tone === "down").length,
  };
}

function boxClass(tone: HeatCell["tone"]): string {
  if (tone === "up") return "bg-[#1f7a3a] text-white";
  if (tone === "down") return "bg-[#9f1d1d] text-white";
  return "bg-[#b7b1a8] text-black";
}

function Basket({ title, rows }: { title: string; rows: HeatCell[] }) {
  const tally = counts(rows);
  return (
    <div>
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-xs font-bold tracking-[0.16em]">{title}</h3>
        <p className="num text-[0.7rem]">
          {tally.up} positive · {tally.flat} neutral · {tally.down} negative · {rows.length} names
        </p>
      </div>
      <div className="flex flex-wrap gap-1">
        {rows.map((row) => {
          const span = row.weight >= 3 ? "min-w-[7.5rem] px-2 py-2 text-sm" : row.weight >= 1 ? "min-w-[5.5rem] px-1.5 py-1.5 text-xs" : "min-w-[4.2rem] px-1 py-1 text-[0.65rem]";
          return (
            <div key={row.symbol} className={`rounded ${boxClass(row.tone)} ${span}`} title={`${row.name} · ${row.weight.toFixed(2)}%`}>
              <p className="font-bold">{row.symbol}</p>
              <p className="num">{row.last == null ? "—" : row.last.toFixed(2)}</p>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function IndexHeatmap() {
  const fetchMap = useServerFn(getIndexHeatmap);
  const query = useQuery({
    queryKey: ["index-heatmap"],
    queryFn: () => fetchMap(),
    staleTime: 30_000,
    refetchInterval: 60_000,
    refetchIntervalInBackground: false,
  });
  const split = query.data ? basketSplit(query.data.es, query.data.nq) : null;
  return (
    <section className="rounded-lg border border-black/15 bg-white p-4 text-black">
      <h2 className="mb-1 text-xs font-bold tracking-[0.22em]">ES AND NQ HEATMAP</h2>
      <p className="mb-3 text-xs text-black/60">
        Boxes are delayed last quotes. Green is up on the day, red is down, grey is little changed or
        missing. Larger boxes are the heavier index weights. ES uses the S&P 500 basket and NQ uses the
        Nasdaq-100 basket, from holdings as of {query.data?.asOf ?? "the saved file"}.
      </p>
      {query.isPending && <p className="text-sm text-black/60">Loading basket quotes…</p>}
      {query.data && split && (
        <div className="grid gap-4 lg:grid-cols-[1fr_14rem_1fr]">
          <Basket title="ES · S&P 500" rows={query.data.es} />
          <div className="rounded-md border border-black/10 bg-[#f7f4ee] p-3 text-xs">
            <p className="font-bold tracking-[0.12em]">IN BOTH</p>
            <p className="num mb-2">{split.shared.length}</p>
            <p className="text-black/70">{split.shared.slice(0, 24).join(" · ")}</p>
            <p className="mt-3 font-bold tracking-[0.12em]">ES ONLY</p>
            <p className="num mb-1">{split.esOnly.length}</p>
            <p className="text-black/70">{split.esOnly.slice(0, 18).join(" · ")}</p>
            <p className="mt-3 font-bold tracking-[0.12em]">NQ ONLY</p>
            <p className="num mb-1">{split.nqOnly.length}</p>
            <p className="text-black/70">{split.nqOnly.join(" · ")}</p>
          </div>
          <Basket title="NQ · NASDAQ 100" rows={query.data.nq} />
        </div>
      )}
      {query.data && (
        <p className="mt-3 text-[0.65rem] text-black/50">
          {query.data.source}. Quotes pulled {formatDual(query.data.pulledAt)}. Delayed, not live.
        </p>
      )}
    </section>
  );
}
