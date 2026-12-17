import assert from "node:assert/strict";
import { test } from "node:test";
import { extractLevels, keywordTone, parsePastedPosts } from "./x-posts";

test("price tags keep tickers and drop years and percents", () => {
  const tags = extractLevels("Watch SPX 7,400 and ES 7425.50 into 2026. VIX 18.5. A 12% move is not a level. call wall at 5800.");
  assert.deepEqual(tags, ["SPX 7400", "ES 7425.5", "VIX 18.5", "5800"]);
});

test("keyword tone is bullish, bearish, or neutral when both or neither match", () => {
  assert.equal(keywordTone("bid the dip and rally"), "bullish");
  assert.equal(keywordTone("fade the bounce and sell-off"), "bearish");
  assert.equal(keywordTone("bid then fade it"), "neutral");
  assert.equal(keywordTone("the close was quiet"), "neutral");
});

test("pasted JSON and handle blocks keep Dan first and parse levels", () => {
  const json = parsePastedPosts(JSON.stringify([
    { account: "SpotGamma", text: "put wall 6500", url: "https://x.com/SpotGamma/status/2", time: "2026-12-10T15:00:00Z" },
    { handle: "@VolSignals", text: "SPX 7400 is the call wall", url: "https://x.com/VolSignals/status/1", time: "2026-12-10T16:00:00Z" },
  ]));
  assert.equal(json.error, null);
  assert.deepEqual(json.posts.map((post) => post.handle), ["VolSignals", "SpotGamma"]);
  assert.deepEqual(json.posts[0]?.levels, ["SPX 7400"]);
  assert.equal(json.posts[0]?.name, "Dan");

  const blocks = parsePastedPosts("@MenthorQpro 2026-12-10T18:00:00Z\nNQ 21000 downside\nhttps://x.com/MenthorQpro/status/9");
  assert.equal(blocks.posts[0]?.handle, "MenthorQpro");
  assert.deepEqual(blocks.posts[0]?.levels, ["NQ 21000"]);
  assert.equal(blocks.posts[0]?.tone, "bearish");
  assert.equal(parsePastedPosts("just some notes").error, "No posts from VolSignals, SpotGamma, or Menthor Q were found.");
});
