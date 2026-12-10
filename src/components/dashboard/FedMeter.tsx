import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { SourceBadge } from "@/components/dashboard/SourceBadge";
import { BOND_MIN_REFRESH_MS, effectiveRefreshMs } from "@/lib/feed-policy";
import { monthLabel, type MeetingLean } from "@/lib/fed-funds";
import { getFedFunds } from "@/lib/fed-funds.functions";
import { formatDual } from "@/lib/format-time";
import { useSettings } from "@/lib/settings";

const MANUAL_KEY = "tj-fed-manual";

function useManualRead() {
  const [lean, setLean] = useState("");
  const [note, setNote] = useState("");
  useEffect(() => {
    try {
      const raw = localStorage.getItem(MANUAL_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as { lean?: string; note?: string };
      if (typeof parsed.lean === "string") setLean(parsed.lean);
      if (typeof parsed.note === "string") setNote(parsed.note);
    } catch {
      /* ignore malformed storage */
    }
  }, []);
  const save = (nextLean: string, nextNote: string) => {
    setLean(nextLean);
    setNote(nextNote);
    localStorage.setItem(MANUAL_KEY, JSON.stringify({ lean: nextLean, note: nextNote }));
  };
  return { lean, note, save };
}

function rate(value: number): string {
  return `${value.toFixed(3)}%`;
}

function LeanCopy({ lean }: { lean: MeetingLean }) {
  const share = lean.stepShare == null ? "larger than one 25 bp step" : `${Math.abs(lean.stepShare * 100).toFixed(0)}% of one 25 bp step`;
  return (
    <div className="space-y-2">
      <div className="flex items-baseline gap-3">
        <span className="text-2xl font-bold tracking-[0.15em]">{lean.lean.toUpperCase()}</span>
        <span className="num text-sm text-muted-foreground">{lean.moveBps > 0 ? "+" : ""}{lean.moveBps.toFixed(1)} bp</span>
      </div>
      <p className="text-sm leading-relaxed">
        Next meeting {lean.meetingLabel}. {lean.meetingSymbol} prices {rate(lean.meetingMonthRate)} for the whole month. Splitting off the {lean.daysAfter} days after the announcement, with {lean.postSymbol} at {rate(lean.afterRate)}, puts the rate at {rate(lean.beforeRate)} beforehand. That is a {lean.lean} lean, {share}.
      </p>
    </div>
  );
}

export function FedMeter() {
  const { settings } = useSettings();
  const fetchFunds = useServerFn(getFedFunds);
  const every = effectiveRefreshMs(settings.refreshMs, BOND_MIN_REFRESH_MS);
  const board = useQuery({
    queryKey: ["fed-funds"],
    queryFn: () => fetchFunds(),
    staleTime: every,
    refetchInterval: settings.liveSync ? every : false,
    refetchIntervalInBackground: false,
  });
  const manual = useManualRead();
  const reading = board.data?.status === "ok" ? board.data.reading : null;
  const lean = reading?.lean ?? null;
  const unavailable = board.isError || board.data?.status === "unavailable";
  const score = lean?.score ?? 0;
  const quotedAt = reading?.quotedAt ? formatDual(reading.quotedAt) : board.data ? formatDual(board.data.pulledAt) : null;

  return (
    <section className="rounded-lg border border-foreground/25 bg-card p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xs tracking-[0.3em] text-muted-foreground">FED METER · FUNDS FUTURES</h2>
        {!board.isPending && <SourceBadge kind={unavailable ? "unavailable" : "derived"} />}
      </div>
      <p className="mb-4 text-xs text-muted-foreground">
        {board.data?.source ?? "CME 30-day Fed funds futures"}{quotedAt ? ` · ${quotedAt}` : ""}. The quote is 100 minus the month’s average effective rate. The meeting lean is that identity, not a CME FedWatch print.
      </p>

      {board.isPending && <p className="text-sm text-muted-foreground">Loading the Fed funds strip…</p>}
      {unavailable && <p className="text-sm">Fed funds futures are unavailable. No rate path is estimated.</p>}

      {reading && (
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-[220px_1fr] sm:items-center">
          <div className="mx-auto w-full max-w-[220px]">
            <svg viewBox="0 0 200 116" className="w-full" role="img" aria-label={lean ? `Next meeting ${lean.lean}` : "No next-meeting lean"}>
              <defs>
                <linearGradient id="fedArc" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" stopColor="var(--session-london)" />
                  <stop offset="50%" stopColor="var(--tag-medium)" />
                  <stop offset="100%" stopColor="var(--tag-high)" />
                </linearGradient>
              </defs>
              <path d="M 12 100 A 88 88 0 0 1 188 100" fill="none" stroke="url(#fedArc)" strokeWidth="16" strokeLinecap="round" />
              <g transform={`rotate(${(score / 100) * 90} 100 100)`}>
                <line x1="100" y1="100" x2="100" y2="26" stroke="var(--foreground)" strokeWidth="4" strokeLinecap="round" />
              </g>
              <circle cx="100" cy="100" r="7" fill="var(--foreground)" />
            </svg>
            <div className="flex justify-between text-[0.6rem] font-bold tracking-[0.2em] text-muted-foreground">
              <span>CUT</span>
              <span>HOLD</span>
              <span>HIKE</span>
            </div>
          </div>
          <div className="space-y-3">
            {lean ? <LeanCopy lean={lean} /> : <p className="text-sm">The strip is in, and the next meeting does not have a clean month on either side, so there is no meeting lean.</p>}
            <div className="overflow-x-auto border-t border-foreground/20 pt-3">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="text-[0.6rem] tracking-[0.12em] text-muted-foreground">
                    <th>Month</th><th>Contract</th><th>Price</th><th>Implied rate</th>
                  </tr>
                </thead>
                <tbody>
                  {reading.contracts.map((item) => (
                    <tr key={item.symbol} className="border-t border-foreground/10">
                      <td className="py-1">{monthLabel(item.year, item.month)}</td>
                      <td className="num">{item.symbol}</td>
                      <td className="num">{item.price.toFixed(3)}</td>
                      <td className="num">{rate(item.impliedRate)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      <div className="mt-4 border-t border-foreground/20 pt-3">
        <div className="mb-2 flex items-center gap-2">
          <p className="text-[0.65rem] tracking-[0.16em] text-muted-foreground">MANUAL READ</p>
          <SourceBadge kind="manual" />
        </div>
        <div className="grid gap-2 sm:grid-cols-[180px_1fr]">
          <select
            className="rounded border border-foreground/30 bg-background px-2 py-1 text-xs"
            value={manual.lean}
            onChange={(event) => manual.save(event.target.value, manual.note)}
            aria-label="Manual hawkish or dovish read"
          >
            <option value="">No manual read</option>
            <option value="dovish">Dovish</option>
            <option value="neutral">Neutral</option>
            <option value="hawkish">Hawkish</option>
          </select>
          <input
            className="rounded border border-foreground/30 bg-background px-2 py-1 text-xs"
            value={manual.note}
            placeholder="Note stored in this browser"
            onChange={(event) => manual.save(manual.lean, event.target.value)}
          />
        </div>
      </div>
    </section>
  );
}
