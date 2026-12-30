import { createServerFn } from "@tanstack/react-start";
import { addCalendarDays, easternParts } from "./eastern-time";
import {
  CALENDAR_NOTE,
  eventsFromFinnhub,
  eventsFromForexFactory,
  forexFactoryCoverage,
  unavailableCalendar,
  type CalendarBoard,
} from "./economic-calendar";
import { CALENDAR_CACHE_MS } from "./feed-policy";

const FOREX_FACTORY_URL = "https://nfs.faireconomy.media/ff_calendar_thisweek.json";

let cached: { at: number; value: CalendarBoard } | null = null;
let inflight: Promise<CalendarBoard> | null = null;

function isoShift(days: number): string {
  const parts = easternParts(new Date());
  const shifted = addCalendarDays(parts.year, parts.month, parts.day, days);
  return `${shifted.year}-${String(shifted.month).padStart(2, "0")}-${String(shifted.day).padStart(2, "0")}`;
}

async function loadFinnhub(token: string): Promise<CalendarBoard | null> {
  const from = isoShift(-1);
  const to = isoShift(21);
  const url = new URL("https://finnhub.io/api/v1/calendar/economic");
  url.searchParams.set("from", from);
  url.searchParams.set("to", to);
  url.searchParams.set("token", token);
  const response = await fetch(url, { headers: { Accept: "application/json" } });
  if (!response.ok) return null;
  const events = eventsFromFinnhub(await response.json());
  if (!events.some((event) => event.impact)) return null;
  return {
    status: "ok",
    source: "finnhub",
    events,
    note: CALENDAR_NOTE,
    coveredFrom: from,
    coveredTo: to,
  };
}

async function loadCalendar(): Promise<CalendarBoard> {
  const token = process.env["FINNHUB_API_KEY"];
  if (token) {
    try {
      const finnhub = await loadFinnhub(token);
      if (finnhub) return finnhub;
    } catch {
      // The weekly ForexFactory file is the free fallback.
    }
  }
  const response = await fetch(FOREX_FACTORY_URL, {
    headers: { "User-Agent": "Mozilla/5.0", Accept: "application/json" },
  });
  if (!response.ok) return unavailableCalendar();
  const payload = await response.json();
  const events = eventsFromForexFactory(payload);
  if (events.length === 0) return unavailableCalendar();
  return { status: "ok", source: "forexfactory", events, note: CALENDAR_NOTE, ...forexFactoryCoverage(payload) };
}

/** USD economic calendar. Finnhub when a server key is set and tagged; otherwise the free ForexFactory week. */
export const getEconomicCalendar = createServerFn({ method: "GET" }).handler(
  async (): Promise<CalendarBoard> => {
    if (cached && Date.now() - cached.at < CALENDAR_CACHE_MS) return cached.value;
    if (inflight) return inflight;
    inflight = loadCalendar()
      .then((value) => {
        cached = { at: Date.now(), value };
        return value;
      })
      .finally(() => {
        inflight = null;
      });
    return inflight;
  },
);
