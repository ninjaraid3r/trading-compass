export const WATCHED_ACCOUNTS = [
  { handle: "VolSignals", name: "Dan" },
  { handle: "SpotGamma", name: "SpotGamma" },
  { handle: "MenthorQpro", name: "Menthor Q" },
] as const;

export type WatchedHandle = (typeof WATCHED_ACCOUNTS)[number]["handle"];
export type KeywordTone = "bullish" | "bearish" | "neutral";

export type ParsedPost = {
  handle: WatchedHandle;
  name: string;
  text: string;
  time: string | null;
  url: string | null;
  levels: string[];
  tone: KeywordTone;
};

const HANDLES = new Map<string, (typeof WATCHED_ACCOUNTS)[number]>(
  WATCHED_ACCOUNTS.flatMap((account) => {
    const keys = [account.handle.toLowerCase()];
    if (account.handle === "MenthorQpro") keys.push("menthorq");
    return keys.map((key) => [key, account] as const);
  }),
);

const TICKER = "SPX|ES|NQ|NDX|RUT|RTY|YM|SPY|QQQ|IWM|VIX|DXY";
const TICKER_LEVEL = new RegExp(`\\b(${TICKER})\\b\\s*[:@]?\\s*(\\d{1,2},\\d{3}(?:\\.\\d+)?|\\d{2,5}(?:\\.\\d+)?)\\b`, "gi");
const VIX_LEVEL = /\bVIX\b\s*[:@]?\s*(\d{1,2}(?:\.\d+)?)\b/gi;
const BARE_LEVEL = /\b(\d{1,2},\d{3}(?:\.\d+)?|\d{4,5}(?:\.\d+)?)\b/g;
const BULLISH = /\b(bullish|bids?|rally|squeeze|upside|breakout|rip)\b/i;
const BEARISH = /\b(bearish|fade|sell(?:-|\s)?off|downside|breakdown|reject(?:ed|s)?|offered|put wall)\b/i;

function accountOrder(handle: string): number {
  return WATCHED_ACCOUNTS.findIndex((account) => account.handle === handle);
}

function normalizeLevel(raw: string): string {
  const value = Number(raw.replace(/,/g, ""));
  return Number.isFinite(value) ? String(value) : raw.replace(/,/g, "");
}

function isYear(raw: string): boolean {
  if (!/^\d{4}$/.test(raw)) return false;
  const year = Number(raw);
  return year >= 1990 && year <= 2039;
}

/** Pull index-like prices out of a post. Years and percents are left out. */
export function extractLevels(text: string): string[] {
  const tags: string[] = [];
  const seen = new Set<string>();
  const add = (tag: string) => {
    if (seen.has(tag)) return;
    seen.add(tag);
    tags.push(tag);
  };
  for (const match of text.matchAll(TICKER_LEVEL)) {
    const ticker = match[1]!.toUpperCase();
    if (ticker === "VIX") continue;
    add(`${ticker} ${normalizeLevel(match[2]!)}`);
  }
  for (const match of text.matchAll(VIX_LEVEL)) add(`VIX ${normalizeLevel(match[1]!)}`);
  for (const match of text.matchAll(BARE_LEVEL)) {
    const raw = match[1]!;
    const after = text.slice(match.index! + raw.length, match.index! + raw.length + 1);
    if (after === "%") continue;
    if (isYear(raw.replace(/,/g, ""))) continue;
    const before = text.slice(Math.max(0, match.index! - 12), match.index!);
    if (new RegExp(`\\b(?:${TICKER})\\b\\s*[:@]?\\s*$`, "i").test(before)) continue;
    add(normalizeLevel(raw));
  }
  return tags;
}

/** Keyword count only. It is not a model of the author's view. */
export function keywordTone(text: string): KeywordTone {
  const bullish = BULLISH.test(text);
  const bearish = BEARISH.test(text);
  if (bullish === bearish) return "neutral";
  return bullish ? "bullish" : "bearish";
}

function asAccount(value: string): (typeof WATCHED_ACCOUNTS)[number] | null {
  return HANDLES.get(value.trim().replace(/^@/, "").toLowerCase()) ?? null;
}

function httpsUrl(value: string): string | null {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}

function isoTime(value: string): string | null {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function finish(account: (typeof WATCHED_ACCOUNTS)[number], text: string, time: string | null, url: string | null): ParsedPost {
  return { handle: account.handle, name: account.name, text, time, url, levels: extractLevels(text), tone: keywordTone(text) };
}

function fromJson(raw: string): ParsedPost[] | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
  if (!Array.isArray(parsed)) return null;
  return parsed.flatMap((item) => {
    if (item == null || typeof item !== "object") return [];
    const row = item as Record<string, unknown>;
    const account = asAccount(typeof row["account"] === "string" ? row["account"] : typeof row["handle"] === "string" ? row["handle"] : "");
    const text = typeof row["text"] === "string" ? row["text"].trim() : "";
    if (!account || !text) return [];
    const time = typeof row["time"] === "string" ? isoTime(row["time"]) : null;
    const url = typeof row["url"] === "string" ? httpsUrl(row["url"]) : null;
    return [finish(account, text, time, url)];
  });
}

function fromBlocks(raw: string): ParsedPost[] {
  const chunks = raw.split(/\n(?=@)/).map((chunk) => chunk.trim()).filter(Boolean);
  return chunks.flatMap((chunk) => {
    const lines = chunk.split(/\r?\n/);
    const head = lines[0] ?? "";
    const match = /^@([A-Za-z0-9_]+)(?:\s+(\S+))?/.exec(head);
    if (!match) return [];
    const account = asAccount(match[1]!);
    if (!account) return [];
    const time = match[2] ? isoTime(match[2]) : null;
    const body = lines.slice(1);
    const urlLine = body.find((line) => /^https?:\/\//.test(line.trim()));
    const text = body.filter((line) => line !== urlLine).join("\n").trim();
    if (!text) return [];
    return [finish(account, text, time, urlLine ? httpsUrl(urlLine.trim()) : null)];
  });
}

export function parsePastedPosts(raw: string): { posts: ParsedPost[]; error: string | null } {
  const trimmed = raw.trim();
  if (!trimmed) return { posts: [], error: null };
  const json = trimmed.startsWith("[") ? fromJson(trimmed) : null;
  const posts = (json ?? fromBlocks(trimmed)).slice().sort((a, b) => accountOrder(a.handle) - accountOrder(b.handle));
  if (posts.length === 0) return { posts: [], error: "No posts from VolSignals, SpotGamma, or Menthor Q were found." };
  return { posts, error: null };
}
