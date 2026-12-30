import { easternParts } from "./eastern-time";

export type BillboardSession = {
  id: string;
  label: string;
  window: string;
  color: string;
};

const SESSIONS: { id: string; label: string; window: string; color: string; start: number; end: number }[] = [
  { id: "asia", label: "ASIA", window: "6:00 PM–1:30 AM ET", color: "#c1121f", start: 18 * 60, end: 1 * 60 + 30 },
  { id: "london", label: "LONDON", window: "1:30–6:00 AM ET", color: "#1d4ed8", start: 1 * 60 + 30, end: 6 * 60 },
  { id: "premarket", label: "PRE-MARKET", window: "6:00–9:30 AM ET", color: "#3f9d2f", start: 6 * 60, end: 9 * 60 + 30 },
  { id: "nyam", label: "NY AM", window: "9:30–11:30 AM ET", color: "#1a1815", start: 9 * 60 + 30, end: 11 * 60 + 30 },
  { id: "lunch", label: "NY LUNCH", window: "11:30 AM–1:30 PM ET", color: "#1a1815", start: 11 * 60 + 30, end: 13 * 60 + 30 },
  { id: "nypm", label: "NY PM", window: "1:30–3:00 PM ET", color: "#1a1815", start: 13 * 60 + 30, end: 15 * 60 },
  { id: "power", label: "POWER HOUR", window: "3:00–4:00 PM ET", color: "#1a1815", start: 15 * 60, end: 15 * 60 + 50 },
  { id: "moc", label: "MOC", window: "3:50–4:00 PM ET", color: "#1a1815", start: 15 * 60 + 50, end: 16 * 60 },
];

function inWindow(minutes: number, start: number, end: number): boolean {
  if (start < end) return minutes >= start && minutes < end;
  return minutes >= start || minutes < end;
}

/** Billboard session. MOC replaces Power Hour for the last 10 minutes. */
export function billboardSession(now: Date): BillboardSession {
  const parts = easternParts(now);
  const minutes = parts.hour * 60 + parts.minute;
  const match = [...SESSIONS].reverse().find((session) => inWindow(minutes, session.start, session.end));
  if (!match) {
    return { id: "closed", label: "BETWEEN SESSIONS", window: "4:00–6:00 PM ET", color: "#5c564c" };
  }
  return { id: match.id, label: match.label, window: match.window, color: match.color };
}
