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

test("word lists travel with the card: set, changed and removed on one phone, they follow on the other", () => {
  const a = [w("x"), w("y", 2)], b = [w("x"), w("y", 2)];
  const ta = new ProgressTracker(a, { y: 1 }), tb = new ProgressTracker(b, { y: 1 });
  a[0].extra = { lists: ["Unit 5", "Test"] };
  assert.equal(ta.update(a, 100), true, "a new list on a card is a change");
  const snap = ta.snapshot(a);
  assert.deepEqual(snap.x, [null, 0, 100, ["Unit 5", "Test"]]);
  assert.deepEqual(snap.y, [2, 0, 1], "a card in no list keeps the short form");
  assert.equal(tb.merge(b, snap), true);
  assert.deepEqual(b[0].extra.lists, ["Unit 5", "Test"]);
  assert.equal(tb.update(b, 999), false, "what came from the other phone is not a local change");
  a[0].extra = {};
  assert.equal(ta.update(a, 200), true, "leaving every list is a change too");
  assert.equal(tb.merge(b, ta.snapshot(a)), true);
  assert.ok(!("lists" in b[0].extra));
});

test("progress with lists is cleaned, and an old three-part entry still reads", () => {
  assert.deepEqual(cleanProgress({ a: [1, 0, 3, ["L"]], b: [1, 0, 3], c: [1, 0, 3, [5]], d: [1, 0, 3, "L"] }), { a: [1, 0, 3, ["L"]], b: [1, 0, 3] });
});
