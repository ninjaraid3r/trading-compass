import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { SourceBadge } from "@/components/dashboard/SourceBadge";
import { effectiveRefreshMs } from "@/lib/feed-policy";
import { formatEastern } from "@/lib/format-time";
import { getQuoteBoard } from "@/lib/market-quotes.functions";
import { formatQuotePrice, formatVolume, type Quote } from "@/lib/quote-board";
import { useSettings } from "@/lib/settings";

function QuoteRow({ q }: { q: Quote }) {
  const up = (q.changePct ?? 0) >= 0;
  const priced = q.last != null && q.changePct != null;
  return (
    <div className="flex items-center justify-between gap-3 border-b border-foreground/10 py-1.5 last:border-b-0">
      <div className="flex min-w-0 flex-col">
        <span className="text-xs font-semibold tracking-wider">{q.symbol}</span>
        <span className="truncate text-[0.65rem] text-muted-foreground">{q.name}</span>
      </div>
      <div className="flex flex-col items-end">
        <span className="num text-sm font-medium">
          {q.last == null ? "—" : formatQuotePrice(q.last)}
        </span>
        <span
          className="num text-[0.65rem]"
          style={priced ? { color: up ? "var(--up)" : "var(--down)" } : undefined}
        >
          {q.changePct == null ? "—" : `${up ? "+" : ""}${q.changePct.toFixed(2)}%`}
          {" · "}
          {formatVolume(q.volume)}
        </span>
      </div>
    </div>
  );
}

export function QuoteBoard() {
  const { settings } = useSettings();
  const fetchBoard = useServerFn(getQuoteBoard);
  const every = effectiveRefreshMs(settings.refreshMs);
  const { data, isPending, isError } = useQuery({
    queryKey: ["quote-board"],
    queryFn: () => fetchBoard(),
    staleTime: every,
    refetchInterval: settings.liveSync ? every : false,
    refetchIntervalInBackground: false,
  });
  const unavailable = isError || data?.status === "unavailable";
  const asOf = formatEastern(data?.asOf);

  return (
    <section className="rounded-lg border border-foreground/25 bg-card p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xs tracking-[0.3em] text-muted-foreground">
          MARKET QUOTES · TOTAL VOLUME TODAY
        </h2>
        <div className="flex items-center gap-3">
          {asOf && <span className="num text-[0.65rem] text-muted-foreground">{asOf}</span>}
          {!isPending && <SourceBadge kind={unavailable ? "unavailable" : "real"} />}
        </div>
      </div>
      {isPending && <p className="text-sm text-muted-foreground">Loading quotes…</p>}
      {unavailable && (
        <p className="mb-4 text-sm">
          Quote feed unavailable. Yahoo did not return prices, so this board stays blank instead of
          showing estimates.
        </p>
      )}
      {data && (
        <div className="grid grid-cols-1 gap-x-8 gap-y-6 sm:grid-cols-2 xl:grid-cols-4">
          {data.groups.map((group) => (
            <div key={group.title}>
              <h3 className="mb-2 border-b-2 border-foreground pb-1 text-[0.7rem] font-bold tracking-[0.18em]">
                {group.title.toUpperCase()}
              </h3>
              {group.quotes.map((quote) => (
                <QuoteRow key={quote.symbol} q={quote} />
              ))}
            </div>
          ))}
        </div>
      )}
      {data?.note && (
        <p className="mt-4 border-t border-foreground/15 pt-3 text-[0.65rem] text-muted-foreground">
          {data.note}
        </p>
      )}
    </section>
  );
}
