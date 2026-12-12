import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { checkAndMerge, languageOf, type DeckData } from "../src/core/newwords";

const { bases, cases } = JSON.parse(readFileSync(new URL("./newwords_cases.json", import.meta.url), "utf8")) as {
  bases: Record<string, DeckData>;
  cases: { deck: string; name: string; text: string; errors: string[]; counts: Record<string, number>; result: DeckData }[];
};

for (const c of cases) {
  test(`new words: ${c.name} matches the Python code`, () => {
    const r = checkAndMerge(JSON.parse(JSON.stringify(bases[c.deck])), c.text, languageOf(c.deck));
    if (c.name === "not json" || c.name === "empty") {
      assert.equal(r.errors.length, 1);                      // the JSON parser's own wording differs by language
      assert.match(r.errors[0], /not valid JSON/);
      return;
    }
    assert.deepEqual(r.errors, c.errors);
    if (!c.errors.length) {
      assert.deepEqual(r.counts, c.counts);
      assert.deepEqual(r.deck, c.result);
    }
  });
}

test("a mangled answer (curly quotes, escaped brackets, wrong nesting) is repaired", async () => {
  const { parseAnswer, validate } = await import("../src/core/newwords");
  const bad = "```json\n{“words”: {\"word\": \"le brouhaha\", \"translation\": \"uproar\", \"sentence\": \"Quel bruit.\", \"sentence_translation\": \"What noise.\"},\n" +
    " \"verbs\": [], \"nouns\": {\"card\": \"le brouhaha\", \"nouns\": {\"lemma\": \"brouhaha\", \"gender\": \"m\", \"singular\": \"le brouhaha\", \"plural\": null}},\n" +
    " \"adjectives\": ,\n \"examples\": {\"le brouhaha\": {\"fr\": \"Un brouhaha.\", \"en\": \"A din.\"}},\n" +
    " \"sentences\": \\[{\"fr\": \"Quel brouhaha.\", \"en\": \"What a din.\", \"words\": [\"le brouhaha\"]}\\]}\n```";
  const r = parseAnswer(bad);
  assert.equal(r.error, undefined);
  assert.deepEqual(validate(r.data, [], "fr"), []);
  assert.ok(Array.isArray((r.data as any).nouns[0].nouns));
  assert.ok(Array.isArray((r.data as any).examples["le brouhaha"]));
  assert.deepEqual((r.data as any).adjectives, []);
});

test("a paste with text around the code block, escaped brackets or a cut-off end", async () => {
  const { parseAnswer } = await import("../src/core/newwords");
  const a = parseAnswer('Here you go:\n```json\n{"words": []}\n```\nHope it helps!');
  assert.equal(a.error, undefined);
  assert.deepEqual((a.data as any).words, []);
  const b = parseAnswer('{ "words": \\[ {"word": "a", "sentence\\_translation": "b"} \\] }');
  assert.equal(b.error, undefined);
  assert.equal((b.data as any).words[0].sentence_translation, "b");
  const c = parseAnswer('{ "words": [ {"word": "a", "translation": "b", "sentence": "c');
  assert.match(c.error!, /cut off/);
});

test("over 8 words the prompt asks for a text file", async () => {
  const { fileNote } = await import("../src/core/newwords");
  assert.equal(fileNote(8), "");
  assert.match(fileNote(9), /LONG LIST \(9 words\).*new_words\.txt/);
});

import { dropWords, reviewAnswer } from "../src/core/newwords";
const Q7 = ["a", "b", "c", "d", "e", "f", "g"];
const answer = { words: [{ word: "kot", translation: "cat" }, { word: "pić", translation: "to drink" }, { word: "pies", translation: "dog" }],
  verbs: [{ card: "pić", verbs: [{ infinitive: "pić", aspect: "imperfective", forms: ["1", "2", "3", "4", "5", "6"] }] }],
  nouns: [{ card: "kot", nouns: [{ lemma: "kot", gender: "m", singular: Q7, plural: Q7 }] }],
  examples: { kot: [{ pl: "Kot śpi.", en: "The cat sleeps." }], pies: [{ pl: "Pies biega.", en: "The dog runs." }] },
  sentences: [{ pl: "Kot pije.", en: "The cat drinks.", words: ["kot", "pić"] }] };

test("review: lists the new cards, counts the ones already there, adds nothing", () => {
  const r = reviewAnswer(["pies"], JSON.stringify(answer));
  assert.ok("data" in r);
  if (!("data" in r)) return;
  assert.deepEqual(r.fresh, [{ word: "kot", translation: "cat" }, { word: "pić", translation: "to drink" }]);
  assert.equal(r.skipped, 1);
  const bad = reviewAnswer([], "not json");
  assert.ok(bad.errors.length && !("data" in bad));
  assert.ok(reviewAnswer([], JSON.stringify({ ...answer, verbs: [{ card: "nope", verbs: [] }] })).errors.length, "the same checks as adding");
});

test("review: a removed card takes its table and examples with it, the rest still passes the check", () => {
  const rest = dropWords(answer, ["kot"]) as Record<string, unknown>;
  assert.deepEqual((rest.words as { word: string }[]).map((w) => w.word), ["pić", "pies"]);
  assert.deepEqual(rest.nouns, []);
  assert.deepEqual(Object.keys(rest.examples as object), ["pies"]);
  assert.deepEqual(rest.sentences, [], "the sentence that uses the card goes too");
  assert.equal(reviewAnswer([], JSON.stringify(rest)).errors.length, 0, "no table is left without its card");
  assert.equal(dropWords(answer, []), answer);
  const none = dropWords(answer, ["kot", "pić", "pies"]) as Record<string, unknown>;
  assert.deepEqual(none.words, []);
});
