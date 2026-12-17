const LABEL = {
  real: "REAL · DELAYED",
  indicative: "INDICATIVE",
  mock: "MOCK",
  placeholder: "PLACEHOLDER",
  unavailable: "FEED UNAVAILABLE",
  derived: "DERIVED · DELAYED",
  manual: "MANUAL",
  posts: "X POSTS",
} as const;

export function SourceBadge({ kind }: { kind: keyof typeof LABEL }) {
  const tone =
    kind === "real" || kind === "indicative" || kind === "posts"
      ? "border-[var(--session-nyam)] text-[var(--session-nyam)]"
      : kind === "unavailable"
        ? "border-[var(--tag-high)] text-[var(--tag-high)]"
        : "border-foreground/40 text-muted-foreground";
  return (
    <span className={`rounded border px-2 py-1 text-[0.6rem] font-bold tracking-[0.16em] ${tone}`}>
      {LABEL[kind]}
    </span>
  );
}
