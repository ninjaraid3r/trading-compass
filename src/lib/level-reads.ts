export type LevelOutcome = "untouched" | "respected" | "broken";

export function classifyLevel(level: number, bars: { high: number; low: number; close: number }[]): LevelOutcome {
  if (!Number.isFinite(level) || bars.length === 0) return "untouched";
  const touched = bars.some((bar) => bar.low <= level && bar.high >= level);
  if (!touched) return "untouched";
  const first = bars[0]!.close;
  const last = bars[bars.length - 1]!.close;
  if ((first < level && last > level) || (first > level && last < level)) return "broken";
  return "respected";
}

export type StrengthBadge = "tech leading" | "tech lagging" | "inline";

/** Positive spread means the tech symbol (QQQ or NDX) outperformed the broad symbol. */
export function relativeStrength(techChangePct: number | null, broadChangePct: number | null, threshold = 0.15): {
  spread: number | null;
  badge: StrengthBadge | null;
} {
  if (techChangePct == null || broadChangePct == null) return { spread: null, badge: null };
  const spread = techChangePct - broadChangePct;
  const badge: StrengthBadge = spread > threshold ? "tech leading" : spread < -threshold ? "tech lagging" : "inline";
  return { spread, badge };
}

export type ExternalSource = "VolSignals" | "SpotGamma" | "Menthor Q" | "manual";

export type ExternalLevel = {
  source: ExternalSource;
  symbol: string;
  kind: string;
  price: number;
  note: string;
};

const SOURCES = new Set<ExternalSource>(["VolSignals", "SpotGamma", "Menthor Q", "manual"]);

export function parseExternalLevels(raw: string): { levels: ExternalLevel[]; error: string | null } {
  const trimmed = raw.trim();
  if (!trimmed) return { levels: [], error: null };
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed) as unknown;
  } catch {
    return { levels: [], error: "Levels JSON could not be read." };
  }
  const rows = Array.isArray(parsed) ? parsed : [];
  const levels: ExternalLevel[] = [];
  for (const item of rows) {
    if (item == null || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    const source = row["source"];
    const symbol = typeof row["symbol"] === "string" ? row["symbol"].trim().toUpperCase() : "";
    const kind = typeof row["kind"] === "string" ? row["kind"].trim() : "";
    const price = typeof row["price"] === "number" ? row["price"] : Number(row["price"]);
    if (!SOURCES.has(source as ExternalSource) || !symbol || !kind || !Number.isFinite(price)) continue;
    levels.push({
      source: source as ExternalSource,
      symbol,
      kind,
      price,
      note: typeof row["note"] === "string" ? row["note"] : "",
    });
  }
  if (levels.length === 0) return { levels: [], error: "No usable levels in that JSON." };
  return { levels, error: null };
}
