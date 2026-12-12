import { plPastPersons } from "../src/core/tables";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CATEGORIES, buildPool, check, pick } from "../src/core/grammar";
import { loadAdjectives, loadConjugations, loadDeclensions, loadFrAdjectives, loadFrNouns, loadFrVerbs, loadLvAdjectives, loadLvNouns, loadLvVerbs } from "../src/core/tables";

const read = (p: string) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const golden = read("./grammar_golden.json");
const dir = (d: string) => (n: string) => read(`../../users/_template/${d}/${n}.json`);
const pl = dir("pl-en"), fr = dir("fr-en"), lv = dir("lv-lt");
const tables = {
  conj: loadConjugations(pl("verbs")), decl: loadDeclensions(pl("nouns")), adj: loadAdjectives(pl("adjectives")),
  frConj: loadFrVerbs(fr("verbs")), frDecl: loadFrNouns(fr("nouns")), frAdj: loadFrAdjectives(fr("adjectives")),
  lvConj: loadLvVerbs(lv("verbs")), lvDecl: loadLvNouns(lv("nouns")), lvAdj: loadLvAdjectives(lv("adjectives")),
};

test("the questions are the same as the desktop app makes", () => {
  // The web also asks the past tense for ja / ty / my / wy (the desktop only has on / ona / ono / oni / one): leave those out here.
  const desktopOnly = (lang: string) => {
    const pool = buildPool(lang, tables);
    if (lang === "pl") pool.verbs = pool.verbs.filter((x) => !(x.label.endsWith("past tense") && /^(ja|ty|my|wy) ___$/.test(x.stem)));
    return pool;
  };
  for (const lang of ["pl", "fr", "lv"]) assert.deepEqual(desktopOnly(lang), golden[lang], lang);
});

test("Polish past tense is asked for every person, and the full forms come from past_all or from safe rules", () => {
  const pool = buildPool("pl", tables).verbs.filter((x) => x.label === "być · past tense");
  const stems = pool.map((x) => x.stem);
  for (const p of ["ja ___", "ty ___", "on ___", "ona ___", "ono ___", "my ___", "wy ___", "oni ___", "one ___"]) assert.ok(stems.includes(p), p);
  const ja = pool.find((x) => x.stem === "ja ___")!.answers;
  assert.ok(ja.includes("byłem") && ja.includes("byłam"));
  assert.deepEqual(plPastPersons({ forms: [], past: ["był", "była", "było", "byli", "były"] }),
    ["byłem / byłam", "byłeś / byłaś", "był / była / było", "byliśmy / byłyśmy", "byliście / byłyście", "byli / były"]);
  // reflexive: "się" stays after the ending
  assert.equal(plPastPersons({ forms: [], past: ["bał się", "bała się", "bało się", "bali się", "bały się"] })![0], "bałem się / bałam się");
  // irregular stems
  const first = (past: string[]) => plPastPersons({ forms: [], past })![0];
  assert.equal(first(["mógł", "mogła", "mogło", "mogli", "mogły"]), "mogłem / mogłam");
  assert.equal(first(["przyniósł", "przyniosła", "przyniosło", "przynieśli", "przyniosły"]), "przyniosłem / przyniosłam");
  assert.equal(first(["szedł", "szła", "szło", "szli", "szły"]), "szedłem / szłam");
  assert.equal(first(["osiągnął", "osiągnęła", "osiągnęło", "osiągnęli", "osiągnęły"]), "osiągnąłem / osiągnęłam");
  assert.equal(first(["wrócił", "wróciła", "wróciło", "wrócili", "wróciły"]), "wróciłem / wróciłam");
  // the stored full forms win over the rules
  assert.equal(plPastPersons({ forms: [], past: ["x", "y", "z", "u", "w"], past_all: ["a1", "a2", "a3", "a4", "a5", "a6", "a7", "a8"] })![3], "a5 / a6");
  assert.equal(plPastPersons({ forms: [] }), null);
});

test("answers are judged the same as on the desktop", () => {
  assert.ok(golden.checks.length > 100);
  for (const c of golden.checks) assert.equal(check(c.q, c.text, c.lang), c.verdict, `${c.lang} ${c.q.stem} ${JSON.stringify(c.text)}`);
});

test("pick gives different questions, from the chosen kinds only", () => {
  const pool = buildPool("pl", tables);
  let seed = 7;
  const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const got = pick(pool, CATEGORIES, 12, random);
  assert.equal(got.length, 12);
  assert.equal(new Set(got).size, 12);
  assert.ok(new Set(got.map((x) => x.category)).size > 1);
  assert.ok(pick(pool, ["nouns"], 5, random).every((x) => x.category === "nouns"));
  assert.equal(pick(pool, ["nouns"], 1e6, random).length, pool.nouns.length);
});
