import { test } from "node:test";
import assert from "node:assert/strict";
import { FlashcardDeck, orderedCategories, parseWords } from "../src/core/deck";

const mk = (n: number) => parseWords(Array.from({ length: n }, (_, i) => ({ word: `w${i}`, translation: `t${i}` })));
const rng = () => { let x = 7; return () => (x = (x * 16807) % 2147483647) / 2147483647; };
const names = (d: FlashcardDeck) => d.order.map((i) => d.words[i].word);

test("a shuffle is kept when the list is opened again", () => {
  const d = new FlashcardDeck(mk(12), rng());
  const saved: Record<string, string[]>[] = [];
  d.onOrders = (o) => saved.push(JSON.parse(JSON.stringify(o)));
  d.shuffle();
  const shuffled = names(d);
  assert.notDeepEqual(shuffled, mk(12).map((w) => w.word));
  assert.ok(d.isShuffled && saved.length === 1);
  d.setMode("level1"); d.setMode("all");                       // leave and come back
  assert.deepEqual(names(d), shuffled);
  const d2 = new FlashcardDeck(mk(12), rng()); d2.savedOrders = saved[0]; d2.setMode("all");   // after the app was closed
  assert.deepEqual(names(d2), shuffled);
  d.restart(); assert.deepEqual(names(d), shuffled);          // restart goes to the first card, not to the old order
  d.shuffle();                                                 // pressed again: a new shuffle, never back to the normal order
  assert.ok(d.isShuffled); assert.deepEqual([...names(d)].sort(), mk(12).map((w) => w.word).sort());
});

test("cards added later come after the shuffled ones; deleted ones vanish", () => {
  const d = new FlashcardDeck(mk(5), rng()); d.shuffle();
  const was = names(d);
  d.words = mk(7); d.setMode("all");
  assert.deepEqual(names(d).slice(0, 5), was); assert.deepEqual(names(d).slice(5), ["w5", "w6"]);
  d.words = mk(4); d.setMode("all");
  assert.deepEqual(names(d), was.filter((w) => w !== "w4"));
});

test("categories: saved order first, missing ones after in the usual order, junk ignored", () => {
  assert.deepEqual(orderedCategories([]).slice(0, 3), ["all", "level0", "level1"]);
  assert.deepEqual(orderedCategories(["level1", "bogus", "level1", "new"]).slice(0, 4), ["level1", "new", "all", "level0"]);
  assert.equal(orderedCategories(["level1"]).length, 9);
  assert.equal(orderedCategories([]).at(-1), "lists");                       // My lists sits last until it is moved
  assert.equal(orderedCategories(["lists", "new"])[0], "lists");              // ... and can be moved to the front
  assert.deepEqual(orderedCategories(["lists"]).slice(0, 3), ["lists", "all", "level0"]);
});
