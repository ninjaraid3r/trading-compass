import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ExternalLink } from "lucide-react";
import { SourceBadge } from "@/components/dashboard/SourceBadge";
import { formatDual } from "@/lib/format-time";
import { useSettings } from "@/lib/settings";
import { getXSentiment, type XPost } from "@/lib/x-sentiment.functions";
import { parsePastedPosts, type ParsedPost } from "@/lib/x-posts";

const PASTE_KEY = "tj-x-posts";

function usePaste() {
  const [value, setValue] = useState("");
  useEffect(() => {
    try {
      const raw = localStorage.getItem(PASTE_KEY);
      if (raw != null) setValue(raw);
    } catch {
      /* ignore malformed storage */
    }
  }, []);
  const save = (next: string) => {
    setValue(next);
    localStorage.setItem(PASTE_KEY, next);
  };
  return [value, save] as const;
}

function PostCard({ handle, name, text, time, url, levels, tone, manual }: ParsedPost & { manual?: boolean }) {
  return (
    <article className="border-b border-foreground/15 py-4 last:border-0">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <span className="text-[0.65rem] font-bold tracking-[0.14em]">{name.toUpperCase()} · @{handle}</span>
        <time className="num text-[0.65rem] text-muted-foreground">{time ? formatDual(time) : "Time not provided"}</time>
      </div>
      <p className="text-sm leading-relaxed">{text}</p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {levels.map((level) => (
          <span key={level} className="rounded border border-foreground/30 px-2 py-0.5 text-[0.65rem] font-bold">{level}</span>
        ))}
        <span className="text-[0.65rem] text-muted-foreground">{tone} · keyword heuristic{manual ? " · manual" : ""}</span>
        {url && <a className="inline-flex items-center gap-1 text-[0.65rem] font-bold tracking-[0.08em] hover:underline" href={url} target="_blank" rel="noreferrer">POST <ExternalLink size={12} /></a>}
      </div>
    </article>
  );
}

function ApiPost({ post }: { post: XPost }) {
  return <PostCard handle={post.handle} name={post.name} text={post.text} time={post.time} url={post.url} levels={post.levels} tone={post.tone} />;
}

export function XSentiment() {
  const { settings } = useSettings();
  const fetchPosts = useServerFn(getXSentiment);
  const query = useQuery({
    queryKey: ["x-sentiment"],
    queryFn: () => fetchPosts(),
    staleTime: 60_000,
    refetchInterval: settings.liveSync ? 60_000 : false,
    refetchIntervalInBackground: false,
  });
  const [paste, setPaste] = usePaste();
  const parsed = useMemo(() => parsePastedPosts(paste), [paste]);
  if (!settings.showXSentiment) return null;
  const status = query.data?.status;
  const connected = status === "ok";

  return (
    <section className="rounded-lg border border-foreground/25 bg-card p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xs tracking-[0.3em] text-muted-foreground">X MARKET SENTIMENT</h2>
          <p className="mt-1 text-[0.65rem] text-muted-foreground">@VolSignals first, then @SpotGamma and @MenthorQpro. Times in ET and PT.</p>
        </div>
        {!query.isPending && <SourceBadge kind={connected ? "posts" : status === "unconfigured" ? "manual" : "unavailable"} />}
      </div>
      {query.isPending && <p className="text-sm text-muted-foreground">Checking the X connection…</p>}
      {status === "unconfigured" && <p className="text-sm">X not connected. Set X_BEARER_TOKEN on the server, or paste posts below. Nothing here is a sample post.</p>}
      {status === "unavailable" && <p className="text-sm">{query.data?.detail ?? "X did not return posts."} Pasted posts below stay manual.</p>}
      {query.isError && <p className="text-sm">X did not return posts.</p>}
      {connected && <p className="text-[0.65rem] text-muted-foreground">{query.data?.pulledAt ? formatDual(query.data.pulledAt) : ""} · recent posts · tone is a keyword heuristic</p>}
      <div className="max-h-[420px] overflow-y-auto border-y border-foreground/20">
        {query.data?.posts.map((post) => <ApiPost key={post.id} post={post} />)}
        {parsed.posts.map((post, index) => <PostCard key={`${post.handle}-${index}`} {...post} manual />)}
      </div>
      <label className="mt-3 block text-[0.65rem] tracking-[0.12em] text-muted-foreground">
        PASTE POSTS OR LEVELS · MANUAL
        <textarea
          className="mt-1 h-24 w-full rounded border border-foreground/30 bg-background p-2 font-mono text-xs text-foreground"
          value={paste}
          onChange={(event) => setPaste(event.target.value)}
          placeholder={'@VolSignals 2026-12-10T15:00:00Z\nSPX 7400 call wall\nhttps://x.com/VolSignals/status/1'}
        />
      </label>
      {parsed.error && <p className="text-xs text-muted-foreground">{parsed.error}</p>}
    </section>
  );
}
