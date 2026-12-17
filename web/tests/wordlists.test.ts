import { test } from "node:test";
import assert from "node:assert/strict";
import { parseWords, wordToJson, type Word } from "../src/core/deck";
import { activeOfList, addToList, allLists, askableOfList, canonicalName, cleanListName, deleteList, idsOfList, inList, listsOf, matchPasted, removeFromList, renameList, snapshotLists, LIST_NAME_MAX, MAX_LISTS } from "../src/core/wordlists";

const w = (word: string, translation: string, level: number | null = null, extra: Record<string, unknown> = {}): Word =>
  ({ word, translation, sentence: "", sentence_translation: "", level, fails: 0, extra });
const deck = (): Word[] => [w("dom", "house"), w("kot", "cat"), w("pies", "dog", 4), w("iść", "to go / to walk"), w("Łódź", "Lodz (city)")];

test("list names are tidied and cut", () => {
  assert.equal(cleanListName("  Test   Friday  "), "Test Friday");
  assert.equal(cleanListName("x".repeat(100)).length, LIST_NAME_MAX);
  assert.equal(cleanListName("   "), "");
});

test("a card is in a list through extra.lists, and a name is one list whatever its capitals or accents", () => {
  const d = deck();
  assert.equal(addToList(d, [0, 1], "Unit 5"), "ok");
  assert.equal(addToList(d, [2], "unit 5"), "ok");          // same list, the first spelling is kept
  assert.deepEqual(allLists(d), [{ name: "Unit 5", count: 3 }]);
  assert.deepEqual(listsOf(d[2]), ["Unit 5"]);
  assert.equal(canonicalName(d, "UNIT 5"), "Unit 5");
  assert.equal(addToList(d, [0], "Unit 5"), "ok");          // adding twice changes nothing
  assert.deepEqual(listsOf(d[0]), ["Unit 5"]);
  assert.equal(addToList(d, [0], "  "), "empty");
  assert.deepEqual(idsOfList(d, "unit 5"), [0, 1, 2]);
});

test("a card can be in several lists, and lists are sorted by name", () => {
  const d = deck();
  addToList(d, [0], "Zoo"); addToList(d, [0, 1], "animals"); addToList(d, [1], "Éclair");
  assert.deepEqual(listsOf(d[0]), ["Zoo", "animals"]);
  assert.deepEqual(allLists(d).map((l) => l.name), ["animals", "Éclair", "Zoo"]);
});

test("removing, renaming and deleting only touch the names on the cards", () => {
  const d = deck();
  addToList(d, [0, 1, 2], "A"); addToList(d, [1, 3], "B");
  removeFromList(d, [0], "a");
  assert.deepEqual(listsOf(d[0]), []);
  assert.ok(!("lists" in d[0].extra), "an empty list of lists leaves no key behind");
  assert.ok(renameList(d, "A", "B"));                         // renaming onto another list merges them
  assert.deepEqual(allLists(d), [{ name: "B", count: 3 }]);
  assert.deepEqual(listsOf(d[1]), ["B"]);
  assert.equal(renameList(d, "B", " "), false);
  assert.equal(deleteList(d, "B"), 3);
  assert.deepEqual(allLists(d), []);
  assert.equal(d.length, 5, "no card is deleted");
});

test("there is a limit on the number of lists, and an existing list can still be filled", () => {
  const d = deck();
  for (let i = 0; i < MAX_LISTS; i++) assert.equal(addToList(d, [0], `L${i}`), "ok");
  assert.equal(addToList(d, [1], "one too many"), "too-many");
  assert.equal(addToList(d, [1], "L3"), "ok");
});

test("the way back puts every card's lists back", () => {
  const d = deck();
  addToList(d, [0, 1], "A");
  const undo = snapshotLists(d);
  deleteList(d, "A"); addToList(d, [4], "B");
  undo();
  assert.deepEqual(allLists(d), [{ name: "A", count: 2 }]);
  assert.deepEqual(listsOf(d[4]), []);
});

test("lists survive the JSON round trip, and bad data is ignored", () => {
  const d = deck();
  addToList(d, [0], "Unit 5");
  const back = parseWords(JSON.parse(JSON.stringify(d.map(wordToJson))));
  assert.deepEqual(listsOf(back[0]), ["Unit 5"]);
  const odd = w("a", "b", null, { lists: ["ok", 3, "", "OK", null] });
  assert.deepEqual(listsOf(odd), ["ok"]);
  assert.deepEqual(listsOf(w("a", "b", null, { lists: "nope" })), []);
  assert.equal(inList(w("a", "b"), "x"), false);
});

test("askable and active cards of a list", () => {
  const d = deck();
  d.push(w("", "no word")); d.push(w("x", ""));
  addToList(d, [0, 2, 5, 6], "T");
  assert.deepEqual(askableOfList(d, "T"), [0, 2]);            // archived (2) can be asked; empty cards cannot
  assert.deepEqual(activeOfList(d, "T"), [0, 5, 6]);          // the Study chip leaves archived cards out
});

test("pasted words are matched to cards by word or meaning; what is not found comes back", () => {
  const d = deck();
  const r = matchPasted(d, "Dom\nKOT, lodz; to walk\nHouse\nrower\n\nrower");
  assert.deepEqual(r.ids, [0, 1, 4, 3]);                      // house is the same card as dom: not added twice
  assert.deepEqual(r.missing, ["rower"]);
  assert.deepEqual(matchPasted(d, "   ").ids, []);
  assert.deepEqual(matchPasted(d, "to go").ids, [3], "any part of a meaning counts");
  assert.deepEqual(matchPasted(d, "lodz (city)").ids, [], "brackets are not part of the meaning");
  assert.deepEqual(matchPasted(d, "iść, ISC").ids, [3]);
});

import { ARCHIVED, FlashcardDeck } from "../src/core/deck";
import { pickSentences, sentencesWithWords } from "../src/core/sentences";
import { ARCHIVED_LEVEL } from "../src/core/wordlists";

test("the archived level kept in wordlists.ts is the real one", () => assert.equal(ARCHIVED_LEVEL, ARCHIVED));

test("Study shows a list: only its cards, archived ones left out, and it follows a change of the list", () => {
  const d = deck();
  addToList(d, [0, 2, 3], "T");
  const fd = new FlashcardDeck(d);
  assert.equal(fd.setList("t"), 2);
  assert.deepEqual(fd.order, [0, 3]);
  assert.equal(fd.mode, "list");
  addToList(d, [1], "T");
  fd.restart();
  assert.deepEqual(fd.order, [0, 1, 3]);
  fd.setMode("all");
  assert.equal(fd.order.length, 4, "the other categories are not touched (archived is out of All)");
});

test("sentence practice on a list uses only the sentences with its words", () => {
  const sents = [{ pl: "a", en: "a", words: ["dom"] }, { pl: "b", en: "b", words: ["kot", "dom"] }, { pl: "c", en: "c", words: ["pies"] }, { pl: "d", en: "d" }];
  const only = new Set(["dom", "kot"]);
  assert.deepEqual(sentencesWithWords(sents, only).map(([s, n]) => [s.pl, n]), [["a", 1], ["b", 2]]);
  const fd = new FlashcardDeck(deck());
  const got = pickSentences(fd, sents, 10, () => 0.5, only);
  assert.deepEqual(got.map((s) => s.pl).sort(), ["a", "b"]);
  assert.deepEqual(pickSentences(fd, sents, 10, () => 0.5, new Set(["nothing"])), [], "no fallback to other sentences when a list was asked for");
  assert.ok(pickSentences(fd, sents, 2, () => 0.5).length > 0, "without a list the old behaviour stays");
});
