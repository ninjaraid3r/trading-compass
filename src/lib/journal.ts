export type TradeStatus = "open" | "closed" | "expired";
export type TradeSide = "long" | "short";

export type JournalTrade = {
  id: string;
  date: string;
  agent: string;
  symbol: string;
  structure: string;
  legs: string;
  expiry: string;
  entryTime: string;
  entryPrice: number | null;
  exitTime: string;
  exitPrice: number | null;
  qty: number;
  side: TradeSide;
  multiplier: number;
  creditDebit: number | null;
  maxRisk: number | null;
  pnl: number | null;
  status: TradeStatus;
  trigger: string;
  notes: string;
};

export type JournalNotes = { learned: string; ideas: string };

/** Month key `YYYY-MM` from ISO, slash dates, or another parseable date string. */
export function tradeMonthKey(date: string): string | null {
  const trimmed = date.trim();
  if (!trimmed) return null;
  const iso = trimmed.match(/^(\d{4})[-/](\d{1,2})(?:[-/](\d{1,2}))?/);
  if (iso) return `${iso[1]}-${iso[2]!.padStart(2, "0")}`;
  const us = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (us) return `${us[3]}-${us[1]!.padStart(2, "0")}`;
  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    const year = parsed.getFullYear();
    const month = String(parsed.getMonth() + 1).padStart(2, "0");
    return `${year}-${month}`;
  }
  return null;
}

export function blankTrade(): JournalTrade {
  return {
    id: `trade-${Date.now()}`,
    date: "",
    agent: "",
    symbol: "",
    structure: "",
    legs: "",
    expiry: "",
    entryTime: "",
    entryPrice: null,
    exitTime: "",
    exitPrice: null,
    qty: 1,
    side: "long",
    multiplier: 1,
    creditDebit: null,
    maxRisk: null,
    pnl: null,
    status: "open",
    trigger: "",
    notes: "",
  };
}

export function markedPnl(trade: JournalTrade, mark: number | null): number | null {
  const exit = trade.status === "open" ? mark : trade.exitPrice;
  if (trade.entryPrice == null || exit == null || !(trade.qty > 0)) return trade.pnl;
  const difference = trade.side === "short" ? trade.entryPrice - exit : exit - trade.entryPrice;
  return difference * trade.qty * (trade.multiplier > 0 ? trade.multiplier : 1);
}

export function pnlPercent(pnl: number | null, maxRisk: number | null): number | null {
  if (pnl == null || maxRisk == null || !(maxRisk > 0)) return null;
  return (pnl / maxRisk) * 100;
}

export function rMultiple(pnl: number | null, maxRisk: number | null): number | null {
  if (pnl == null || maxRisk == null || !(maxRisk > 0)) return null;
  return pnl / maxRisk;
}

function num(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() && Number.isFinite(Number(value))) return Number(value);
  return null;
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : value == null ? "" : String(value);
}

function asTrade(row: Record<string, unknown>, index: number): JournalTrade | null {
  const symbol = text(row["symbol"]).toUpperCase();
  if (!symbol) return null;
  const statusRaw = text(row["status"]).toLowerCase();
  const status: TradeStatus = statusRaw === "closed" || statusRaw === "expired" ? statusRaw : "open";
  const side: TradeSide = text(row["side"]).toLowerCase() === "short" ? "short" : "long";
  return {
    id: text(row["id"]) || `import-${index}`,
    date: text(row["date"]),
    agent: text(row["agent"] ?? row["strategy"]),
    symbol,
    structure: text(row["structure"]),
    legs: text(row["legs"] ?? row["strikes"]),
    expiry: text(row["expiry"]),
    entryTime: text(row["entryTime"] ?? row["entry_time"]),
    entryPrice: num(row["entryPrice"] ?? row["entry_price"]),
    exitTime: text(row["exitTime"] ?? row["exit_time"]),
    exitPrice: num(row["exitPrice"] ?? row["exit_price"]),
    qty: num(row["qty"]) ?? 1,
    side,
    multiplier: num(row["multiplier"]) ?? 1,
    creditDebit: num(row["creditDebit"] ?? row["credit_debit"]),
    maxRisk: num(row["maxRisk"] ?? row["max_risk"]),
    pnl: num(row["pnl"] ?? row["p_l"]),
    status,
    trigger: text(row["trigger"] ?? row["rule"]),
    notes: text(row["notes"]),
  };
}

export function parseJournalJson(raw: string): { trades: JournalTrade[]; error: string | null } {
  try {
    const parsed = JSON.parse(raw) as unknown;
    const rows = Array.isArray(parsed) ? parsed : [];
    const trades = rows.flatMap((item, index) => {
      if (item == null || typeof item !== "object") return [];
      const trade = asTrade(item as Record<string, unknown>, index);
      return trade ? [trade] : [];
    });
    return trades.length ? { trades, error: null } : { trades: [], error: "No trades found in that JSON." };
  } catch {
    return { trades: [], error: "JSON could not be read." };
  }
}

export function parseJournalCsv(raw: string): { trades: JournalTrade[]; error: string | null } {
  const lines = raw.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  if (lines.length < 2) return { trades: [], error: "CSV needs a header and one row." };
  const headers = splitCsv(lines[0]!).map((header) => header.trim());
  const trades = lines.slice(1).flatMap((line, index) => {
    const cells = splitCsv(line);
    const row: Record<string, unknown> = {};
    headers.forEach((header, cell) => {
      row[header] = cells[cell] ?? "";
    });
    const trade = asTrade(row, index);
    return trade ? [trade] : [];
  });
  return trades.length ? { trades, error: null } : { trades: [], error: "No trades found in that CSV." };
}

function splitCsv(line: string): string[] {
  const cells: string[] = [];
  let current = "";
  let quoted = false;
  for (let index = 0; index < line.length; index++) {
    const char = line[index]!;
    if (quoted) {
      if (char === '"' && line[index + 1] === '"') {
        current += '"';
        index += 1;
      } else if (char === '"') quoted = false;
      else current += char;
    } else if (char === '"') quoted = true;
    else if (char === ",") {
      cells.push(current);
      current = "";
    } else current += char;
  }
  cells.push(current);
  return cells;
}

export function journalToCsv(trades: JournalTrade[]): string {
  const headers = ["date", "agent", "symbol", "structure", "legs", "expiry", "entryTime", "entryPrice", "exitTime", "exitPrice", "qty", "side", "multiplier", "creditDebit", "maxRisk", "pnl", "status", "trigger", "notes"];
  const rows = trades.map((trade) => headers.map((header) => escapeCsv(String(trade[header as keyof JournalTrade] ?? ""))).join(","));
  return [headers.join(","), ...rows].join("\n");
}

function escapeCsv(value: string): string {
  return /[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

export function journalToMarkdown(trades: JournalTrade[], notes: JournalNotes, sessionLines: string[]): string {
  const total = trades.reduce((sum, trade) => sum + (markedPnl(trade, null) ?? 0), 0);
  const lines = [
    "# End of day recap",
    "",
    `Trades ${trades.length} · marked P&L ${total.toFixed(2)}`,
    "",
    "## Trades",
    "",
    "| Symbol | Structure | Status | P&L | Trigger |",
    "| --- | --- | --- | --- | --- |",
    ...trades.map((trade) => `| ${trade.symbol} | ${trade.structure} | ${trade.status} | ${(markedPnl(trade, null) ?? 0).toFixed(2)} | ${trade.trigger} |`),
    "",
    "## Sessions",
    "",
    ...sessionLines,
    "",
    "## 3 things learned",
    "",
    notes.learned || "_None yet._",
    "",
    "## 3 ideas",
    "",
    notes.ideas || "_None yet._",
    "",
  ];
  return lines.join("\n");
}
