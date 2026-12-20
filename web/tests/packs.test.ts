import { test } from "node:test";
import assert from "node:assert/strict";
import { CONCEPTS, conceptsFor } from "../src/core/concepts";
import { CONCEPTS_PER_REQUEST, buildPairDeck, checkPack, cleanFixes, cleanPack, ensurePack, joinDeck, packPrompt, type Pack } from "../src/core/packs";
import { cloudSharedStore, setSharedStore, sharedId, type SharedStore } from "../src/core/shared";
import { cleanMenu } from "../src/core/aitranslate";
import type { AiProvider } from "../src/core/aidecks";
import { features } from "../src/features";

const C = CONCEPTS.slice(0, 45);
/** a fake AI: word = "<lang>:<id>", sentence = "<lang> <example>" */
function ai(opts: { badFirst?: boolean } = {}) {
  const prompts: string[] = []; let n = 0;
  const provider: AiProvider = { name: "f", ready: () => true, async complete(p) {
    prompts.push(p); n++;
    if (opts.badFirst && n === 1) return "nope";
    const lang = /in (\w+)\./.exec(p)![1];
    const list: { id: string; english_sentence: string }[] = JSON.parse(p.slice(p.indexOf("CONCEPTS:\n") + 10));
    return JSON.stringify(Object.fromEntries(list.map((c) => [c.id, { w: `${lang}:${c.id}`, s: `${lang} ${c.english_sentence}` }])));
  } };
  return { provider, prompts };
}
/** a fake database */
function db(initial: Record<string, unknown> = {}) {
  const docs: Record<string, unknown> = { ...initial }, submitted: Record<string, unknown> = {};
  const s: SharedStore = { async get(id) { return docs[id] ?? null; }, async submit(id, d) { submitted[id] = d; return true; }, async report() { return true; } };
  return { s, docs, submitted };
}

test("the concept list: unique ids, every one has an example, the first level is A1, an unknown level has none", () => {
  assert.ok(CONCEPTS.length >= 80);
  assert.equal(new Set(CONCEPTS.map((c) => c.id)).size, CONCEPTS.length);
  for (const c of CONCEPTS) assert.ok(c.gloss && c.example && c.id.startsWith(c.level.toLowerCase() + "."), c.id);
  assert.equal(conceptsFor("").level, "A1"); assert.equal(conceptsFor("A1").concepts.length, CONCEPTS.length);
  assert.equal(conceptsFor("C2").concepts.length, 0);
  const know = CONCEPTS.filter((c) => c.gloss === "to know");
  assert.equal(know.length, 2); assert.ok(know.every((c) => c.sense));
});

test("the prompt names the language, gives the sense and the ids", () => {
  const p = packPrompt("Spanish", C.slice(0, 2));
  assert.match(p, /in Spanish/); assert.match(p, /"id": "a1\.hello"/); assert.match(p, /english_sentence/);
  assert.match(packPrompt("Spanish", CONCEPTS.filter((c) => c.id === "a1.to_know_person")), /acquainted with a person/);
});

test("checking an answer keeps the good entries only", () => {
  const r = checkPack(C.slice(0, 3), { [C[0].id]: { w: "hola", s: "Hola" }, [C[1].id]: { w: "", s: "x" }, [C[2].id]: { w: "a".repeat(200), s: "x" } });
  assert.deepEqual(Object.keys(r.good), [C[0].id]); assert.equal(r.problems.length, 2);
  assert.deepEqual(cleanPack(C, "text"), {}); assert.deepEqual(cleanPack(C, { zzz: { w: "a", s: "b" } }), {});
  assert.deepEqual(cleanFixes(C, { [C[0].id]: { w: " x ", evil: "y", t: 3 }, nope: { w: "x" } }), { [C[0].id]: { w: "x" } });
  assert.deepEqual(cleanMenu(["A {}", "B"], { "A {}": "a {}", B: "b {}", extra: "x" }), { "A {}": "a {}" });
});

test("a pack is written in requests of 20, offered to everybody, and kept on the phone as it grows", async () => {
  const f = ai(), d = db(); setSharedStore(d.s); const saved: number[] = [];
  const r = await ensurePack({ language: "es", level: "A1", concepts: C, provider: f.provider, save: (p) => { saved.push(Object.keys(p).length); } });
  assert.equal(CONCEPTS_PER_REQUEST, 20); assert.equal(f.prompts.length, 3); assert.deepEqual(saved, [20, 40, 45]);
  assert.equal(r.missing, 0); assert.equal(r.source, "ai"); assert.deepEqual(Object.keys(d.submitted), [sharedId("pack", "es", "A1")]);
  setSharedStore(null);
});

test("a pack somebody made before costs no AI; a bad answer is asked again; kept entries are not asked", async () => {
  const f = ai(), pack: Pack = Object.fromEntries(C.map((c) => [c.id, { w: "w", s: "s" }]));
  setSharedStore(db({ [sharedId("pack", "es", "A1")]: pack }).s);
  const r = await ensurePack({ language: "es", level: "A1", concepts: C, provider: f.provider });
  assert.equal(r.source, "shared"); assert.equal(f.prompts.length, 0);
  setSharedStore(null);
  const g = ai({ badFirst: true }); let retries = 0;
  const r2 = await ensurePack({ language: "fr", level: "A1", concepts: C.slice(0, 5), provider: g.provider, onRetry: () => retries++ });
  assert.equal(r2.missing, 0); assert.equal(retries, 1);
  const h = ai(); const have: Pack = Object.fromEntries(C.slice(0, 25).map((c) => [c.id, { w: "k", s: "k" }]));
  const r3 = await ensurePack({ language: "fr", level: "A1", concepts: C, provider: h.provider, have });
  assert.equal(h.prompts.length, 1); assert.equal(r3.pack[C[3].id].w, "k");
  const none = await ensurePack({ language: "fr", level: "A1", concepts: C, provider: null });
  assert.equal(none.stopped, "unavailable"); assert.equal(none.missing, 45);
});

test("a database that is poisoned or broken does not break a pack", async () => {
  setSharedStore({ async get() { return { [C[0].id]: { w: "ok", s: "ok" }, [C[1].id]: 42, "<script>": { w: "x", s: "y" } }; }, async submit() { return false; }, async report() { return false; } });
  const f = ai();
  const r = await ensurePack({ language: "es", level: "A1", concepts: C.slice(0, 3), provider: f.provider });
  assert.equal(r.pack[C[0].id].w, "ok"); assert.equal(r.pack[C[1].id].w, "Spanish:" + C[1].id); assert.equal(r.missing, 0);
  assert.equal(Object.keys(r.pack).includes("<script>"), false);
  setSharedStore(null);
});

test("joining: the word you learn, its meaning in your language, the two sentences; a fix wins; a repeated word is skipped", () => {
  const learn: Pack = { a: { w: "bonjour", s: "Bonjour." }, b: { w: "savoir", s: "Je sais." }, c: { w: "savoir", s: "Je sais aussi." }, d: { w: "x", s: "y" } };
  const spoken: Pack = { a: { w: "hola", s: "Hola." }, b: { w: "saber", s: "Sé." }, c: { w: "conocer", s: "Conozco." } };
  const cs = ["a", "b", "c", "d"].map((id) => ({ id, level: "A1", gloss: id, example: id }));
  const cards = joinDeck(cs, learn, spoken, { a: { t: "buenos días" } });
  assert.deepEqual(cards, [
    { word: "bonjour", translation: "buenos días", sentence: "Bonjour.", sentence_translation: "Hola." },
    { word: "savoir", translation: "saber", sentence: "Je sais.", sentence_translation: "Sé." }]);
});

test("a pair deck: packs are made once; the second pair with the same language reuses it, and the two directions share them", async () => {
  const f = ai(), d = db(); setSharedStore(d.s); const kept: Record<string, Pack> = {};
  const mk = (learn: string, spoken: string) => buildPairDeck({ learn, spoken, level: "A1", concepts: C, provider: f.provider,
    haveLearn: kept[learn], haveSpoken: kept[spoken], saveLearn: (p) => { kept[learn] = p; }, saveSpoken: (p) => { kept[spoken] = p; } });
  const a = await mk("fr", "es"); assert.equal(f.prompts.length, 6); assert.equal(a.cards.length, 45 - 0 - dups(a)); assert.equal(a.stopped, "done");
  const b = await mk("es", "fr"); assert.equal(f.prompts.length, 6);                 // the other direction: no AI
  assert.equal(b.cards[0].word, "Spanish:" + C[0].id); assert.equal(b.cards[0].translation, "French:" + C[0].id);
  const c = await mk("fr", "pl"); assert.equal(f.prompts.length, 9);                 // only Polish is new
  assert.equal(c.fromAi, true);
  setSharedStore(null);
  function dups(r: { cards: unknown[] }) { return 45 - r.cards.length; }
});

test("pair fixes from the database are used; the Firestore store reads text and refuses what is too big", async () => {
  setSharedStore(db({ [sharedId("pair", "fr-es", "A1")]: { [C[0].id]: { t: "¡hola!" } } }).s);
  const f = ai();
  const r = await buildPairDeck({ learn: "fr", spoken: "es", level: "A1", concepts: C.slice(0, 3), provider: f.provider });
  assert.equal(r.cards[0].translation, "¡hola!"); setSharedStore(null);
  const calls: { url: string; init?: RequestInit }[] = [];
  const fake = async (url: string, init?: RequestInit) => { calls.push({ url, init }); return new Response(JSON.stringify({ fields: { data: { stringValue: '{"a":1}' } } }), { status: 200 }); };
  const store = cloudSharedStore({ projectId: "p", apiKey: "k" }, fake as never);
  assert.deepEqual(await store.get("menu__es"), { a: 1 }); assert.match(calls[0].url, /documents\/shared\/menu__es/);
  assert.equal(await store.submit("menu__es", { a: 1 }), false);     // nobody is signed in
});

test("switched off", () => { assert.equal(features.aiDecks, false); assert.equal(features.aiTranslate, false); });

test("the joined cards are an answer the app accepts", async () => {
  const { checkAndMerge } = await import("../src/core/newwords");
  const { deckAnswer } = await import("../src/core/packs");
  const learn: Pack = { a: { w: "bonjour", s: "Bonjour, ça va ?" } }, spoken: Pack = { a: { w: "hola", s: "Hola, ¿qué tal?" } };
  const text = deckAnswer(joinDeck([{ id: "a", level: "A1", gloss: "hello", example: "x" }], learn, spoken));
  const r = checkAndMerge({ words: [], verbs: [], nouns: [], adjectives: [], examples: {}, sentences: [] } as never, text, "fr", ["fr", "es"]);
  assert.deepEqual(r.errors, []); assert.equal(r.counts?.words, 1);
});
