import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { deckLabel, languageInfo } from "../src/core/languages";
import { checkAndMerge, languageOf, textKeys } from "../src/core/newwords";
import { languageTag, translationTag } from "../src/core/speech";
import { starterFolders } from "../src/repo";

const readIn = (dir: string, n: string) => JSON.parse(readFileSync(new URL(`../../users/_template/en-fr/${dir}${n}.json`, import.meta.url), "utf8"));
const read = (n: string) => readIn("", n);
const common = JSON.parse(readFileSync(new URL("../../languages/en-fr/common.json", import.meta.url), "utf8"));

test("English -> French: the deck is known", () => {
  assert.equal(deckLabel("en-fr"), "English → French");
  const l = languageInfo("en-fr");
  assert.equal(l.name, "English"); assert.equal(l.translation, "French"); assert.equal(l.code, "en");
  assert.equal(languageOf("en-fr"), "en");
  assert.deepEqual(textKeys("en-fr"), ["en", "fr"]);
  assert.equal(translationTag("en-fr"), "fr-FR");
  assert.ok(languageTag("en-fr").startsWith("en"));
});

test("English -> French starter deck: every card has a French meaning, a sentence and two more examples", () => {
  const words = read("words"), examples = read("examples");
  assert.ok(words.length >= 50, "about 60 cards");
  assert.equal(new Set(words.map((w: { word: string }) => w.word)).size, words.length, "no card twice");
  for (const w of words) {
    assert.ok(w.translation.trim() && w.sentence_translation.trim(), w.word + ": French text");
    assert.ok(w.sentence.toLowerCase().includes(w.word.toLowerCase()), `${w.word}: the sentence uses the word: ${w.sentence}`);
    assert.equal(examples[w.word]?.length, 2, w.word + ": two more examples");
    for (const e of examples[w.word]) assert.ok(e.en.trim() && e.fr.trim());
  }
  assert.deepEqual(Object.keys(examples).sort(), words.map((w: { word: string }) => w.word).sort(), "examples for exactly these cards");
  for (const n of ["verbs", "nouns", "adjectives"]) assert.deepEqual(read(n), [], "English has no tables");
});

test("English -> French: the practice sentences only use cards of the deck", () => {
  const cards = new Set(read("words").map((w: { word: string }) => w.word));
  const sentences = read("sentences");
  assert.ok(sentences.length >= 8);
  for (const s of sentences) {
    assert.ok(s.en && s.fr && s.words.length >= 2, s.en);
    for (const w of s.words) assert.ok(cards.has(w), `${s.en}: "${w}" is not a card`);
  }
});

test("English -> French: the common words add something new, and the whole deck passes the AI-answer check", () => {
  const cards = new Set(read("words").map((w: { word: string }) => w.word));
  assert.ok(common.length >= 50);
  assert.deepEqual(common.filter((w: { word: string }) => cards.has(w.word)).map((w: { word: string }) => w.word), [], "no overlap with the starter");
  const answer = JSON.stringify({ words: read("words"), verbs: [], nouns: [], adjectives: [], examples: read("examples"), sentences: read("sentences") });
  const r = checkAndMerge({ words: [], verbs: [], nouns: [], adjectives: [], examples: {}, sentences: [] }, answer, "en", ["en", "fr"]);
  assert.deepEqual(r.errors, []);
});

test("the starter list follows the level: A1 or none = the deck's own, A2 = a2, B1 and above = b1 then a2", () => {
  assert.deepEqual(starterFolders(""), []);
  assert.deepEqual(starterFolders("A1"), []);
  assert.deepEqual(starterFolders("A2"), ["a2"]);
  assert.deepEqual(starterFolders("B1"), ["b1", "a2"]);
  for (const l of ["B2", "C1", "C2"]) assert.deepEqual(starterFolders(l), ["b2", "b1", "a2"]);
});

for (const dir of ["a2/", "b1/"]) {
  test(`English -> French ${dir.slice(0, -1).toUpperCase()} list: complete, consistent, new words only`, () => {
    const words = readIn(dir, "words"), examples = readIn(dir, "examples"), sentences = readIn(dir, "sentences");
    const others = new Set([...read("words"), ...common, ...(dir === "b1/" ? readIn("a2/", "words") : [])].map((w: { word: string }) => w.word));
    assert.ok(words.length >= 40, "about 45 cards");
    assert.equal(new Set(words.map((w: { word: string }) => w.word)).size, words.length, "no card twice");
    for (const w of words) {
      assert.ok(w.translation.trim() && w.sentence_translation.trim(), w.word + ": French text");
      assert.ok(w.sentence.toLowerCase().includes(w.word.toLowerCase()), `${w.word}: the sentence uses the word: ${w.sentence}`);
      assert.equal(examples[w.word]?.length, 2, w.word + ": two more examples");
      assert.ok(!others.has(w.word), `${w.word}: already in an easier list or the common words`);
    }
    assert.deepEqual(Object.keys(examples).sort(), words.map((w: { word: string }) => w.word).sort(), "examples for exactly these cards");
    const cards = new Set(words.map((w: { word: string }) => w.word));
    assert.ok(sentences.length >= 8);
    for (const s of sentences) for (const w of s.words) assert.ok(cards.has(w), `${s.en}: "${w}" is not a card of this list`);
    for (const n of ["verbs", "nouns", "adjectives"]) assert.deepEqual(readIn(dir, n), []);
    const answer = JSON.stringify({ words, verbs: [], nouns: [], adjectives: [], examples, sentences });
    assert.deepEqual(checkAndMerge({ words: [], verbs: [], nouns: [], adjectives: [], examples: {}, sentences: [] }, answer, "en", ["en", "fr"]).errors, []);
  });
}
