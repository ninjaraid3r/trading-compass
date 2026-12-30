import { useEffect, useState } from "react";
import { partsIn } from "@/lib/sessions";
import { billboardSession } from "@/lib/desk-billboard";
import { useSettings } from "@/lib/settings";

function useNow() {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);
  return now;
}

const pad = (n: number) => String(n).padStart(2, "0");

function Clock({
  label,
  zone,
  now,
  showSeconds,
  color,
}: {
  label: string;
  zone: string;
  now: Date | null;
  showSeconds: boolean;
  color: string;
}) {
  const t = now ? partsIn(now, zone) : null;
  const suffix = t ? (t.hour >= 12 ? "PM" : "AM") : "";
  const hour = t ? t.hour % 12 || 12 : 0;
  return (
    <div className="flex flex-col items-center gap-1">
      <span className="text-[0.7rem] tracking-[0.35em] text-muted-foreground">{label}</span>
      <div className="num flex items-baseline gap-2" style={{ color }}>
        <span className="text-5xl leading-none font-semibold sm:text-6xl">
          {t ? `${pad(hour)}:${pad(t.minute)}` : "--:--"}
        </span>
        {showSeconds && (
          <span className="text-2xl leading-none font-medium sm:text-3xl">{t ? pad(t.second) : "--"}</span>
        )}
        {suffix && <span className="text-sm tracking-widest">{suffix}</span>}
      </div>
    </div>
  );
}

export function SessionClocks() {
  const now = useNow();
  const session = now ? billboardSession(now) : null;
  const { settings } = useSettings();


  return (
    <section className="rounded-lg border border-black/15 bg-white p-6 text-black sm:p-8">
      <div className="grid grid-cols-1 items-center gap-8 md:grid-cols-[1fr_auto_1fr]">
        <Clock label="PST" zone="America/Los_Angeles" now={now} showSeconds={settings.showSeconds} color="#1d4ed8" />
        <div className="flex flex-col items-center gap-2">
          <span className="text-[0.65rem] tracking-[0.3em] text-black/55">ACTIVE SESSION</span>
          <div
            className="min-w-[16rem] rounded-md border-2 bg-[#f4f1ea] px-6 py-4 text-center"
            style={{ borderColor: session?.color ?? "#5c564c", color: session?.color ?? "#5c564c" }}
          >
            <span className="text-3xl font-bold tracking-[0.18em] sm:text-4xl">{session?.label ?? "—"}</span>
            <p className="mt-1 text-[0.7rem] tracking-[0.12em]">{session?.window ?? ""}</p>
          </div>
          <span className="num text-[0.7rem] text-muted-foreground">
            {now
              ? now.toLocaleDateString("en-US", {
                  timeZone: "America/New_York",
                  weekday: "short",
                  month: "short",
                  day: "numeric",
                })
              : ""}
          </span>
        </div>
        <Clock label="EST" zone="America/New_York" now={now} showSeconds={settings.showSeconds} color="#e23b2f" />
      </div>
    </section>
  );
}
