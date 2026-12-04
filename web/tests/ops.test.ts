import { test } from "node:test";
import assert from "node:assert/strict";
import { applyOps, cleanOps, deletedWords, stripDeleted, unionOps, type Op } from "../src/core/ops";
import { FlashcardDeck, type Word } from "../src/core/deck";

const w = (word: string, translation = "t"): Word => ({ word, translation, sentence: "s", sentence_translation: "st", level: null, fails: 0, extra: {} });

test("latest delete / restore decides", () => {
  const ops: Op[] = [{ t: 1, op: "del", word: "a" }, { t: 2, op: "del", word: "b" }, { t: 3, op: "restore", word: "a" }];
  assert.deepEqual([...deletedWords(ops)], ["b"]);
  assert.deepEqual(applyOps([w("a"), w("b"), w("c")], ops).map((x) => x.word), ["a", "c"]);
});

test("edits change only the given fields, the latest wins, the word stays", () => {
  const ops: Op[] = [{ t: 1, op: "edit", word: "a", translation: "one" }, { t: 2, op: "edit", word: "a", translation: " two ", sentence: "" }];
  const [r] = applyOps([w("a")], ops);
  assert.equal(r.translation, "two");
  assert.equal(r.sentence, "");
  assert.equal(r.sentence_translation, "st");
  assert.equal(r.word, "a");
  assert.equal(applyOps([w("a")], [{ t: 1, op: "edit", word: "a", translation: "  " }])[0].translation, "t");
});

test("union keeps every entry once, oldest first; junk is dropped", () => {
  const a: Op = { t: 2, op: "del", word: "a" }, b: Op = { t: 1, op: "edit", word: "a", translation: "x" };
  assert.deepEqual(unionOps([a], [b, a]), [b, a]);
  assert.deepEqual(cleanOps([a, { t: "x" }, null, { t: 1, op: "zap", word: "a" }]), [a]);
  assert.deepEqual(cleanOps("nope"), []);
});

test("tables lose what belongs to a deleted card", () => {
  const t = { words: [{ word: "a" }, { word: "b" }], verbs: [{ card: "a" }, { card: "b" }], nouns: [{ card: "a" }], adjectives: [], examples: { a: [{}], b: [{}] }, sentences: [{ words: ["a", "b"] }, { words: ["b"] }] };
  const r = stripDeleted(t, new Set(["a"]));
  assert.deepEqual(r.words, [{ word: "b" }]);
  assert.deepEqual(r.verbs, [{ card: "b" }]);
  assert.deepEqual(r.nouns, []);
  assert.deepEqual(Object.keys(r.examples), ["b"]);
  assert.deepEqual(r.sentences, [{ words: ["b"] }]);
  assert.equal(stripDeleted(t, new Set()), t);
});

test("removeWord / restoreWord keep the lists in step", () => {
  const d = new FlashcardDeck([w("a"), w("b"), w("c"), w("d")]);
  d.index = 2; // c
  const r = d.removeWord(1); // b, before the current card
  assert.deepEqual(d.words.map((x) => x.word), ["a", "c", "d"]);
  assert.equal(d.current.word, "c");
  d.restoreWord(r);
  assert.deepEqual(d.words.map((x) => x.word), ["a", "b", "c", "d"]);
  assert.deepEqual(d.order, [0, 1, 2, 3]);
  assert.equal(d.current.word, "b");
  d.index = 3;
  const last = d.removeWord(3);
  assert.equal(d.current.word, "c");
  d.restoreWord(last);
  assert.equal(d.current.word, "d");
});
