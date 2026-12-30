import { addCalendarDays, weekdayInZone } from "./eastern-time";

type Day = { year: number; month: number; day: number };

function iso(day: Day): string {
  return `${day.year}-${String(day.month).padStart(2, "0")}-${String(day.day).padStart(2, "0")}`;
}

function weekday(day: Day): string {
  return weekdayInZone(day.year, day.month, day.day, "America/New_York");
}

function shift(day: Day, delta: number): Day {
  return addCalendarDays(day.year, day.month, day.day, delta);
}

function nthWeekday(year: number, month: number, name: string, n: number): Day {
  let day: Day = { year, month, day: 1 };
  let seen = 0;
  for (let i = 0; i < 31; i++) {
    if (weekday(day) === name) {
      seen += 1;
      if (seen === n) return day;
    }
    day = shift(day, 1);
  }
  return day;
}

function lastWeekday(year: number, month: number, name: string): Day {
  const next = month === 12 ? { year: year + 1, month: 1, day: 1 } : { year, month: month + 1, day: 1 };
  let day = shift(next, -1);
  while (weekday(day) !== name) day = shift(day, -1);
  return day;
}

function observed(day: Day): Day {
  const name = weekday(day);
  if (name === "Sat") return shift(day, -1);
  if (name === "Sun") return shift(day, 1);
  return day;
}

/** Anonymous Gregorian Easter, then the Friday before it. */
function goodFriday(year: number): Day {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return shift({ year, month, day }, -2);
}

function marketHolidays(year: number): Set<string> {
  const days = [
    observed({ year, month: 1, day: 1 }),
    nthWeekday(year, 1, "Mon", 3),
    nthWeekday(year, 2, "Mon", 3),
    goodFriday(year),
    lastWeekday(year, 5, "Mon"),
    observed({ year, month: 6, day: 19 }),
    observed({ year, month: 7, day: 4 }),
    nthWeekday(year, 9, "Mon", 1),
    nthWeekday(year, 11, "Thu", 4),
    observed({ year, month: 12, day: 25 }),
  ];
  return new Set(days.map(iso));
}

function isHoliday(day: Day): boolean {
  return marketHolidays(day.year).has(iso(day)) || marketHolidays(day.year - 1).has(iso(day));
}

function previousSession(day: Day): Day {
  let cursor = day;
  for (let i = 0; i < 5; i++) {
    const name = weekday(cursor);
    if (name !== "Sat" && name !== "Sun" && !isHoliday(cursor)) return cursor;
    cursor = shift(cursor, -1);
  }
  return cursor;
}

function thirdFriday(year: number, month: number): Day {
  return nthWeekday(year, month, "Fri", 3);
}

/** Monthly equity-option expiration: the third Friday, or the prior session if that Friday is closed. */
export function opexDay(year: number, month: number): string {
  return iso(previousSession(thirdFriday(year, month)));
}

/**
 * VIX expiration for this month: the Wednesday 30 days before next month's
 * third Friday, moved to the prior session when that Wednesday is closed.
 */
export function vixExpirationDay(year: number, month: number): string {
  const next = month === 12 ? { year: year + 1, month: 1 } : { year, month: month + 1 };
  const anchor = thirdFriday(next.year, next.month);
  return iso(previousSession(shift(anchor, -30)));
}

/** VIX and OPEX labels for one calendar month, keyed by Eastern date. */
export function monthlyExpiryMarks(year: number, month: number): Map<string, "VIX" | "OPEX"> {
  const marks = new Map<string, "VIX" | "OPEX">();
  const vix = vixExpirationDay(year, month);
  const opex = opexDay(year, month);
  if (vix.startsWith(`${year}-${String(month).padStart(2, "0")}`)) marks.set(vix, "VIX");
  if (opex.startsWith(`${year}-${String(month).padStart(2, "0")}`)) marks.set(opex, "OPEX");
  return marks;
}
