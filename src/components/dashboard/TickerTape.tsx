import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getQuoteBoard } from "@/lib/market-quotes.functions";

export function TickerTape() {
  const fetchBoard = useServerFn(getQuoteBoard);
  const board = useQuery({
    queryKey: ["quote-board"],
    queryFn: () => fetchBoard(),
    staleTime: 20_000,
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
  });
  const quotes = board.data?.groups.flatMap((group) => group.quotes) ?? [];
  const items = quotes.length
    ? quotes
    : [{ symbol: "DESK", name: "Waiting for delayed quotes", last: null, changePct: null, change: null, volume: null }];
  const loop = [...items, ...items];
  return (
    <div className="sticky top-0 z-30 overflow-hidden border-b border-black/20 bg-[#f7f4ee] text-black">
      <div className="ticker-track flex w-max gap-8 py-1.5 text-[0.7rem] tracking-[0.08em]">
        {loop.map((quote, index) => (
          <span key={`${quote.symbol}-${index}`} className="num whitespace-nowrap">
            <strong>{quote.symbol}</strong>{" "}
            {quote.last == null ? "—" : quote.last.toLocaleString("en-US", { maximumFractionDigits: 2 })}{" "}
            <span className={quote.changePct != null && quote.changePct < 0 ? "text-[#9f1d1d]" : "text-[#1f7a3a]"}>
              {quote.changePct == null ? "" : `${quote.changePct > 0 ? "+" : ""}${quote.changePct.toFixed(2)}%`}
            </span>
            <span className="ml-2 text-[0.6rem] text-black/50">DELAYED</span>
          </span>
        ))}
      </div>
    </div>
  );
}
