import { KeyRound } from "lucide-react";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { SourceBadge } from "@/components/dashboard/SourceBadge";
import { CALENDAR_MIN_REFRESH_MS, effectiveRefreshMs } from "@/lib/feed-policy";
import { formatEastern } from "@/lib/format-time";
import { getEconomicCalendar } from "@/lib/market-calendar.functions";
import { isEightThirty, type CalendarEvent, type Impact } from "@/lib/economic-calendar";
import { easternDateIso } from "@/lib/eastern-time";
import { monthlyExpiryMarks } from "@/lib/expiry-days";
import { useSettings } from "@/lib/settings";

const FILTERS = ["All", "High", "Medium", "Low"] as const;

function impactColor(impact: Impact): string {
  if (impact === "High") return "#c1121f";
  if (impact === "Medium") return "#d97706";
  return "#ca8a04";
}

function ImpactMarks({ events }: { events: CalendarEvent[] }) {
  const impacts = (["High", "Medium", "Low"] as const).filter((impact) =>
    events.some((event) => event.impact === impact),
  );
  const keyEvent = events.some((event) => isEightThirty(event.at));
  if (impacts.length === 0 && !keyEvent) return null;
  return (
    <div className="mt-1 flex flex-wrap items-center gap-0.5">
      {impacts.map((impact) => (
        <span
          key={impact}
          title={`${impact} impact`}
          className="inline-flex h-3.5 min-w-3.5 items-center justify-center rounded-full px-0.5 text-[0.5rem] font-bold text-white"
          style={{ backgroundColor: impactColor(impact) }}
        >
          {impact === "High" ? "H" : impact === "Medium" ? "M" : "L"}
        </span>
      ))}
      {keyEvent && (
        <span title="Key event · 8:30 AM ET" className="inline-flex text-black">
          <KeyRound className="h-3 w-3" aria-label="Key event" />
        </span>
      )}
    </div>
  );
}

function EventRow({ event }: { event: CalendarEvent }) {
  const news = isEightThirty(event.at);
  return (
    <li
      className={`grid grid-cols-1 gap-1 border-b border-foreground/10 py-2 sm:grid-cols-[120px_72px_1fr] ${
        news ? "bg-[color-mix(in_oklab,var(--tag-high)_8%,transparent)]" : ""
      }`}
    >
      <span className="num text-xs">{formatEastern(event.at)}</span>
      <span
        className="text-[0.65rem] font-bold tracking-[0.14em]"
        style={{ color: impactColor(event.impact) }}
      >
        {event.impact.toUpperCase()}
        {news ? " · 8:30" : ""}
      </span>
      <div>
        <p className="text-sm font-semibold">{event.title}</p>
        <p className="num text-[0.65rem] text-muted-foreground">
          Forecast {event.forecast ?? "—"} · Previous {event.previous ?? "—"} · Actual{" "}
          {event.actual ?? "—"}
        </p>
      </div>
    </li>
  );
}

export function useEconomicCalendar() {
  const { settings } = useSettings();
  const fetchCalendar = useServerFn(getEconomicCalendar);
  const every = effectiveRefreshMs(settings.refreshMs, CALENDAR_MIN_REFRESH_MS);
  return useQuery({
    queryKey: ["us-calendar"],
    queryFn: () => fetchCalendar(),
    staleTime: every,
    refetchInterval: settings.liveSync ? every : false,
    refetchIntervalInBackground: false,
  });
}

export function TodayEvents() {
  const { data, isPending, isError } = useEconomicCalendar();
  const today = useMemo(
    () =>
      data?.events.filter(
        (event) => easternDateIso(new Date(event.at)) === easternDateIso(new Date()),
      ) ?? [],
    [data],
  );
  return (
    <div className="mt-4 border-t border-foreground/15 pt-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="text-[0.65rem] font-bold tracking-[0.2em] text-muted-foreground">
          TODAY’S US RELEASES · ET
        </p>
        {!isPending && (
          <SourceBadge kind={isError || data?.status !== "ok" ? "unavailable" : "real"} />
        )}
      </div>
      {isPending && <p className="text-xs text-muted-foreground">Loading today’s calendar…</p>}
      {!isPending && today.length === 0 && (
        <p className="text-xs text-muted-foreground">No USD releases on today’s feed.</p>
      )}
      <ul>
        {today.map((event) => (
          <EventRow key={event.id} event={event} />
        ))}
      </ul>
    </div>
  );
}

function MonthGrid({
  days,
  coveredFrom,
  coveredTo,
}: {
  days: Map<string, CalendarEvent[]>;
  coveredFrom: string | null;
  coveredTo: string | null;
}) {
  const now = new Date();
  const year = Number(easternDateIso(now).slice(0, 4));
  const month = Number(easternDateIso(now).slice(5, 7));
  const firstWeekday = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  const count = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const today = easternDateIso(now);
  const expiries = monthlyExpiryMarks(year, month);
  const cells = [...Array(firstWeekday).fill(null), ...Array.from({ length: count }, (_, index) => index + 1)];
  return (
    <div className="mb-4">
      <p className="mb-2 text-xs font-bold tracking-[0.18em]">
        {now.toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "America/New_York" }).toUpperCase()}
      </p>
      <p className="mb-2 flex flex-wrap items-center gap-2 text-[0.6rem] text-black/60">
        <span className="inline-flex items-center gap-1"><span className="inline-block h-2.5 w-2.5 rounded-full bg-[#c1121f]" /> High</span>
        <span className="inline-flex items-center gap-1"><span className="inline-block h-2.5 w-2.5 rounded-full bg-[#d97706]" /> Medium</span>
        <span className="inline-flex items-center gap-1"><span className="inline-block h-2.5 w-2.5 rounded-full bg-[#ca8a04]" /> Low</span>
        <span className="inline-flex items-center gap-1"><KeyRound className="h-3 w-3" /> Key · 8:30 AM ET</span>
        <span>VIX expiration</span>
        <span>OPEX</span>
      </p>
      <div className="grid grid-cols-7 gap-1 text-center text-[0.65rem] text-black/55">
        {["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"].map((day) => (
          <span key={day}>{day}</span>
        ))}
      </div>
      <div className="mt-1 grid grid-cols-7 gap-1">
        {cells.map((day, index) => {
          if (day == null) return <span key={`pad-${index}`} />;
          const iso = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
          const list = days.get(iso) ?? [];
          const outside = coveredFrom != null && coveredTo != null && (iso < coveredFrom || iso > coveredTo);
          const expiry = expiries.get(iso);
          return (
            <div
              key={iso}
              title={outside ? "Outside the loaded calendar feed" : undefined}
              className={`min-h-14 rounded border p-1 text-left ${iso === today ? "border-black bg-white" : "border-black/10 bg-[#f7f4ee]"}`}
            >
              <p className="num text-xs font-semibold">{day}</p>
              {expiry && <p className="text-[0.6rem] font-bold tracking-[0.08em]">{expiry}</p>}
              {outside ? (
                <p className="text-[0.6rem] text-black/40">no feed</p>
              ) : (
                <ImpactMarks events={list} />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function MonthCalendar() {
  const { data, isPending, isError } = useEconomicCalendar();
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("All");
  const events = (data?.events ?? []).filter(
    (event) => filter === "All" || event.impact === filter,
  );
  const days = new Map<string, CalendarEvent[]>();
  for (const event of events) {
    const day = easternDateIso(new Date(event.at));
    days.set(day, [...(days.get(day) ?? []), event]);
  }
  const gridDays = new Map<string, CalendarEvent[]>();
  for (const event of data?.events ?? []) {
    const day = easternDateIso(new Date(event.at));
    gridDays.set(day, [...(gridDays.get(day) ?? []), event]);
  }
  const unavailable = isError || data?.status === "unavailable";

  return (
    <section className="rounded-lg border border-foreground/25 bg-card p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xs tracking-[0.3em] text-muted-foreground">US ECONOMIC CALENDAR</h2>
        <div className="flex flex-wrap items-center gap-2">
          {FILTERS.map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => setFilter(item)}
              aria-pressed={filter === item}
              className={`rounded border px-2 py-1 text-[0.65rem] font-semibold tracking-[0.12em] ${
                filter === item
                  ? "border-foreground bg-foreground text-background"
                  : "border-foreground/35"
              }`}
            >
              {item.toUpperCase()}
            </button>
          ))}
          {!isPending && <SourceBadge kind={unavailable ? "unavailable" : "real"} />}
        </div>
      </div>
      {isPending && <p className="text-sm text-muted-foreground">Loading the economic calendar…</p>}
      {unavailable && !isPending && (
        <p className="text-sm">Calendar feed unavailable. No sample releases are shown.</p>
      )}
      <MonthGrid days={gridDays} coveredFrom={data?.coveredFrom ?? null} coveredTo={data?.coveredTo ?? null} />
      {[...days.entries()].map(([day, list]) => (
        <div key={day} className="mb-3">
          <p className="num text-[0.7rem] font-bold tracking-[0.14em]">{day}</p>
          <ul>
            {list.map((event) => (
              <EventRow key={event.id} event={event} />
            ))}
          </ul>
        </div>
      ))}
      {data?.note && (
        <p className="mt-4 border-t border-foreground/15 pt-3 text-[0.65rem] text-muted-foreground">
          {data.note}
        </p>
      )}
    </section>
  );
}
