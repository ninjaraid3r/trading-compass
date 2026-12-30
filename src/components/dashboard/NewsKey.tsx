import { SourceBadge } from "@/components/dashboard/SourceBadge";
import { useEconomicCalendar } from "@/components/dashboard/MonthCalendar";
import { easternDateIso } from "@/lib/eastern-time";
import { formatEastern } from "@/lib/format-time";
import type { Impact } from "@/lib/economic-calendar";

function impactColor(impact: Impact): string {
  if (impact === "High") return "#c1121f";
  if (impact === "Medium") return "#d97706";
  return "#ca8a04";
}

export function NewsKey() {
  const { data, isPending, isError } = useEconomicCalendar();
  const today = easternDateIso(new Date());
  const events = (data?.events ?? []).filter((event) => easternDateIso(new Date(event.at)) === today);
  return (
    <section className="rounded-lg border border-black/15 bg-white p-4 text-black">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-xs font-bold tracking-[0.22em]">NEWS KEY · TODAY · ET</h2>
        {!isPending && <SourceBadge kind={isError || data?.status !== "ok" ? "unavailable" : "real"} />}
      </div>
      {isPending && <p className="text-sm text-black/60">Loading today’s releases…</p>}
      {!isPending && events.length === 0 && (
        <p className="text-sm text-black/60">No USD releases on today’s feed.</p>
      )}
      <ul className="space-y-2">
        {events.map((event) => (
          <li key={event.id} className="grid grid-cols-[7.5rem_5.5rem_1fr] gap-2 text-sm">
            <span className="num">{formatEastern(event.at)}</span>
            <span className="font-bold" style={{ color: impactColor(event.impact) }}>
              {event.impact.toUpperCase()}
            </span>
            <span>{event.title}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
