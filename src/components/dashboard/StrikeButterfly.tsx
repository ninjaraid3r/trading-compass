import { useMemo, useState } from "react";
import type { ExpiryLadder, GammaFlipLevel } from "@/lib/options-chain";

type Metric = "oi" | "volume" | "gex";

function toneFor(strike: number, flips: GammaFlipLevel[]): "positive" | "negative" | null {
  if (flips.length === 0) return null;
  const sorted = [...flips].sort((a, b) => a.strike - b.strike);
  const first = sorted[0]!;
  if (strike < first.strike) return first.below;
  let tone = first.above;
  for (const flip of sorted) {
    if (strike >= flip.strike) tone = flip.above;
  }
  return tone;
}

export function StrikeButterfly({
  spot,
  ladders,
}: {
  spot: number | null;
  ladders: ExpiryLadder[];
}) {
  const [expiration, setExpiration] = useState(ladders[0]?.expiration ?? "");
  const [metric, setMetric] = useState<Metric>("oi");
  const [rangePct, setRangePct] = useState(2);
  const selected = ladders.find((ladder) => ladder.expiration === expiration) ?? ladders[0] ?? null;
  const rows = useMemo(() => {
    if (!selected || spot == null) return [];
    const band = spot * (rangePct / 100);
    return selected.rows.filter((row) => Math.abs(row.strike - spot) <= band);
  }, [selected, spot, rangePct]);
  const max = Math.max(
    1,
    ...rows.flatMap((row) =>
      metric === "oi"
        ? [row.callOi, row.putOi]
        : metric === "volume"
          ? [row.callVolume, row.putVolume]
          : [row.callGex, row.putGex],
    ),
  );
  const value = (row: (typeof rows)[number], side: "call" | "put") => {
    if (metric === "oi") return side === "call" ? row.callOi : row.putOi;
    if (metric === "volume") return side === "call" ? row.callVolume : row.putVolume;
    return side === "call" ? row.callGex : row.putGex;
  };
  const format = (amount: number) =>
    metric === "gex" ? `${(amount / 1_000_000).toFixed(2)}M` : amount.toLocaleString("en-US");
  const closest =
    rows.length === 0 || spot == null
      ? null
      : rows.reduce(
          (best, row) => (Math.abs(row.strike - spot) < Math.abs(best - spot) ? row.strike : best),
          rows[0]!.strike,
        );

  if (!selected || rows.length === 0) {
    return (
      <p className="mt-4 text-sm text-muted-foreground">
        No strike ladder for this expiry and range.
      </p>
    );
  }

  return (
    <div className="mt-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-[0.6rem] tracking-[0.2em] text-muted-foreground">
          CALLS ← STRIKE → PUTS
        </p>
        <div className="flex flex-wrap gap-1">
          {(["oi", "volume", "gex"] as const).map((item) => (
            <button
              key={item}
              type="button"
              aria-pressed={metric === item}
              onClick={() => setMetric(item)}
              className={`rounded border px-2 py-1 text-[0.65rem] font-semibold tracking-[0.12em] ${
                metric === item
                  ? "border-foreground bg-foreground text-background"
                  : "border-foreground/35"
              }`}
            >
              {item === "oi" ? "OPEN INTEREST" : item === "volume" ? "VOLUME" : "GEX"}
            </button>
          ))}
          {[1, 2, 5].map((pct) => (
            <button
              key={pct}
              type="button"
              aria-pressed={rangePct === pct}
              onClick={() => setRangePct(pct)}
              className={`rounded border px-2 py-1 text-[0.65rem] font-semibold ${
                rangePct === pct
                  ? "border-foreground bg-foreground text-background"
                  : "border-foreground/35"
              }`}
            >
              ±{pct}%
            </button>
          ))}
        </div>
      </div>
      <label className="mb-3 flex items-center gap-2 text-[0.65rem] tracking-[0.14em] text-muted-foreground">
        EXPIRY
        <select
          value={selected.expiration}
          onChange={(event) => setExpiration(event.target.value)}
          className="rounded border border-foreground/40 bg-background px-2 py-1 text-foreground"
        >
          {ladders.map((ladder) => (
            <option key={ladder.expiration} value={ladder.expiration}>
              {ladder.expiration}
            </option>
          ))}
        </select>
      </label>
      <div className="mb-3 grid gap-2 text-[0.65rem] sm:grid-cols-2">
        <p>
          Call Wall (OI) {selected.callWallOi ?? "—"} · Put Wall (OI) {selected.putWallOi ?? "—"} · this expiry
        </p>
        <p>
          Call Wall (Vol) {selected.callWallVol ?? "—"} · Put Wall (Vol) {selected.putWallVol ?? "—"} · this expiry
        </p>
        <p>
          Top call volume:{" "}
          {selected.topCallVolume.map((row) => `${row.strike} (${format(row.value)})`).join(", ") ||
            "—"}
        </p>
        <p>
          Top put volume:{" "}
          {selected.topPutVolume.map((row) => `${row.strike} (${format(row.value)})`).join(", ") ||
            "—"}
        </p>
      </div>
      <div className="max-h-[420px] overflow-y-auto rounded border border-foreground/15">
        {rows.map((row) => {
          const tone = toneFor(row.strike, selected.flips);
          const call = value(row, "call");
          const put = value(row, "put");
          const flipHere = selected.flips.some(
            (flip) => Math.abs(flip.strike - row.strike) <= Math.max(row.strike * 0.001, 0.5),
          );
          const wall =
            row.strike === selected.callWallOi
              ? "Call Wall (OI)"
              : row.strike === selected.putWallOi
                ? "Put Wall (OI)"
                : row.strike === selected.callWallVol
                  ? "Call Wall (Vol)"
                  : row.strike === selected.putWallVol
                    ? "Put Wall (Vol)"
                    : "";
          return (
            <div
              key={row.strike}
              className="grid grid-cols-[1fr_88px_1fr] items-center gap-1 border-b border-foreground/10 px-1 py-0.5"
              style={{
                backgroundColor:
                  tone === "positive"
                    ? "color-mix(in oklab, var(--up) 12%, transparent)"
                    : tone === "negative"
                      ? "color-mix(in oklab, var(--down) 12%, transparent)"
                      : undefined,
                outline: row.strike === closest ? "1px solid var(--foreground)" : undefined,
              }}
              title={`Strike ${row.strike} · calls ${format(call)} · puts ${format(put)}${wall ? ` · ${wall}` : ""}${flipHere ? " · gamma flip" : ""}`}
            >
              <div className="flex justify-end">
                <div
                  className="h-3 rounded-sm bg-[var(--up)]"
                  style={{ width: `${(call / max) * 100}%` }}
                />
              </div>
              <div className="num text-center text-[0.65rem]">
                {row.strike}
                {flipHere ? " · FLIP" : ""}
                {wall ? " · WALL" : ""}
              </div>
              <div className="flex justify-start">
                <div
                  className="h-3 rounded-sm bg-[var(--down)]"
                  style={{ width: `${(put / max) * 100}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>
      <p className="mt-2 text-[0.65rem] text-muted-foreground">
        Calls extend left in green. Puts extend right in red. Shading is the gamma regime around
        each zero crossing on this expiry.
        {spot != null ? ` Spot ${spot.toLocaleString("en-US", { maximumFractionDigits: 2 })}.` : ""}
        {selected.flips.length > 0
          ? ` Gamma flip ${selected.flips.map((flip) => flip.strike.toFixed(2)).join(", ")}.`
          : " No gamma flip in this ladder."}
      </p>
    </div>
  );
}
