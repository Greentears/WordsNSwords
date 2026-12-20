import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { deckLabel, languageInfo } from "../src/core/languages";
import { languageOf, textKeys, checkAndMerge, type DeckData } from "../src/core/newwords";
import { languageTag, spokenText, translationTag } from "../src/core/speech";
import { loadFrAdjectives, loadFrVerbs, loadSentences, loadExamples, frKnownForms, grammarSet, JA_TENSES } from "../src/core/tables";
import { buildPool, check, pick } from "../src/core/grammar";
import { kanaSections } from "../src/core/kana";
import { romajiToKana } from "../src/core/japanese";
import { check as dungeonCheck } from "../src/dungeon/answers";

const read = (n: string) => JSON.parse(readFileSync(new URL(`../../users/_template/ja-fr/${n}.json`, import.meta.url), "utf8"));
const words = read("words") as { word: string; translation: string }[];

test("the deck is Japanese → French", () => {
  assert.equal(deckLabel("ja-fr"), "Japanese → French");
  assert.equal(languageInfo("ja-fr").name, "Japanese"); assert.equal(languageInfo("ja-fr").translation, "French");
  assert.equal(languageOf("ja-fr"), "ja"); assert.deepEqual(textKeys("ja-fr"), ["ja", "fr"]);
  assert.equal(languageTag("ja-fr"), "ja-JP"); assert.equal(translationTag("ja-fr"), "fr-FR");
  assert.equal(spokenText("たべる (食べる)"), "たべる");
});

test("starter deck: unique cards, every verb / adjective has its table, sentences use real cards", () => {
  assert.ok(words.length >= 100);
  const cards = words.map((w) => w.word);
  assert.equal(new Set(cards).size, cards.length);
  const verbs = loadFrVerbs(read("verbs"), grammarSet("ja")), adjs = loadFrAdjectives(read("adjectives"), grammarSet("ja"));
  assert.ok(Object.keys(verbs).length >= 20 && Object.keys(adjs).length >= 15);
  for (const c of [...Object.keys(verbs), ...Object.keys(adjs)]) assert.ok(cards.includes(c), c);
  for (const v of Object.values(verbs).flat()) for (const t of JA_TENSES) assert.equal(v.tenses[t].length, 1);
  const sentences = loadSentences(read("sentences"), ["ja", "fr"]);
  assert.ok(sentences.length >= 12);
  for (const s of sentences) for (const w of s.words ?? []) assert.ok(cards.includes(w), `${s.pl}: ${w}`);
  const ex = loadExamples(read("examples"), ["ja", "fr"]);
  for (const c of Object.keys(ex)) assert.ok(cards.includes(c), c);
});

test("the whole deck passes the same check as an AI answer", () => {
  const data = { words, verbs: read("verbs"), nouns: [], adjectives: read("adjectives"), examples: read("examples"), sentences: read("sentences") };
  const r = checkAndMerge({ words: [], verbs: [], nouns: [], adjectives: [], examples: {}, sentences: [] } as DeckData, JSON.stringify(data), "ja", ["ja", "fr"]);
  assert.deepEqual(r.errors, []);
});

test("conjugations are right for each verb group", () => {
  const v = loadFrVerbs(read("verbs"), grammarSet("ja"));
  const polite = (c: string) => JA_TENSES.map((t) => v[c][0].tenses[t][0].split(" ")[0]);
  assert.deepEqual(polite("たべる (食べる)"), ["たべます", "たべない", "たべません", "たべた", "たべました", "たべて"]);
  assert.deepEqual(polite("のむ (飲む)"), ["のみます", "のまない", "のみません", "のんだ", "のみました", "のんで"]);
  assert.deepEqual(polite("いく (行く)"), ["いきます", "いかない", "いきません", "いった", "いきました", "いって"]);
  assert.deepEqual(polite("くる (来る)"), ["きます", "こない", "きません", "きた", "きました", "きて"]);
  assert.deepEqual(polite("する"), ["します", "しない", "しません", "した", "しました", "して"]);
  assert.deepEqual(polite("ある"), ["あります", "ない", "ありません", "あった", "ありました", "あって"]);
  assert.deepEqual(polite("かう (買う)"), ["かいます", "かわない", "かいません", "かった", "かいました", "かって"]);
});

test("the grammar quiz asks one form per tense and accepts kana, kanji and romaji", () => {
  const verbs = loadFrVerbs(read("verbs"), grammarSet("ja")), adjs = loadFrAdjectives(read("adjectives"), grammarSet("ja"));
  const pool = buildPool("ja", { conj: {}, decl: {}, adj: {}, frConj: verbs, frDecl: {}, frAdj: adjs, lvConj: {}, lvDecl: {}, lvAdj: {} });
  const q = pool.verbs.find((x) => x.card === "たべる (食べる)" && x.label.includes("negative") && !x.label.includes("polite"))!;
  assert.ok(q, "a plain negative question");
  for (const a of ["たべない", "食べない", "タベナイ", "tabenai"]) assert.equal(check(q, a, "ja"), "correct", a);
  assert.equal(check(q, "たべません", "ja"), "wrong");
  assert.ok(pick(pool, ["verbs", "adjectives"], 5).length === 5);
  const known = frKnownForms(verbs, {}, adjs, grammarSet("ja"));
  assert.ok(known["たべる (食べる)"].includes("たべます") && known["たべる (食べる)"].includes("食べて"));
});

test("typed answers in the card and dungeon checkers", () => {
  const card = words.find((w) => w.word.startsWith("がっこう"))!.word;
  for (const a of ["がっこう", "学校", "gakkou", "gakkō", "ガッコウ"]) assert.deepEqual(dungeonCheck(a, card), [true, true], a);
});

test("kana table: complete and correct", () => {
  const [basic, voiced, combos] = kanaSections();
  const cells = (s: typeof basic) => s.cells.filter((c): c is NonNullable<typeof c> => !!c);
  assert.equal(cells(basic).length, 46);
  assert.equal(cells(voiced).length, 25);
  assert.equal(cells(combos).length, 33);
  const get = (s: typeof basic, r: string) => cells(s).find((c) => c.romaji === r)!;
  assert.deepEqual([get(basic, "shi").hira, get(basic, "shi").kata, get(basic, "fu").hira, get(basic, "wo").hira, get(basic, "n").kata], ["し", "シ", "ふ", "を", "ン"]);
  assert.equal(get(voiced, "pa").hira, "ぱ"); assert.equal(get(combos, "kya").kata, "キャ"); assert.equal(get(combos, "ja").hira, "じゃ"); assert.equal(get(combos, "cho").hira, "ちょ");
  for (const s of [basic, voiced]) for (const c of cells(s)) if (!["ji", "zu"].includes(c.romaji)) assert.equal(romajiToKana(c.romaji === "n" ? "nn" : c.romaji), c.hira, c.romaji);
  assert.equal(new Set(cells(basic).map((c) => c.hira)).size, 46);
});

test("the test name 'Admin' has a slug of its own", async () => {
  const { ADMIN_SLUG, userSlug } = await import("../src/core/languages");
  assert.equal(userSlug(" Admin "), ADMIN_SLUG);
  const { isTestName } = await import("../src/core/languages");
  assert.ok(isTestName("Admin") && isTestName("DevoriahTest") && isTestName("my-test") && !isTestName("Tester2") && !isTestName("Devoriah"));
});

test("romaji", async () => {
  const { kanaToRomaji, romajiOf } = await import("../src/core/romaji");
  const cases: [string, string][] = [["たべる (食べる)", "taberu"], ["がっこう (学校)", "gakkou"], ["しんぶん", "shinbun"], ["きょう (今日)", "kyou"], ["ちょっと", "chotto"], ["こんにちは", "konnichiwa"],
    ["コーヒー", "koohii"], ["おちゃ (お茶)", "ocha"], ["きって", "kitte"], ["まっちゃ", "matcha"], ["じゃありません", "jaarimasen"], ["ほんや", "hon'ya"], ["ぎゅうにゅう (牛乳)", "gyuunyuu"],
    ["フランス", "furansu"], ["わたしは がくせいです。", "watashi wa gakuseidesu."], ["おかねを つかいます。", "okane o tsukaimasu."], ["がっこうへ いきます。", "gakkou e ikimasu."], ["せんせい / せんせ", "sensei"], ["n", ""]];
  for (const [k, r] of cases) assert.equal(romajiOf(k), r, k);
  assert.equal(kanaToRomaji("ほんあい"), "hon'ai"); assert.equal(romajiOf("le chat"), "");
});

test("A2, B1 and B2 lists: new cards, tables, sentences, the same checks as an AI answer", () => {
  const readL = (l: string, n: string) => JSON.parse(readFileSync(new URL(`../../users/_template/ja-fr/${l}/${n}.json`, import.meta.url), "utf8"));
  const seen = new Set<string>(words.map((w) => w.word));
  for (const level of ["a2", "b1", "b2"]) {
    const ws = readL(level, "words") as { word: string; translation: string; sentence?: string }[];
    assert.ok(ws.length >= 40, level);
    for (const w of ws) { assert.ok(!seen.has(w.word), `${level}: ${w.word} is in an earlier list`); seen.add(w.word); assert.ok(w.sentence, `${level}: ${w.word} has no sentence`); }
    const data = { words: ws, verbs: readL(level, "verbs"), nouns: [], adjectives: readL(level, "adjectives"), examples: readL(level, "examples"), sentences: readL(level, "sentences") };
    const r = checkAndMerge({ words: [], verbs: [], nouns: [], adjectives: [], examples: {}, sentences: [] } as DeckData, JSON.stringify(data), "ja", ["ja", "fr"]);
    assert.deepEqual(r.errors, [], level);
    const v = loadFrVerbs(data.verbs, grammarSet("ja"));
    assert.ok(Object.keys(v).length >= 12, level);
    for (const e of Object.values(v).flat()) assert.equal(e.tenses.polite[0].endsWith("ます") || e.tenses.polite[0].includes("ます ("), true, String(e.infinitive));
  }
});
