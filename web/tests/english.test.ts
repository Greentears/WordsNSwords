import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { deckLabel, languageInfo } from "../src/core/languages";
import { checkAndMerge, languageOf, textKeys, validate } from "../src/core/newwords";

const read = (n: string) => JSON.parse(readFileSync(new URL(`../../users/_template/en-pl/${n}.json`, import.meta.url), "utf8"));

test("English -> Polish: the deck is known", () => {
  assert.equal(deckLabel("en-pl"), "English → Polish");
  const l = languageInfo("en-pl");
  assert.equal(l.name, "English"); assert.equal(l.translation, "Polish"); assert.equal(l.code, "en");
  assert.equal(languageOf("en-pl"), "en");
  assert.deepEqual(textKeys("en-pl"), ["en", "pl"]);
});

test("the English starter deck is valid and has no tables", () => {
  const data = Object.fromEntries(["words", "verbs", "nouns", "adjectives", "examples", "sentences"].map((n) => [n, read(n)]));
  assert.deepEqual(validate(data, [], "en", ["en", "pl"]), []);
  assert.deepEqual([data.verbs, data.nouns, data.adjectives], [[], [], []]);
  const cards = new Set(data.words.map((w: { word: string }) => w.word));
  assert.deepEqual(new Set(Object.keys(data.examples)), cards);
  assert.ok(data.sentences.every((s: { words: string[] }) => s.words.every((w) => cards.has(w))));
});

test("an answer for the English deck is checked and merged", () => {
  const answer = JSON.stringify({ words: [{ word: "dog", translation: "pies", sentence: "The dog is big.", sentence_translation: "Pies jest duży." }],
    verbs: [], nouns: [], adjectives: [], examples: { dog: [{ en: "A dog.", pl: "Pies." }, { en: "My dog.", pl: "Mój pies." }] }, sentences: [] });
  const r = checkAndMerge({ words: [], verbs: [], nouns: [], adjectives: [], examples: {}, sentences: [] } as never, answer, languageOf("en-pl"), textKeys("en-pl"));
  assert.deepEqual(r.errors, []);
});
