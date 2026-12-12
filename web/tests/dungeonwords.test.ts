import { test } from "node:test";
import assert from "node:assert/strict";
import { wordsNeeded, withWordGate } from "../src/core/dungeonwords";
import { todo } from "../src/core/dungeonmap";

const d = (key: string, kind: string, extra: object = {}) => ({ key, kind, name: key, endless: false, locked: false, unavailable: null, min_level: 1, room: 0, total_rooms: 8, completed: false, in_progress: false, times: 0, best: 0, note: "", description: "", ...extra }) as never;
const list = [d("daily", "daily"), d("cellar", "story"), d("forest", "story"), d("library", "story"), d("citadel", "story"), d("review", "review"), d("tower", "tower", { endless: true })];

test("words each dungeon asks for: 20, then 10 more for each next story dungeon; 50 for the tower", () => {
  assert.deepEqual(["cellar", "forest", "library", "citadel"].map((k) => wordsNeeded(list, k)), [20, 30, 40, 50]);
  assert.equal(wordsNeeded(list, "tower"), 50);
  assert.equal(wordsNeeded(list, "daily"), 20);
  assert.equal(wordsNeeded(list, "review"), 20);
});

test("a dungeon asking for more words than the deck has is locked, with the reason", () => {
  const g = withWordGate(list, 35, 30);
  const by = (k: string) => g.find((x) => x.key === k)!;
  assert.equal(by("forest").locked, false);
  assert.equal(by("library").locked, true);
  assert.equal(by("library").unavailable, "Needs 40 words, you have 35.");
  assert.equal(by("tower").locked, false === (35 >= 50), "the tower needs 50");
  assert.equal(by("tower").unavailable, "Needs 50 words, you have 35.");
  assert.equal(by("cellar").unavailable, null);
});

test("a dungeon already closed by level or by the one before keeps its own reason", () => {
  const closed = [d("cellar", "story"), d("forest", "story", { locked: true, unavailable: "Clear The Cellar first." })];
  const g = withWordGate(closed, 25, 30);
  assert.equal(g[1].unavailable, "Clear The Cellar first.");
  assert.equal(g[1].words_short, true);
});

test("the next goal says words when words are what is missing, level when the level is", () => {
  const next = [d("cellar", "story", { completed: true }), d("forest", "story", { min_level: 4 })];
  const words = todo(withWordGate(next, 25, 10), 0).find((i) => i.kind === "goal")!;
  assert.deepEqual([words.tpl, words.args], ["Next goal: {} words for {}", ["30", "forest"]]);
  const lowLevel = [next[0], d("forest", "story", { min_level: 4, locked: true })];
  const level = todo(withWordGate(lowLevel, 40, 2), 0).find((i) => i.kind === "goal")!;
  assert.equal(level.tpl, "Next goal: level {} for {}");
});
