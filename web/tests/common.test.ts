import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pickCommon, commonLeft, commonAnswer } from "../src/core/common";
import { checkAndMerge, textKeys, languageOf } from "../src/core/newwords";

const bank = (d: string) => JSON.parse(readFileSync(new URL(`../../languages/${d}/common.json`, import.meta.url), "utf8"));
const bk = [1, 2, 3, 4, 5].map((i) => ({ word: `w${i}`, translation: `t${i}` }));

test("picks only words that are missing and not deleted, at most n", () => {
  const p = pickCommon(bk, ["w1"], ["w2"], 10);
  assert.deepEqual(p.map((w) => w.word).sort(), ["w3", "w4", "w5"]);
  assert.equal(pickCommon(bk, [], [], 2).length, 2);
  assert.equal(commonLeft(bk, ["w1", "w2"], []), 3);
  assert.equal(pickCommon(bk, bk.map((w) => w.word), [], 3).length, 0);
});
test("the choice is random but reproducible with a given generator", () => {
  let k = 0; const seq = () => [0.1, 0.9, 0.5, 0.3][k++ % 4];
  const a = pickCommon(bk, [], [], 5, seq).map((w) => w.word); k = 0;
  assert.deepEqual(a, pickCommon(bk, [], [], 5, seq).map((w) => w.word));
});
for (const deck of ["pl-en", "en-pl", "fr-en", "lv-lt", "nl-fr", "en-fr", "ja-fr", "ko-en"]) {
  test(`${deck}: the built-in list passes the same check as an AI answer`, () => {
    const words = bank(deck);
    assert.ok(words.length >= 40);
    const r = checkAndMerge({ words: [], verbs: [], nouns: [], adjectives: [], examples: {}, sentences: [] }, JSON.stringify(commonAnswer(words)), languageOf(deck), textKeys(deck));
    assert.deepEqual(r.errors, []);
    assert.equal(r.counts?.words, words.length);
  });
}
