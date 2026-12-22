import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CEFR, isLevel, knownSample, levelText, themeRequest, withKnownWords, withLevel } from "../src/core/prompt";

test("levels", () => {
  assert.deepEqual(CEFR.map((l) => l.id), ["A1", "A2", "B1", "B2", "C1", "C2"]);
  assert.ok(isLevel("B1") && !isLevel("") && !isLevel("D9") && !isLevel(3));
  assert.match(levelText("A1"), /^A1 \(beginner: /);
});

test("the level replaces the default level of the example sentences", () => {
  const p = 'a sentence, level A2-B1" and "<another sentence, level A2-B1>"';
  assert.equal(withLevel(p, "C1"), 'a sentence, level C1" and "<another sentence, level C1>"');
  assert.equal(withLevel(p, ""), p);
});

test("the request for words by theme", () => {
  const t = themeRequest({ language: "Polish", theme: ' at the "doctor"\n ', count: 12.7, level: "A2", have: ["kot", "pies"] });
  assert.match(t, /exactly 12 Polish words on the theme "at the doctor" suited to a learner at level A2 \(elementary/);
  assert.match(t, /Do not choose any of the words I already have: kot, pies\./);
  assert.doesNotMatch(themeRequest({ language: "Polish", theme: "x", count: 5, level: "", have: [] }), /already have|suited to/);
  assert.match(themeRequest({ language: "Polish", theme: "x", count: 999, level: "", have: [] }), /exactly 40 /);
});

test("sentences can use the words I already have", () => {
  const deck = ["kot", "pies", "dom", "iść", "czytać", "ładny", "woda", "chleb", "okno", "kot"];
  const sample = knownSample(deck, ["Pies", "nowy"], 5, () => 0.3);
  assert.equal(sample.length, 5);
  assert.ok(!sample.includes("pies") && new Set(sample).size === 5, "no duplicates and not the words being added");
  for (const deckId of ["pl-en", "fr-en", "en-pl", "lv-lt", "nl-fr", "en-fr", "ja-fr", "ko-en"]) {
    const prompt = readFileSync(new URL(`../../languages/${deckId}/prompt.txt`, import.meta.url), "utf8");
    const out = withKnownWords(prompt, sample.concat(["a", "b", "c"]));
    assert.match(out, /SENTENCES WITH WORDS I ALREADY HAVE:/);
    assert.match(out, /Cards I already have: .*kot|Cards I already have: /);
    assert.ok(out.indexOf("SENTENCES WITH WORDS I ALREADY HAVE") < out.indexOf("WORDS:\n{WORDS}"), deckId + ": the note comes before the word list");
  }
  assert.equal(withKnownWords("x WORDS:\n{WORDS}", ["kot", "pies"]), "x WORDS:\n{WORDS}", "a very short list adds nothing");
});
