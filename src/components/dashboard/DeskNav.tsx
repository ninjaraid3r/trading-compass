const TABS = [
  { href: "/", label: "DESK" },
  { href: "/today", label: "TODAY" },
  { href: "/journal", label: "JOURNAL" },
  { href: "/reflect", label: "REFLECT" },
  { href: "/shots", label: "SHOTS" },
] as const;

export function DeskNav() {
  return (
    <nav className="flex flex-wrap gap-1.5">
      {TABS.map((tab) => (
        <a
          key={tab.href}
          href={tab.href}
          className="rounded-md border border-black/25 bg-white px-2.5 py-1 text-[0.65rem] font-bold tracking-[0.16em] text-black hover:bg-black hover:text-white"
        >
          {tab.label}
        </a>
      ))}
    </nav>
  );
}
