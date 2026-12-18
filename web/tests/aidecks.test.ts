import { test } from "node:test";
import assert from "node:assert/strict";
import { AI_LANGUAGES, aiDeckId, aiDecksAvailable, batchPrompt, makeDeck, pairProblem, phoneLanguage, setAiProvider, STARTER_THEMES, type AiProvider } from "../src/core/aidecks";
import { deckLabel, languageInfo } from "../src/core/languages";
import { checkAndMerge, emptyDeck, languageOf, textKeys } from "../src/core/newwords";
import { features } from "../src/features";

test("the deck maker is off: the switch is false and no AI is registered", () => {
  assert.equal(features.aiDecks, false);
  assert.equal(aiDecksAvailable(), false);
});

test("the phone language is the default, English when it is not one we make decks for", () => {
  assert.equal(phoneLanguage("fr-BE"), "fr");
  assert.equal(phoneLanguage("nb-NO"), "no");
  assert.equal(phoneLanguage("xx-YY"), "en");
  assert.equal(phoneLanguage(""), "en");
});

test("language pairs: a deck id, no same language twice, names and letters for any language", () => {
  assert.equal(aiDeckId("es", "fr"), "es-fr");
  assert.equal(pairProblem("es", "es"), "Choose two different languages.");
  assert.equal(pairProblem("es", "zz"), "Choose a language from the list.");
  assert.equal(pairProblem("es", "fr"), "");
  assert.equal(new Set(AI_LANGUAGES.map((l) => l.code)).size, AI_LANGUAGES.length, "codes are unique");
  const info = languageInfo("es-fr");
  assert.equal(info.name, "Spanish"); assert.equal(info.translation, "French"); assert.ok(info.letters.includes("ñ"));
  assert.equal(languageInfo("pl-en").name, "Polish");
  assert.equal(deckLabel("de-es"), "German → Spanish");
  assert.equal(deckLabel("pl-en"), "Polish → English");
});

test("a deck of another language is checked as cards only; the five old languages keep their rules", () => {
  assert.equal(languageOf("es-fr"), "en"); assert.equal(languageOf("ja-en"), "en");
  assert.equal(languageOf("pl-en"), "pl"); assert.equal(languageOf("fr-en"), "fr"); assert.equal(languageOf("lv-lt"), "lv"); assert.equal(languageOf("nl-fr"), "nl"); assert.equal(languageOf("en-fr"), "en");
  assert.deepEqual(textKeys("es-fr"), ["es", "fr"]);
});

test("the batch prompt names both languages, the theme, the level and the words to avoid", () => {
  const p = batchPrompt({ learn: "es", spoken: "fr", level: "B1", theme: "food and drink", count: 8, have: ["casa", "agua"] });
  assert.match(p, /Spanish -> French vocabulary deck/);
  assert.match(p, /"es": "<Spanish>", "fr": "<French>"/);
  assert.match(p, /exactly 8 Spanish words on the theme "food and drink"/);
  assert.match(p, /level B1/); assert.doesNotMatch(p, /level A2-B1/);
  assert.match(p, /casa, agua/); assert.doesNotMatch(p, /\{WORDS\}/);
});

/** A fake AI: answers each theme with valid JSON for two words; `bad` themes answer garbage the first `badTimes` times. */
function fakeAi(opts: { bad?: string[]; badTimes?: number; fail?: boolean } = {}) {
  const calls: string[] = []; const tries: Record<string, number> = {};
  const provider: AiProvider = { name: "fake", ready: () => true, async complete(prompt) {
    calls.push(prompt);
    if (opts.fail) throw new Error("offline");
    const theme = STARTER_THEMES.find((t) => prompt.includes(`"${t}"`))!;
    tries[theme] = (tries[theme] ?? 0) + 1;
    if (opts.bad?.includes(theme) && tries[theme] <= (opts.badTimes ?? 99)) return "sorry, I cannot do that";
    const i = STARTER_THEMES.indexOf(theme);
    const w = (n: number) => ({ word: `palabra${i}${n}`, translation: `mot${i}${n}`, sentence: `Frase ${i}${n}.`, sentence_translation: `Phrase ${i}${n}.` });
    return "```json\n" + JSON.stringify({ words: [w(1), w(2)], verbs: [], nouns: [], adjectives: [],
      examples: { [`palabra${i}1`]: [{ es: "a", fr: "b" }, { es: "c", fr: "d" }] },
      sentences: [{ es: `Hola ${i}`, fr: `Salut ${i}`, words: [`palabra${i}1`] }] }) + "\n```";
  } };
  return { provider, calls };
}
function maker(provider: AiProvider, extra: Record<string, unknown> = {}) {
  let deck = emptyDeck();
  const run = () => makeDeck({ learn: "es", spoken: "fr", level: "A2", provider, have: () => deck.words.map((w) => String(w.word)),
    add: async (text) => { const r = checkAndMerge(deck, text, languageOf("es-fr"), textKeys("es-fr")); if (r.errors.length) return { errors: r.errors }; deck = r.deck!; return { errors: [], counts: r.counts }; }, ...extra });
  return { run, words: () => deck.words.length, deck: () => deck };
}

test("making a deck: one batch per theme, every answer checked and merged, progress reported", async () => {
  const ai = fakeAi(); const m = maker(ai.provider); const seen: string[] = [];
  const r = await maker(ai.provider, { onProgress: (d: number, n: number) => seen.push(`${d}/${n}`) }).run();
  assert.equal(r.stopped, "done"); assert.deepEqual(r.failedThemes, []); assert.equal(r.added, 16);
  assert.equal(ai.calls.length, 8); assert.equal(seen[0], "0/8"); assert.equal(seen.at(-1), "8/8");
  void m;
});

test("a wrong answer is sent back with the problems and a later try is accepted; a hopeless batch is skipped", async () => {
  const flaky = fakeAi({ bad: [STARTER_THEMES[1]], badTimes: 1 });
  const m = maker(flaky.provider); const r = await m.run();
  assert.deepEqual(r.failedThemes, []); assert.equal(m.words(), 16);
  assert.match(flaky.calls.find((c) => c.includes("rejected by the checking program"))!, /rejected by the checking program/);
  const hopeless = fakeAi({ bad: [STARTER_THEMES[2]] });
  const h = maker(hopeless.provider); const r2 = await h.run();
  assert.deepEqual(r2.failedThemes, [STARTER_THEMES[2]]); assert.equal(h.words(), 14);
  assert.equal(hopeless.calls.filter((c) => c.includes(`"${STARTER_THEMES[2]}"`)).length, 3, "the first try and two retries");
});

test("an AI that fails or a cancel stops the deck", async () => {
  const down = maker(fakeAi({ fail: true }).provider); const r = await down.run();
  assert.equal(r.stopped, "unavailable"); assert.equal(down.words(), 0);
  const ctl = new AbortController(); ctl.abort();
  assert.equal((await maker(fakeAi().provider, { signal: ctl.signal }).run()).stopped, "cancelled");
});

test("later batches are told which words the deck has", async () => {
  const ai = fakeAi(); await maker(ai.provider).run();
  assert.match(ai.calls[1], /palabra01, palabra02/);
  setAiProvider(null);
});
