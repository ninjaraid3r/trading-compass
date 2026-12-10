import { createServerFn } from "@tanstack/react-start";
import { extractLevels, keywordTone, WATCHED_ACCOUNTS, type KeywordTone, type WatchedHandle } from "./x-posts";

export type XPost = {
  id: string;
  handle: WatchedHandle;
  name: string;
  text: string;
  time: string | null;
  url: string;
  levels: string[];
  tone: KeywordTone;
  toneBasis: "keyword heuristic";
};

export type XSentiment = {
  status: "ok" | "unconfigured" | "unavailable";
  detail: string | null;
  pulledAt: string;
  posts: XPost[];
};

const CACHE_MS = 60_000;
let cache: { at: number; value: XSentiment } | null = null;

function empty(status: XSentiment["status"], detail: string | null): XSentiment {
  return { status, detail, pulledAt: new Date().toISOString(), posts: [] };
}

function watched(username: string) {
  return WATCHED_ACCOUNTS.find((account) => account.handle.toLowerCase() === username.toLowerCase()) ?? null;
}

async function xJson(path: string, token: string): Promise<{ status: number; body: unknown }> {
  const response = await fetch(`https://api.x.com${path}`, {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
  });
  const body = await response.json().catch(() => null);
  return { status: response.status, body };
}

function postsFromUser(user: { id?: string; username?: string; name?: string }, payload: unknown): XPost[] {
  const account = user.username ? watched(user.username) : null;
  if (!account || !user.id) return [];
  const rows = (payload as { data?: { id?: string; text?: string; created_at?: string }[] } | null)?.data ?? [];
  return rows.flatMap((row) => {
    if (!row.id || !row.text) return [];
    const time = row.created_at && !Number.isNaN(new Date(row.created_at).getTime()) ? new Date(row.created_at).toISOString() : null;
    return [{
      id: row.id,
      handle: account.handle,
      name: account.name,
      text: row.text,
      time,
      url: `https://x.com/${account.handle}/status/${row.id}`,
      levels: extractLevels(row.text),
      tone: keywordTone(row.text),
      toneBasis: "keyword heuristic" as const,
    }];
  });
}

/** Recent posts for the three watched accounts. No token means no posts, not sample posts. */
export const getXSentiment = createServerFn({ method: "GET" }).handler(async (): Promise<XSentiment> => {
  const token = process.env["X_BEARER_TOKEN"]?.trim();
  if (!token) return empty("unconfigured", "X_BEARER_TOKEN is not set on the server.");
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.value;
  try {
    const names = WATCHED_ACCOUNTS.map((account) => account.handle).join(",");
    const users = await xJson(`/2/users/by?usernames=${names}&user.fields=username,name`, token);
    if (users.status === 401 || users.status === 403) return empty("unavailable", "The X credential was not accepted.");
    if (users.status === 429) return empty("unavailable", "X rate limit reached.");
    if (users.status !== 200) return empty("unavailable", "X did not return the accounts.");
    const list = (users.body as { data?: { id?: string; username?: string; name?: string }[] } | null)?.data ?? [];
    const batches = await Promise.all(list.map(async (user) => {
      if (!user.id) return [] as XPost[];
      const tweets = await xJson(`/2/users/${user.id}/tweets?max_results=5&exclude=retweets,replies&tweet.fields=created_at`, token);
      if (tweets.status !== 200) return [] as XPost[];
      return postsFromUser(user, tweets.body);
    }));
    const order = new Map(WATCHED_ACCOUNTS.map((account, index) => [account.handle, index]));
    const posts = batches.flat().sort((a, b) => (order.get(a.handle) ?? 0) - (order.get(b.handle) ?? 0) || (b.time ?? "").localeCompare(a.time ?? ""));
    const value: XSentiment = posts.length
      ? { status: "ok", detail: null, pulledAt: new Date().toISOString(), posts }
      : empty("unavailable", "X returned none of the watched accounts.");
    cache = { at: Date.now(), value };
    return value;
  } catch {
    return empty("unavailable", "X did not return posts.");
  }
});
