import { addCalendarDays, easternDateIso, easternParts, weekdayInZone } from "./eastern-time";

export type Impact = "High" | "Medium" | "Low";

export type CalendarEvent = {
  id: string;
  title: string;
  impact: Impact;
  at: string;
  forecast: string | null;
  previous: string | null;
  actual: string | null;
};

export type CalendarBoard = {
  status: "ok" | "unavailable";
  source: "forexfactory" | "finnhub" | null;
  events: CalendarEvent[];
  note: string;
  coveredFrom: string | null;
  coveredTo: string | null;
};

export const CALENDAR_NOTE =
  "US releases only. ForexFactory is the free weekly feed and already tags Low, Medium, and High. Finnhub is used when FINNHUB_API_KEY is set and that response includes impact tags. Forecast, previous, and actual are shown only when the feed sends them. 8:30 AM ET releases are highlighted.";

function asRecord(value: unknown): Record<string, unknown> | null {
  if (value == null || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function text(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function impactOf(value: unknown): Impact | null {
  const raw = text(value)?.toLowerCase();
  if (raw === "high") return "High";
  if (raw === "medium" || raw === "med") return "Medium";
  if (raw === "low") return "Low";
  if (raw === "holiday") return "Low";
  return null;
}

function eventId(title: string, at: string): string {
  return `${at}::${title}`;
}

export function isEightThirty(iso: string): boolean {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return false;
  const parts = easternParts(date);
  return parts.hour === 8 && parts.minute === 30;
}

export function eventsFromForexFactory(payload: unknown): CalendarEvent[] {
  if (!Array.isArray(payload)) return [];
  const events: CalendarEvent[] = [];
  for (const item of payload) {
    const row = asRecord(item);
    if (!row || row["country"] !== "USD") continue;
    const impact = impactOf(row["impact"]);
    const title = text(row["title"]);
    const when = text(row["date"]);
    if (!impact || !title || !when) continue;
    const at = new Date(when);
    if (Number.isNaN(at.getTime())) continue;
    events.push({
      id: eventId(title, at.toISOString()),
      title,
      impact,
      at: at.toISOString(),
      forecast: text(row["forecast"]),
      previous: text(row["previous"]),
      actual: text(row["actual"]),
    });
  }
  return events.sort((a, b) => a.at.localeCompare(b.at));
}

export function eventsFromFinnhub(payload: unknown): CalendarEvent[] {
  const root = asRecord(payload);
  const rows = root?.["economicCalendar"];
  if (!Array.isArray(rows)) return [];
  const events: CalendarEvent[] = [];
  for (const item of rows) {
    const row = asRecord(item);
    if (!row) continue;
    const country = text(row["country"])?.toUpperCase();
    if (country !== "US" && country !== "USD") continue;
    const impact = impactOf(row["impact"]);
    const title = text(row["event"]);
    const when = text(row["time"]);
    if (!impact || !title || !when) continue;
    const normalized = when.includes("T") ? when : `${when.replace(" ", "T")}Z`;
    const at = new Date(normalized);
    if (Number.isNaN(at.getTime())) continue;
    const actual = row["actual"];
    const estimate = row["estimate"];
    const prev = row["prev"];
    events.push({
      id: eventId(title, at.toISOString()),
      title,
      impact,
      at: at.toISOString(),
      forecast: typeof estimate === "number" ? String(estimate) : text(estimate),
      previous: typeof prev === "number" ? String(prev) : text(prev),
      actual: typeof actual === "number" ? String(actual) : text(actual),
    });
  }
  return events.sort((a, b) => a.at.localeCompare(b.at));
}

export function eventsOnEasternDay(events: CalendarEvent[], now: Date): CalendarEvent[] {
  const day = easternDateIso(now);
  return events.filter((event) => easternDateIso(new Date(event.at)) === day);
}

function isoOf(parts: { year: number; month: number; day: number }): string {
  return `${parts.year}-${String(parts.month).padStart(2, "0")}-${String(parts.day).padStart(2, "0")}`;
}

function shiftIso(iso: string, delta: number): string {
  const [year, month, day] = iso.split("-").map(Number);
  return isoOf(addCalendarDays(year ?? 0, month ?? 1, day ?? 1, delta));
}

/** Sunday-through-Saturday week that contains the weekly file, including quiet edge days. */
export function forexFactoryCoverage(payload: unknown): { coveredFrom: string | null; coveredTo: string | null } {
  if (!Array.isArray(payload)) return { coveredFrom: null, coveredTo: null };
  const days: string[] = [];
  for (const item of payload) {
    const row = asRecord(item);
    const when = text(row?.["date"]);
    if (!when) continue;
    const at = new Date(when);
    if (Number.isNaN(at.getTime())) continue;
    days.push(easternDateIso(at));
  }
  days.sort();
  const first = days[0];
  const last = days[days.length - 1];
  if (!first || !last) return { coveredFrom: null, coveredTo: null };
  let coveredFrom = first;
  for (let i = 0; i < 6; i++) {
    const [year, month, day] = coveredFrom.split("-").map(Number);
    if (weekdayInZone(year ?? 0, month ?? 1, day ?? 1, "America/New_York") === "Sun") break;
    coveredFrom = shiftIso(coveredFrom, -1);
  }
  let coveredTo = last;
  for (let i = 0; i < 6; i++) {
    const [year, month, day] = coveredTo.split("-").map(Number);
    if (weekdayInZone(year ?? 0, month ?? 1, day ?? 1, "America/New_York") === "Sat") break;
    coveredTo = shiftIso(coveredTo, 1);
  }
  return { coveredFrom, coveredTo };
}

export function unavailableCalendar(): CalendarBoard {
  return {
    status: "unavailable",
    source: null,
    events: [],
    note: CALENDAR_NOTE,
    coveredFrom: null,
    coveredTo: null,
  };
}
