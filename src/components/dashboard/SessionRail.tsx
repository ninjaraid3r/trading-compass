import { useEffect, useState } from "react";
import { billboardSession } from "@/lib/desk-billboard";

const RAIL = [
  { id: "asia", label: "ASIA", color: "#c1121f" },
  { id: "london", label: "LONDON", color: "#1d4ed8" },
  { id: "premarket", label: "PRE-MARKET", color: "#3f9d2f" },
  { id: "nyam", label: "NY AM", color: "#1a1815" },
  { id: "lunch", label: "NY LUNCH", color: "#1a1815" },
  { id: "nypm", label: "NY PM", color: "#1a1815" },
  { id: "power", label: "POWER HOUR", color: "#1a1815" },
  { id: "moc", label: "MOC", color: "#1a1815" },
] as const;

export function SessionRail() {
  const [active, setActive] = useState<string | null>(null);
  useEffect(() => {
    const tick = () => setActive(billboardSession(new Date()).id);
    tick();
    const id = window.setInterval(tick, 15_000);
    return () => window.clearInterval(id);
  }, []);

  return (
    <aside className="sticky top-0 hidden h-screen w-28 shrink-0 flex-col border-r-2 border-black bg-[#d9d0c2] px-2 py-4 text-black lg:flex">
      <span className="mb-4 text-center text-xs font-bold tracking-[0.2em]">TJ</span>
      <div className="flex flex-1 flex-col justify-center gap-2">
        {RAIL.map((session) => {
          const current = session.id === active;
          return (
            <div
              key={session.id}
              className={`rounded-md border px-1.5 py-2 text-center ${current ? "border-black" : "border-black/20"}`}
              style={{ backgroundColor: `${session.color}33` }}
            >
              <span className="mx-auto mb-1 block h-2.5 w-8 rounded-full" style={{ backgroundColor: session.color }} />
              <span className="block text-[0.58rem] font-bold leading-tight tracking-[0.08em] text-black/80">
                {session.label}
              </span>
            </div>
          );
        })}
      </div>
    </aside>
  );
}
