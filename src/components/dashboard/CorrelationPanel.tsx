import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getCorrelations } from "@/lib/correlation.functions";
import { formatDual } from "@/lib/format-time";

export function CorrelationPanel() {
  const fetchRows = useServerFn(getCorrelations);
  const query = useQuery({
    queryKey: ["correlations"],
    queryFn: () => fetchRows(),
    staleTime: 30 * 60_000,
  });
  return (
    <section className="rounded-lg border border-black/15 bg-white p-4 text-black">
      <h2 className="mb-2 text-xs font-bold tracking-[0.22em]">ES AND NQ CORRELATIONS</h2>
      {query.isPending && <p className="text-sm text-black/60">Measuring the last six months…</p>}
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {(query.data?.rows ?? []).map((row) => (
          <div key={`${row.left}-${row.right}`} className="rounded-md border border-black/10 bg-[#f7f4ee] p-3">
            <p className="text-[0.65rem] tracking-[0.14em] text-black/55">
              {row.left} vs {row.right}
            </p>
            <p className="num text-xl font-semibold">{row.value == null ? "—" : row.value.toFixed(2)}</p>
            <p className="num text-[0.65rem] text-black/50">{row.samples} daily returns</p>
          </div>
        ))}
      </div>
      {query.data && (
        <p className="mt-3 text-xs text-black/60">
          {query.data.note} Pulled {formatDual(query.data.pulledAt)}.
        </p>
      )}
    </section>
  );
}
