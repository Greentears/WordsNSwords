import test from "node:test";
import assert from "node:assert/strict";
import { ProgressTracker, cleanProgress, mergeProgress, sameProgress } from "../src/core/progress";
import { compactOps, sameOps } from "../src/core/ops";
import type { Word } from "../src/core/deck";

const w = (word: string, level: number | null = null, fails = 0): Word => ({ word, translation: "t", sentence: "", sentence_translation: "", level, fails, extra: {} });

test("the newer entry wins, card by card; a tie is decided the same way everywhere", () => {
  const a = { x: [1, 0, 10] as [number, number, number], y: [2, 0, 5] as [number, number, number] };
  const b = { x: [3, 1, 20] as [number, number, number], z: [0, 0, 1] as [number, number, number] };
  assert.deepEqual(mergeProgress(a, b), { x: [3, 1, 20], y: [2, 0, 5], z: [0, 0, 1] });
  assert.deepEqual(mergeProgress(b, a), mergeProgress(a, b));
  const t1 = { k: [1, 0, 5] as [number, number, number] }, t2 = { k: [2, 0, 5] as [number, number, number] };
  assert.deepEqual(mergeProgress(t1, t2), mergeProgress(t2, t1));
  assert.ok(sameProgress(a, { ...a }));
  assert.deepEqual(cleanProgress({ a: [1, 0, 3], b: "x", c: [1, 2] }), { a: [1, 0, 3] });
});

test("only cards whose level or fails changed get a time", () => {
  const words = [w("a"), w("b", 2, 1)];
  const t = new ProgressTracker(words);
  assert.equal(t.update(words, 100), false, "nothing changed yet");
  words[0].level = 1;
  assert.equal(t.update(words, 200), true);
  assert.deepEqual(t.snapshot(words), { a: [1, 0, 200], b: [2, 1, 1] }, "an old card without a time counts as time 1; new untouched cards are left out");
  words.push(w("c"));
  assert.equal(t.update(words, 300), false, "a new card with no progress is not a change");
});

test("merging takes newer entries and keeps newer local ones", () => {
  const words = [w("a", 1), w("b", 2), w("c")];
  const t = new ProgressTracker(words, { a: 50 });
  const changed = t.merge(words, { a: [3, 0, 60], b: [0, 4, 1], c: [1, 0, 9] });
  assert.equal(changed, true);
  assert.deepEqual(words.map((x) => [x.level, x.fails]), [[3, 0], [2, 0], [1, 0]]);
  assert.equal(t.update(words, 999), false, "what came from the other phone is not a local change");
  assert.deepEqual(t.snapshot(words), { a: [3, 0, 60], b: [2, 0, 1], c: [1, 0, 9] });
});

test("deletions and edits are kept in their shortest form", () => {
  const ops = compactOps([
    { t: 1, op: "del", word: "a" }, { t: 2, op: "restore", word: "a" }, { t: 3, op: "del", word: "a" },
    { t: 4, op: "edit", word: "b", translation: "x" }, { t: 5, op: "edit", word: "b", translation: "y", sentence: "s" },
  ]);
  assert.deepEqual(ops, [{ t: 3, op: "del", word: "a" }, { t: 5, op: "edit", word: "b", translation: "y", sentence: "s" }]);
  assert.ok(sameOps(ops, [{ t: 5, op: "edit", word: "b", translation: "y", sentence: "s" }, { t: 3, op: "del", word: "a" }]));
});
