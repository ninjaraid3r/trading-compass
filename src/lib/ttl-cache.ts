type Entry = { at: number; text: string };

/**
 * In-process TTL cache with in-flight dedupe.
 * Failures are not stored, so the next caller can retry immediately.
 */
export function createTtlCache(now: () => number = Date.now) {
  const store = new Map<string, Entry>();
  const inflight = new Map<string, Promise<string>>();

  return {
    async get(key: string, ttlMs: number, load: () => Promise<string>): Promise<string> {
      const hit = store.get(key);
      if (hit && now() - hit.at < ttlMs) return hit.text;
      const pending = inflight.get(key);
      if (pending) return pending;
      const request = load().then((text) => {
        store.set(key, { at: now(), text });
        return text;
      });
      inflight.set(key, request);
      try {
        return await request;
      } finally {
        inflight.delete(key);
      }
    },
  };
}
