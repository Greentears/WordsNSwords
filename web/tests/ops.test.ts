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

test("a card edited in the middle of a quiz is checked against the new meaning", async () => {
  const { QuizSession } = await import("../src/core/quiz");
  const d = new FlashcardDeck([w("a", "old"), w("b", "bee")]);
  const q = new QuizSession(d, [0, 1], false, true);   // the word is shown, the meaning is typed
  // what App.editCard does: the card in the deck is replaced by the edited one
  d.words[0] = applyOps([d.words[0]], [{ t: 1, op: "edit", word: "a", translation: "new" }])[0];
  assert.equal(q.submit("old")?.ok, false, "the old meaning is wrong now");
  q.next();
  d.words[1] = applyOps([d.words[1]], [{ t: 2, op: "edit", word: "b", translation: "wasp" }])[0];
  assert.equal(q.submit("wasp")?.ok, true, "the new meaning is accepted");
});

test("clearing the failed marks: one card, all cards, and the way back", () => {
  const f = (word: string, fails: number): Word => ({ ...w(word), fails });
  const d = new FlashcardDeck([f("a", 3), f("b", 1), f("c", 0)]);
  let saved = 0; d.onSave = () => { saved++; };
  d.setMode("failed");
  assert.deepEqual(d.order, [0, 1], "worst first");
  assert.equal(d.clearFails(2), null, "a card without failures has nothing to clear");
  const undo = d.clearFails(0)!;
  assert.equal(d.words[0].fails, 0);
  assert.deepEqual(d.order, [1], "it leaves the Failed list");
  assert.ok(saved > 0, "the change is saved");
  undo();
  assert.equal(d.words[0].fails, 3);
  assert.deepEqual(d.order, [0, 1], "and comes back in the same place");
  const undoAll = d.clearAllFails()!;
  assert.deepEqual(d.words.map((x) => x.fails), [0, 0, 0]);
  assert.deepEqual(d.order, []);
  undoAll();
  assert.deepEqual(d.words.map((x) => x.fails), [3, 1, 0]);
  assert.deepEqual(d.order, [0, 1]);
  assert.equal(new FlashcardDeck([f("z", 0)]).clearAllFails(), null);
});
