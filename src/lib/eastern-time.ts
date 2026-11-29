export type ZonedParts = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
};

export function zonedParts(date: Date, timeZone: string): ZonedParts {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  const values = Object.fromEntries(fmt.formatToParts(date).map((part) => [part.type, part.value]));
  return {
    year: Number(values["year"]),
    month: Number(values["month"]),
    day: Number(values["day"]),
    hour: Number(values["hour"]) % 24,
    minute: Number(values["minute"]),
    second: Number(values["second"]),
  };
}

export function easternParts(date: Date): ZonedParts {
  return zonedParts(date, "America/New_York");
}

export function easternDateIso(date: Date): string {
  const parts = easternParts(date);
  return `${parts.year}-${String(parts.month).padStart(2, "0")}-${String(parts.day).padStart(2, "0")}`;
}

export function addCalendarDays(
  year: number,
  month: number,
  day: number,
  delta: number,
): ZonedParts {
  const shifted = new Date(Date.UTC(year, month - 1, day + delta));
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    hour: 0,
    minute: 0,
    second: 0,
  };
}

/** UTC instant for a wall-clock time in a zone, including daylight-saving offsets. */
export function zonedInstant(
  timeZone: string,
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second = 0,
): Date {
  let utc = Date.UTC(year, month - 1, day, hour, minute, second);
  for (let attempt = 0; attempt < 4; attempt++) {
    const parts = zonedParts(new Date(utc), timeZone);
    const wanted = Date.UTC(year, month - 1, day, hour, minute, second);
    const got = Date.UTC(
      parts.year,
      parts.month - 1,
      parts.day,
      parts.hour,
      parts.minute,
      parts.second,
    );
    if (wanted === got) break;
    utc += wanted - got;
  }
  return new Date(utc);
}

export function easternInstant(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second = 0,
): Date {
  return zonedInstant("America/New_York", year, month, day, hour, minute, second);
}

export function weekdayInZone(year: number, month: number, day: number, timeZone: string): string {
  const noon = zonedInstant(timeZone, year, month, day, 12, 0);
  return new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short" }).format(noon);
}
