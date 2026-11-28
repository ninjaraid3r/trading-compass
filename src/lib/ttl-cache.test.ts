import assert from "node:assert/strict";
import { test } from "node:test";
import { createTtlCache } from "./ttl-cache";

test("concurrent readers share one load and a warm key does not load again", async () => {
  let now = 1_000;
  let loads = 0;
  const cache = createTtlCache(() => now);
  const load = () => {
    loads += 1;
    return Promise.resolve("quote");
  };
  const [first, second] = await Promise.all([
    cache.get("es", 20_000, load),
    cache.get("es", 20_000, load),
  ]);
  assert.equal(first, "quote");
  assert.equal(second, "quote");
  assert.equal(loads, 1);
  await cache.get("es", 20_000, load);
  assert.equal(loads, 1);
  now += 20_000;
  await cache.get("es", 20_000, load);
  assert.equal(loads, 2);
});

test("a failed load is not cached", async () => {
  let fail = true;
  const cache = createTtlCache(() => 0);
  await assert.rejects(
    cache.get("es", 20_000, () =>
      fail ? Promise.reject(new Error("down")) : Promise.resolve("ok"),
    ),
  );
  fail = false;
  assert.equal(await cache.get("es", 20_000, () => Promise.resolve("ok")), "ok");
});
