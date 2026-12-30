import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { DeskNav } from "@/components/dashboard/DeskNav";
import { SessionRail } from "@/components/dashboard/SessionRail";
import { easternDateIso } from "@/lib/eastern-time";
import { getTradingDesk } from "@/lib/alpaca-trading.functions";
import { getTodayMarket } from "@/lib/today-market.functions";
import { formatDual } from "@/lib/format-time";
import {
  blankTrade,
  journalToCsv,
  journalToMarkdown,
  markedPnl,
  parseJournalCsv,
  parseJournalJson,
  tradeMonthKey,
  pnlPercent,
  rMultiple,
  type JournalNotes,
  type JournalTrade,
} from "@/lib/journal";

function useLocal<T>(key: string, initial: T) {
  const [value, setValue] = useState(initial);
  useEffect(() => {
    try {
      const raw = localStorage.getItem(key);
      if (raw) setValue(JSON.parse(raw) as T);
    } catch {
      /* ignore malformed storage */
    }
  }, [key]);
  const save = (next: T) => {
    setValue(next);
    localStorage.setItem(key, JSON.stringify(next));
  };
  return [value, save] as const;
}

function px(value: number | null): string {
  return value == null ? "—" : value.toLocaleString("en-US", { maximumFractionDigits: 2 });
}

function download(filename: string, contents: string, type: string) {
  const url = URL.createObjectURL(new Blob([contents], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function JournalDesk() {
  const [trades, setTrades] = useLocal<JournalTrade[]>("tj-journal", []);
  const [notes, setNotes] = useLocal<JournalNotes>("tj-journal-notes", { learned: "", ideas: "" });
  const [draft, setDraft] = useState<JournalTrade>(blankTrade());
  const [importText, setImportText] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const todayIso = easternDateIso(new Date());
  const [view, setView] = useState({ year: Number(todayIso.slice(0, 4)), month: Number(todayIso.slice(5, 7)) });
  const monthPrefix = `${view.year}-${String(view.month).padStart(2, "0")}`;
  const viewingCurrentMonth = monthPrefix === todayIso.slice(0, 7);
  const visibleTrades = trades.filter((trade) => {
    const key = tradeMonthKey(trade.date);
    if (key) return key === monthPrefix;
    if (!trade.date.trim()) return viewingCurrentMonth;
    return true;
  });
  const shiftMonth = (delta: number) => {
    setView((current) => {
      const next = current.month + delta;
      if (next < 1) return { year: current.year - 1, month: 12 };
      if (next > 12) return { year: current.year + 1, month: 1 };
      return { year: current.year, month: next };
    });
  };
  const fetchDesk = useServerFn(getTradingDesk);
  const desk = useQuery({ queryKey: ["trading-desk"], queryFn: () => fetchDesk(), staleTime: 30_000 });
  const fetchMarket = useServerFn(getTodayMarket);
  const market = useQuery({ queryKey: ["today-market"], queryFn: () => fetchMarket(), staleTime: 60_000 });
  const marks = useMemo(() => {
    const map = new Map<string, number>();
    for (const position of desk.data?.positions ?? []) {
      if (position.currentPrice != null) map.set(position.symbol, position.currentPrice);
    }
    return map;
  }, [desk.data]);
  const total = visibleTrades.reduce((sum, trade) => {
    const key = tradeMonthKey(trade.date);
    if (!key && trade.date.trim()) return sum;
    return sum + (markedPnl(trade, marks.get(trade.symbol) ?? null) ?? 0);
  }, 0);

  function add() {
    if (!draft.symbol.trim()) {
      setMessage("A symbol is required.");
      return;
    }
    const date = draft.date.trim() || todayIso;
    const month = tradeMonthKey(date);
    setTrades([{ ...draft, date, id: `trade-${Date.now()}`, symbol: draft.symbol.toUpperCase() }, ...trades]);
    if (month) setView({ year: Number(month.slice(0, 4)), month: Number(month.slice(5, 7)) });
    setDraft(blankTrade());
    setMessage(null);
  }

  function importRows() {
    const parsed = importText.trim().startsWith("[") ? parseJournalJson(importText) : parseJournalCsv(importText);
    if (parsed.error) {
      setMessage(parsed.error);
      return;
    }
    setTrades([...parsed.trades, ...trades]);
    setImportText("");
    setMessage(`Imported ${parsed.trades.length} trades.`);
  }

  function importAlpaca() {
    const rows: JournalTrade[] = (desk.data?.history ?? []).map((order, index) => ({
      ...blankTrade(),
      id: order.id || `alpaca-${index}`,
      date:
        order.submittedAt && !Number.isNaN(new Date(order.submittedAt).getTime())
          ? easternDateIso(new Date(order.submittedAt))
          : "",
      agent: "Alpaca paper",
      symbol: order.symbol,
      structure: order.type,
      entryTime: order.submittedAt ?? "",
      entryPrice: order.filledAvgPrice ? Number(order.filledAvgPrice) : order.limitPrice ? Number(order.limitPrice) : null,
      qty: Number(order.filledQty || order.qty) || 1,
      multiplier: order.symbol.length > 10 ? 100 : 1,
      side: order.side === "sell" ? "short" : "long",
      status: order.status === "filled" ? "closed" : "open",
      trigger: "Alpaca fill",
    }));
    if (rows.length === 0) {
      setMessage(desk.data?.error ?? "No Alpaca history to import.");
      return;
    }
    setTrades([...rows, ...trades]);
    setMessage(`Imported ${rows.length} Alpaca rows.`);
  }

  const field = "rounded border border-foreground/30 bg-background px-2 py-1 text-xs";

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      <SessionRail />
      <main className="mx-auto min-h-screen w-full max-w-[1500px] space-y-6 px-4 py-8 sm:px-8">
      <header className="flex flex-wrap items-end justify-between gap-3 border-b-2 border-black pb-4">
        <div>
          <h1 className="text-2xl font-bold tracking-[0.2em]">JOURNAL</h1>
          <div className="mt-2 flex items-center gap-2">
            <button type="button" aria-label="Previous month" className="rounded border-2 border-black bg-white p-1" onClick={() => shiftMonth(-1)}>
              <ChevronLeft className="h-4 w-4" />
            </button>
            <p className="text-xs font-bold tracking-[0.16em]">
              {new Date(Date.UTC(view.year, view.month - 1, 1)).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" }).toUpperCase()}
            </p>
            <button type="button" aria-label="Next month" className="rounded border-2 border-black bg-white p-1" onClick={() => shiftMonth(1)}>
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
          <p className="num mt-1 text-sm">Running P&L {total.toFixed(2)}</p>
        </div>
        <DeskNav />
      </header>
      <section className="rounded-lg border border-foreground/25 bg-card p-5">
        <h2 className="mb-3 text-xs tracking-[0.2em]">ADD A TRADE</h2>
        <div className="grid gap-2 md:grid-cols-4">
          {([
            ["date", "date"],
            ["agent", "text"],
            ["symbol", "text"],
            ["structure", "text"],
            ["legs", "text"],
            ["expiry", "text"],
            ["entryTime", "text"],
            ["exitTime", "text"],
            ["trigger", "text"],
          ] as const).map(([key, type]) => (
            <label key={key} className="text-[0.65rem] uppercase tracking-[0.08em] text-muted-foreground">
              {key}
              <input className={`${field} mt-1 w-full text-foreground`} type={type} value={String(draft[key] ?? "")} onChange={(event) => setDraft({ ...draft, [key]: event.target.value })} />
            </label>
          ))}
          <label className="text-[0.65rem] uppercase text-muted-foreground">Entry
            <input className={`${field} num mt-1 w-full`} value={draft.entryPrice ?? ""} onChange={(event) => setDraft({ ...draft, entryPrice: event.target.value === "" ? null : Number(event.target.value) })} />
          </label>
          <label className="text-[0.65rem] uppercase text-muted-foreground">Exit
            <input className={`${field} num mt-1 w-full`} value={draft.exitPrice ?? ""} onChange={(event) => setDraft({ ...draft, exitPrice: event.target.value === "" ? null : Number(event.target.value) })} />
          </label>
          <label className="text-[0.65rem] uppercase text-muted-foreground">Qty
            <input className={`${field} num mt-1 w-full`} value={draft.qty} onChange={(event) => setDraft({ ...draft, qty: Number(event.target.value) })} />
          </label>
          <label className="text-[0.65rem] uppercase text-muted-foreground">Max risk
            <input className={`${field} num mt-1 w-full`} value={draft.maxRisk ?? ""} onChange={(event) => setDraft({ ...draft, maxRisk: event.target.value === "" ? null : Number(event.target.value) })} />
          </label>
          <label className="text-[0.65rem] uppercase text-muted-foreground">Credit / debit
            <input className={`${field} num mt-1 w-full`} value={draft.creditDebit ?? ""} onChange={(event) => setDraft({ ...draft, creditDebit: event.target.value === "" ? null : Number(event.target.value) })} />
          </label>
          <label className="text-[0.65rem] uppercase text-muted-foreground">Side
            <select className={`${field} mt-1 w-full`} value={draft.side} onChange={(event) => setDraft({ ...draft, side: event.target.value as JournalTrade["side"] })}>
              <option value="long">long</option>
              <option value="short">short</option>
            </select>
          </label>
          <label className="text-[0.65rem] uppercase text-muted-foreground">Status
            <select className={`${field} mt-1 w-full`} value={draft.status} onChange={(event) => setDraft({ ...draft, status: event.target.value as JournalTrade["status"] })}>
              <option value="open">open</option>
              <option value="closed">closed</option>
              <option value="expired">expired</option>
            </select>
          </label>
        </div>
        <label className="mt-2 block text-[0.65rem] uppercase text-muted-foreground">Notes
          <input className={`${field} mt-1 w-full`} value={draft.notes} onChange={(event) => setDraft({ ...draft, notes: event.target.value })} />
        </label>
        <button type="button" className="mt-3 rounded border border-foreground px-3 py-1 text-[0.7rem] tracking-[0.14em]" onClick={add}>Add trade</button>
      </section>
      <section className="rounded-lg border border-foreground/25 bg-card p-5">
        <h2 className="mb-2 text-xs tracking-[0.2em]">IMPORT</h2>
        <textarea className="h-24 w-full rounded border border-foreground/30 bg-background p-2 font-mono text-xs" value={importText} onChange={(event) => setImportText(event.target.value)} placeholder="CSV with a header, or a JSON array" />
        <div className="mt-2 flex flex-wrap gap-2">
          <button type="button" className="rounded border border-foreground/40 px-2 py-1 text-[0.65rem]" onClick={importRows}>Import CSV / JSON</button>
          <button type="button" className="rounded border border-foreground/40 px-2 py-1 text-[0.65rem]" onClick={importAlpaca}>Import Alpaca paper fills</button>
        </div>
        {message && <p className="mt-2 text-sm">{message}</p>}
        {desk.data?.error && <p className="mt-2 text-xs text-muted-foreground">{desk.data.error}</p>}
      </section>
      <section className="overflow-x-auto rounded-lg border border-foreground/25 bg-card p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xs tracking-[0.2em]">END OF DAY RECAP · {visibleTrades.length} TRADES · {total.toFixed(2)}</h2>
          <div className="flex gap-2">
            <button type="button" className="rounded border border-foreground/40 px-2 py-1 text-[0.65rem]" onClick={() => download("journal.csv", journalToCsv(trades), "text/csv")}>Export CSV</button>
            <button type="button" className="rounded border border-foreground/40 px-2 py-1 text-[0.65rem]" onClick={() => download("recap.md", journalToMarkdown(trades, notes, ["Session highs and lows live on the Today page."]), "text/markdown")}>Export Markdown</button>
          </div>
        </div>
        <table className="w-full min-w-[960px] text-left text-xs">
          <thead>
            <tr className="text-[0.6rem] tracking-[0.1em] text-muted-foreground">
              <th>Date</th><th>Agent</th><th>Symbol</th><th>Structure</th><th>Legs</th><th>Expiry</th><th>Entry</th><th>Exit</th><th>Qty</th><th>Credit</th><th>P&L</th><th>%</th><th>R</th><th>Status</th><th>Trigger</th>
            </tr>
          </thead>
          <tbody>
            {visibleTrades.map((trade) => {
              const pnl = markedPnl(trade, marks.get(trade.symbol) ?? null);
              return (
                <tr key={trade.id} className="border-t border-foreground/10">
                  <td className="py-1">{trade.date}</td>
                  <td>{trade.agent}</td>
                  <td>{trade.symbol}</td>
                  <td>{trade.structure}</td>
                  <td>{trade.legs}</td>
                  <td>{trade.expiry}</td>
                  <td className="num">{trade.entryTime} {trade.entryPrice ?? ""}</td>
                  <td className="num">{trade.exitTime} {trade.exitPrice ?? ""}</td>
                  <td className="num">{trade.qty}</td>
                  <td className="num">{trade.creditDebit ?? "—"}</td>
                  <td className="num">{pnl == null ? "—" : pnl.toFixed(2)}</td>
                  <td className="num">{pnlPercent(pnl, trade.maxRisk)?.toFixed(1) ?? "—"}</td>
                  <td className="num">{rMultiple(pnl, trade.maxRisk)?.toFixed(2) ?? "—"}</td>
                  <td>{trade.status}</td>
                  <td>{trade.trigger}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <h3 className="mb-2 mt-5 text-[0.65rem] tracking-[0.14em] text-muted-foreground">SESSION HIGHS AND LOWS · {market.data ? formatDual(market.data.pulledAt) : "loading"}</h3>
        <table className="mb-4 w-full text-left text-xs">
          <thead>
            <tr className="text-[0.6rem] tracking-[0.1em] text-muted-foreground">
              <th>Symbol</th><th>Session</th><th>ET / PT</th><th>H / L</th><th>Overlaps</th>
            </tr>
          </thead>
          <tbody>
            {(market.data?.symbols ?? []).flatMap((symbol) => symbol.sessions.filter((session) => session.status !== "upcoming").map((session) => (
              <tr key={`${symbol.id}-${session.id}`} className="border-t border-foreground/10">
                <td className="py-1">{symbol.label}</td>
                <td>{session.label}</td>
                <td className="num">{formatDual(session.start)}</td>
                <td className="num">{px(session.high)} / {px(session.low)}</td>
                <td>{session.overlaps.join(", ") || "—"}</td>
              </tr>
            )))}
          </tbody>
        </table>
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          <label className="text-xs">3 things learned
            <textarea className="mt-1 h-24 w-full rounded border border-foreground/30 bg-background p-2" value={notes.learned} onChange={(event) => setNotes({ ...notes, learned: event.target.value })} />
          </label>
          <label className="text-xs">3 ideas
            <textarea className="mt-1 h-24 w-full rounded border border-foreground/30 bg-background p-2" value={notes.ideas} onChange={(event) => setNotes({ ...notes, ideas: event.target.value })} />
          </label>
        </div>
      </section>
    </main>
    </div>
  );
}
