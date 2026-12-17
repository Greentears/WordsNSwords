import { buildPool, check } from "../src/core/grammar";
import { clozeForms, frKnownForms, loadFrAdjectives, loadFrNouns, loadFrVerbs, NL_SET } from "../src/core/tables";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { deckLabel, languageInfo } from "../src/core/languages";
import { checkAndMerge, languageOf, textKeys, validate } from "../src/core/newwords";
import { languageTag } from "../src/core/speech";

const read = (n: string) => JSON.parse(readFileSync(new URL(`../../users/_template/nl-fr/${n}.json`, import.meta.url), "utf8"));

test("Dutch -> French: the deck is known", () => {
  assert.equal(deckLabel("nl-fr"), "Dutch → French");
  const l = languageInfo("nl-fr");
  assert.equal(l.name, "Dutch"); assert.equal(l.translation, "French"); assert.equal(l.code, "nl");
  assert.equal(languageOf("nl-fr"), "nl");
  assert.deepEqual(textKeys("nl-fr"), ["nl", "fr"]);
  assert.equal(languageTag("nl-fr"), "nl-NL");
});

const readA2 = (n: string) => JSON.parse(readFileSync(new URL(`../../users/_template/nl-fr/a2/${n}.json`, import.meta.url), "utf8"));
const NAMES = ["words", "verbs", "nouns", "adjectives", "examples", "sentences"];

test("the Dutch starter deck is valid, has grammar tables and covers every card", () => {
  const data = Object.fromEntries(NAMES.map((n) => [n, read(n)]));
  assert.deepEqual(validate(data, [], "nl", ["nl", "fr"]), []);
  assert.ok(data.verbs.length >= 10 && data.nouns.length >= 10 && data.adjectives.length >= 3);
  assert.ok(data.words.length >= 20, "enough for the dungeon");
  const cards = new Set(data.words.map((w: { word: string }) => w.word));
  assert.equal(cards.size, data.words.length, "no duplicate cards");
  assert.deepEqual(new Set(Object.keys(data.examples)), cards);
  assert.ok(Object.values(data.examples).every((e) => (e as { nl: string; fr: string }[]).length === 2 && (e as { nl: string; fr: string }[]).every((x) => x.nl && x.fr)));
  assert.ok(data.sentences.every((s: { words: string[]; nl: string; fr: string }) => s.nl && s.fr && s.words.every((w) => cards.has(w))));
  assert.ok(data.words.every((w: { word: string; translation: string; sentence: string; sentence_translation: string }) => w.word && w.translation && w.sentence && w.sentence_translation));
  // nouns carry their article, verbs are infinitives
  assert.ok(["het water", "de man", "gaan", "zijn"].every((w) => cards.has(w)));
});

test("an answer for the Dutch deck is checked and merged", () => {
  const answer = JSON.stringify({ words: [{ word: "de fiets", translation: "le vélo", sentence: "De fiets is nieuw.", sentence_translation: "Le vélo est neuf." }],
    verbs: [], nouns: [], adjectives: [], examples: { "de fiets": [{ nl: "Ik fiets.", fr: "Je fais du vélo." }, { nl: "Mijn fiets.", fr: "Mon vélo." }] }, sentences: [] });
  const r = checkAndMerge({ words: [], verbs: [], nouns: [], adjectives: [], examples: {}, sentences: [] } as never, answer, languageOf("nl-fr"), textKeys("nl-fr"));
  assert.deepEqual(r.errors, []);
});

test("every starter deck has a prompt and a common-words list", () => {
  const decks = readdirSync(new URL("../../users/_template", import.meta.url)).filter((d) => !d.startsWith("."));
  assert.ok(decks.includes("nl-fr"));
  for (const d of decks) {
    readFileSync(new URL(`../../languages/${d}/prompt.txt`, import.meta.url), "utf8");
    readFileSync(new URL(`../../languages/${d}/common.json`, import.meta.url), "utf8");
  }
});

test("the Dutch A2 starter set is valid and does not repeat the A1 cards", () => {
  const data = Object.fromEntries(NAMES.map((n) => [n, readA2(n)]));
  assert.deepEqual(validate(data, [], "nl", ["nl", "fr"]), []);
  assert.ok(data.words.length >= 40);
  const a1 = new Set(read("words").map((w: { word: string }) => w.word));
  assert.ok(data.words.every((w: { word: string }) => !a1.has(w.word)), "A2 adds new words");
  assert.ok(data.verbs.length >= 10 && data.nouns.length >= 10 && data.adjectives.length >= 8);
});

test("the Dutch tables follow the rules of the language", () => {
  const all = [...read("verbs"), ...readA2("verbs")].flatMap((e: { verbs: { infinitive: string; tenses: Record<string, string[]> }[] }) => e.verbs);
  for (const v of all) {
    const p = v.tenses.present, perf = v.tenses.perfect;
    assert.deepEqual(p.map((f) => f.split(" ")[0]), ["ik", "jij", "hij/zij/het", "wij", "jullie", "zij"], v.infinitive);
    assert.ok(p[3].endsWith(v.infinitive) && p[4].endsWith(v.infinitive) && p[5].endsWith(v.infinitive), `${v.infinitive}: wij/jullie/zij = infinitive`);
    assert.ok(/ (heb|ben) /.test(perf[0]) && /(hebt|bent)/.test(perf[1]) && /(heeft|is)/.test(perf[2]), `${v.infinitive}: perfect auxiliary`);
  }
  const nouns = [...read("nouns"), ...readA2("nouns")].flatMap((e: { nouns: { gender: string; singular: string; plural: string | null; diminutive?: string }[] }) => e.nouns);
  for (const n of nouns) {
    assert.ok(n.singular.startsWith(`${n.gender} `));
    if (n.plural) assert.ok(n.plural.startsWith("de "), "plural takes de");
    if (n.diminutive) assert.ok(n.diminutive.startsWith("het "), "diminutives are het-words");
  }
});

test("Dutch tables are loaded, quizzed and give cloze forms", () => {
  const data = readA2("verbs");
  const verbs = loadFrVerbs(data, NL_SET);
  assert.ok(Object.keys(verbs).length >= 10);
  assert.ok(Object.keys(loadFrAdjectives(readA2("adjectives"), NL_SET)).length >= 8);
  const forms = clozeForms(["ik werk", "hij/zij/het werkt", "ik heb gewerkt"], NL_SET);
  assert.ok(forms.includes("werk") && forms.includes("werkt"));
  const nouns = loadFrNouns(readA2("nouns"));
  const known = frKnownForms(verbs, nouns, loadFrAdjectives(readA2("adjectives"), NL_SET), NL_SET);
  assert.ok(known["blijven"]?.includes("blijf"));
  assert.ok(known["het feest"]?.includes("feesten") && known["het feest"]?.includes("feestje"));
});

test("the Dutch grammar quiz asks sensible questions and accepts the answers", () => {
  const a2 = (n: string) => readA2(n);
  const tables = {
    conj: {}, decl: {}, adj: {}, lvConj: {}, lvDecl: {}, lvAdj: {},
    frConj: loadFrVerbs(a2("verbs"), NL_SET), frDecl: loadFrNouns(a2("nouns")), frAdj: loadFrAdjectives(a2("adjectives"), NL_SET),
  };
  const pool = buildPool("nl", tables as never);
  assert.ok(pool.verbs.length > 100 && pool.nouns.length > 10 && pool.adjectives.length > 20);
  const all = [...pool.verbs, ...pool.nouns, ...pool.adjectives];
  assert.ok(all.every((q) => q.answers.length > 0 && q.answers.every((a) => a.trim())), "every question has an answer");
  assert.ok(pool.nouns.some((q) => q.card === "het feest" && q.answers.includes("feesten")), "plural question");
  assert.ok(pool.nouns.some((q) => q.answers.includes("feestje")), "diminutive question");
  assert.ok(pool.adjectives.some((q) => q.answers.includes("beter") || q.answers.includes("moeilijker")), "comparative question");
  const perfect = pool.verbs.find((q) => q.card === "blijven" && q.answers.includes("ben gebleven"));
  assert.ok(perfect, "a perfect-tense question for blijven");
  assert.equal(check(perfect!, "ik ben gebleven", "nl"), "correct", "the pronoun may be typed or left out");
  assert.equal(check(perfect!, "ben gebleven", "nl"), "correct");
  assert.equal(check(perfect!, "ben gebleef", "nl"), "wrong");
});

test("Dutch verb tables are consistent (catches typos like 'stat' for 'staat')", () => {
  const files = [read("verbs"), read("a2/verbs"), JSON.parse(readFileSync(new URL("../../languages/nl-fr/common.json", import.meta.url), "utf8")).flatMap((w: any) => (w.verb ? [{ verbs: [w.verb] }] : []))];
  let n = 0;
  for (const file of files) for (const e of file) for (const v of e.verbs) {
    n++;
    const inf: string = v.infinitive, p: string[] = v.tenses.present, past: string[] = v.tenses.past;
    if (inf !== "zijn") assert.deepEqual([p[3].replace(/^wij /, ""), p[4].replace(/^jullie /, ""), p[5].replace(/^zij /, "")], [inf, inf, inf], `${inf}: wij/jullie/zij are the infinitive`);
    assert.equal(past[0].replace(/^ik /, ""), past[1].replace(/^jij /, ""), `${inf}: past ik = jij`);
    assert.equal(past[0].replace(/^ik /, ""), past[2].replace(/^hij\/zij\/het /, ""), `${inf}: past ik = hij`);
    assert.equal(past[3].replace(/^wij /, ""), past[4].replace(/^jullie /, ""), `${inf}: past wij = jullie`);
    assert.equal(past[3].replace(/^wij /, ""), past[5].replace(/^zij /, ""), `${inf}: past wij = zij`);
    if (!["zijn", "hebben", "kunnen", "willen", "zullen", "mogen"].includes(inf)) {
      const jij = p[1].replace(/^jij /, ""), hij = p[2].replace(/^hij\/zij\/het /, "");
      assert.ok(jij === hij || ["wachten"].includes(inf), `${inf}: jij ${jij} / hij ${hij}`);
    }
  }
  assert.ok(n >= 40, `checked ${n} verbs`);
  const staan = read("a2/verbs").flatMap((e: any) => e.verbs).find((v: any) => v.infinitive === "staan");
  assert.deepEqual(staan.tenses.present, ["ik sta", "jij staat", "hij/zij/het staat", "wij staan", "jullie staan", "zij staan"]);
});

for (const level of ["b1", "b2"]) {
  test(`the Dutch ${level.toUpperCase()} starter set is valid, new, and its tables follow the language`, () => {
    const rd = (n: string) => JSON.parse(readFileSync(new URL(`../../users/_template/nl-fr/${level}/${n}.json`, import.meta.url), "utf8"));
    const data = Object.fromEntries(NAMES.map((n) => [n, rd(n)]));
    assert.deepEqual(validate(data, [], "nl", ["nl", "fr"]), []);
    assert.ok(data.words.length >= 40);
    const cards = new Set<string>(data.words.map((w: { word: string }) => w.word));
    assert.equal(cards.size, data.words.length, "no duplicate cards");
    assert.deepEqual(new Set(Object.keys(data.examples)), cards);
    assert.ok(data.sentences.every((s: { words: string[] }) => s.words.every((w) => cards.has(w))));
    const earlier = new Set<string>(["", "a2", ...(level === "b2" ? ["b1"] : [])].flatMap((d) => JSON.parse(readFileSync(new URL(`../../users/_template/nl-fr/${d ? d + "/" : ""}words.json`, import.meta.url), "utf8")).map((w: { word: string }) => w.word)));
    assert.ok([...cards].every((c) => !earlier.has(c)), "adds only new cards");
    assert.ok(data.verbs.length >= 10 && data.nouns.length >= 10 && data.adjectives.length >= 8);
    for (const e of data.verbs) for (const v of e.verbs) {
      const p = v.tenses.present, past = v.tenses.past, perf = v.tenses.perfect;
      assert.ok(p[3].endsWith(v.infinitive) && p[4].endsWith(v.infinitive) && p[5].endsWith(v.infinitive), v.infinitive);
      assert.equal(past[0].replace(/^ik /, ""), past[1].replace(/^jij /, ""), `${v.infinitive}: past ik = jij`);
      assert.equal(past[0].replace(/^ik /, ""), past[2].replace(/^hij\/zij\/het /, ""), `${v.infinitive}: past ik = hij`);
      assert.ok(/ (heb|ben) /.test(perf[0]) && perf[0].split(" ").pop() === perf[5].split(" ").pop(), `${v.infinitive}: perfect`);
    }
    const tables = { conj: {}, decl: {}, adj: {}, lvConj: {}, lvDecl: {}, lvAdj: {}, frConj: loadFrVerbs(data.verbs, NL_SET), frDecl: loadFrNouns(data.nouns), frAdj: loadFrAdjectives(data.adjectives, NL_SET) };
    const pool = buildPool("nl", tables as never);
    assert.ok([...pool.verbs, ...pool.nouns, ...pool.adjectives].every((q) => q.answers.length > 0 && q.answers.every((a) => a.trim())));
  });
}
