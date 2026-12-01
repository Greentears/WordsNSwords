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
