import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { deckLabel, languageInfo } from "../src/core/languages";
import { languageOf, textKeys, checkAndMerge, type DeckData } from "../src/core/newwords";
import { languageTag, translationTag } from "../src/core/speech";
import { loadFrAdjectives, loadFrVerbs, loadSentences, loadExamples, frKnownForms, grammarSet, KO_TENSES } from "../src/core/tables";
import { buildPool, check } from "../src/core/grammar";
import { compose, decompose, hasKorean, koreanMatches, romanize } from "../src/core/korean";
import { romajiOf } from "../src/core/romaji";
import { hangulSections } from "../src/core/hangul";
import { check as dungeonCheck } from "../src/dungeon/answers";
import { checkAnswer } from "../src/core/answer";

const read = (n: string) => JSON.parse(readFileSync(new URL(`../../users/_template/ko-en/${n}.json`, import.meta.url), "utf8"));
const words = read("words") as { word: string; translation: string }[];

test("the deck is Korean → English", () => {
  assert.equal(deckLabel("ko-en"), "Korean → English");
  assert.equal(languageInfo("ko-en").name, "Korean"); assert.equal(languageInfo("ko-en").translation, "English");
  assert.equal(languageOf("ko-en"), "ko"); assert.deepEqual(textKeys("ko-en"), ["ko", "en"]);
  assert.equal(languageTag("ko-en"), "ko-KR"); assert.equal(translationTag("ko-en"), "en-GB");
});

test("Hangul syllables compose and decompose", () => {
  assert.equal(compose(11, 0, 0), "아"); assert.equal(compose(18, 0, 4), "한");
  assert.deepEqual(decompose("한"), [18, 0, 4]); assert.equal(decompose("a"), null);
  assert.ok(hasKorean("김치") && !hasKorean("kimchi"));
});

test("romanization follows how the words are pronounced", () => {
  const cases: Record<string, string> = {
    "한국어": "hangugeo", "감사합니다": "gamsahamnida", "학교": "hakgyo", "먹어요": "meogeoyo", "읽어요": "ilgeoyo", "좋아요": "joayo", "좋다": "jota",
    "같이": "gachi", "설날": "seollal", "종로": "jongno", "안녕하세요": "annyeonghaseyo", "없어요": "eopseoyo", "괜찮아요": "gwaenchanayo",
    "국물": "gungmul", "합니다": "hamnida", "살아요": "sarayo", "한국말": "hangungmal", "서울": "seoul", "네": "ne", "밥": "bap",
  };
  for (const [k, v] of Object.entries(cases)) assert.equal(romanize(k), v, k);
  assert.equal(romanize("안녕히 가세요."), "annyeonghi gaseyo.");
  assert.equal(romajiOf("은/는"), "eun/neun");
});

test("typed answers: Hangul (spaces do not matter) or romanization", () => {
  for (const a of ["안녕하세요", "안녕 하세요", "annyeonghaseyo", "Annyeong haseyo"]) assert.ok(koreanMatches(a, "안녕하세요"), a);
  for (const a of ["한국어", "hangugeo", "hangukeo"]) assert.ok(koreanMatches(a, "한국어"), a);
  for (const a of ["은", "는", "은/는", "eun", "neun"]) assert.ok(koreanMatches(a, "은/는"), a);
  assert.ok(!koreanMatches("한국", "한국어")); assert.ok(!koreanMatches("hangug", "한국어")); assert.ok(!koreanMatches("", "한국어"));
  assert.deepEqual(dungeonCheck("gimchi", "김치"), [true, true]); assert.deepEqual(dungeonCheck("김치", "김치"), [true, true]);
  assert.equal(dungeonCheck("kimchi", "김밥")[0], false);
  assert.equal(checkAnswer("hakgyo", "학교")[0], true);
});

test("starter deck: unique cards, every verb / adjective has its table, sentences use real cards", () => {
  assert.ok(words.length >= 150);
  const cards = words.map((w) => w.word);
  assert.equal(new Set(cards).size, cards.length);
  for (const w of words) assert.ok(hasKorean(w.word) && w.translation && !/[a-z]/i.test(w.word), w.word);
  const verbs = loadFrVerbs(read("verbs"), grammarSet("ko")), adjs = loadFrAdjectives(read("adjectives"), grammarSet("ko"));
  assert.ok(Object.keys(verbs).length >= 25 && Object.keys(adjs).length >= 15);
  for (const c of [...Object.keys(verbs), ...Object.keys(adjs)]) assert.ok(cards.includes(c), c);
  for (const v of Object.values(verbs).flat()) for (const t of KO_TENSES) assert.equal(v.tenses[t].length, 1);
  for (const w of words) if (/^to [a-z]/.test(w.translation) && w.word !== "없다") assert.ok(verbs[w.word] || adjs[w.word], w.word);
  const sentences = loadSentences(read("sentences"), ["ko", "en"]);
  assert.ok(sentences.length >= 15);
  for (const s of sentences) for (const w of s.words ?? []) assert.ok(cards.includes(w), `${s.pl}: ${w}`);
  const ex = loadExamples(read("examples"), ["ko", "en"]);
  for (const c of Object.keys(ex)) assert.ok(cards.includes(c), c);
});

test("the whole deck passes the same check as an AI answer", () => {
  const data = { words, verbs: read("verbs"), nouns: [], adjectives: read("adjectives"), examples: read("examples"), sentences: read("sentences") };
  const r = checkAndMerge({ words: [], verbs: [], nouns: [], adjectives: [], examples: {}, sentences: [] } as DeckData, JSON.stringify(data), "ko", ["ko", "en"]);
  assert.deepEqual(r.errors, []);
});

test("conjugations are right, including the irregular verbs", () => {
  const v = loadFrVerbs(read("verbs"), grammarSet("ko"));
  const forms = (c: string) => KO_TENSES.map((t) => v[c][0].tenses[t][0]);
  assert.deepEqual(forms("먹다"), ["먹어요", "먹습니다", "먹었어요", "먹을 거예요", "안 먹어요", "드세요"]);
  assert.deepEqual(forms("가다"), ["가요", "갑니다", "갔어요", "갈 거예요", "안 가요", "가세요"]);
  assert.deepEqual(forms("보다"), ["봐요", "봅니다", "봤어요", "볼 거예요", "안 봐요", "보세요"]);
  assert.deepEqual(forms("듣다"), ["들어요", "듣습니다", "들었어요", "들을 거예요", "안 들어요", "들으세요"]);
  assert.deepEqual(forms("살다"), ["살아요", "삽니다", "살았어요", "살 거예요", "안 살아요", "사세요"]);
  assert.deepEqual(forms("만들다"), ["만들어요", "만듭니다", "만들었어요", "만들 거예요", "안 만들어요", "만드세요"]);
  assert.deepEqual(forms("쓰다"), ["써요", "씁니다", "썼어요", "쓸 거예요", "안 써요", "쓰세요"]);
  assert.deepEqual(forms("마시다"), ["마셔요", "마십니다", "마셨어요", "마실 거예요", "안 마셔요", "마시세요"]);
  assert.deepEqual(forms("공부하다"), ["공부해요", "공부합니다", "공부했어요", "공부할 거예요", "공부 안 해요", "공부하세요"]);
  assert.deepEqual(forms("있다"), ["있어요", "있습니다", "있었어요", "있을 거예요", "없어요", "계세요"]);
  const a = loadFrAdjectives(read("adjectives"), grammarSet("ko"));
  const adj = (c: string) => grammarSet("ko").adj.map(([k]) => a[c][0].forms[k]);
  assert.deepEqual(adj("덥다"), ["더워요", "덥습니다", "더웠어요", "안 더워요", "더운", "덥게"]);
  assert.deepEqual(adj("크다"), ["커요", "큽니다", "컸어요", "안 커요", "큰", "크게"]);
  assert.deepEqual(adj("맛있다"), ["맛있어요", "맛있습니다", "맛있었어요", "맛없어요", "맛있는", "맛있게"]);
  assert.deepEqual(adj("빠르다"), ["빨라요", "빠릅니다", "빨랐어요", "안 빨라요", "빠른", "빠르게"]);
});

test("the grammar quiz asks one form per tense and accepts Hangul or romanization", () => {
  const verbs = loadFrVerbs(read("verbs"), grammarSet("ko")), adjs = loadFrAdjectives(read("adjectives"), grammarSet("ko"));
  const pool = buildPool("ko", { conj: {}, decl: {}, adj: {}, frConj: verbs, frDecl: {}, frAdj: adjs, lvConj: {}, lvDecl: {}, lvAdj: {} });
  const q = pool.verbs.find((x) => x.card === "먹다" && x.label.includes("Formal"))!;
  assert.ok(q, "a formal question");
  for (const a of ["먹습니다", "먹 습니다", "meokseumnida"]) assert.equal(check(q, a, "ko"), "correct", a);
  assert.equal(check(q, "먹어요", "ko"), "wrong");
  const known = frKnownForms(verbs, {}, adjs, grammarSet("ko"));
  assert.ok(known["먹다"].includes("먹었어요"));
});

test("Hangul table: complete and correct", () => {
  const [cons, dbl, vow, comp, blocks] = hangulSections();
  assert.equal(cons.cells.length, 14); assert.equal(dbl.cells.length, 5); assert.equal(vow.cells.length, 10); assert.equal(comp.cells.length, 11);
  assert.equal(cons.cells.length + dbl.cells.length, 19); assert.equal(vow.cells.length + comp.cells.length, 21);
  assert.equal(blocks.cells.length, 140);
  const get = (c: string) => blocks.cells.find((x) => x.char === c)!;
  assert.equal(get("가").sound, "ga"); assert.equal(get("나").sound, "na"); assert.equal(get("서").sound, "seo"); assert.equal(get("하").sound, "ha"); assert.equal(get("츠").sound, "cheu");
  assert.equal(new Set(blocks.cells.map((c) => c.char)).size, 140);
  for (const c of [...cons.cells, ...vow.cells]) assert.ok(c.say.length === 1 && /[\uac00-\ud7a3]/.test(c.say), c.char);
});

test("A2, B1 and B2 lists: new cards, tables, sentences, the same checks as an AI answer", () => {
  const readL = (l: string, n: string) => JSON.parse(readFileSync(new URL(`../../users/_template/ko-en/${l}/${n}.json`, import.meta.url), "utf8"));
  const seen = new Set<string>(words.map((w) => w.word));
  for (const level of ["a2", "b1", "b2"]) {
    const ws = readL(level, "words") as { word: string; translation: string; sentence?: string }[];
    assert.ok(ws.length >= 45, level);
    for (const w of ws) { assert.ok(!seen.has(w.word), `${level}: ${w.word} is in an earlier list`); seen.add(w.word); assert.ok(w.sentence && hasKorean(w.sentence), `${level}: ${w.word} has no sentence`); }
    const data = { words: ws, verbs: readL(level, "verbs"), nouns: [], adjectives: readL(level, "adjectives"), examples: readL(level, "examples"), sentences: readL(level, "sentences") };
    const r = checkAndMerge({ words: [], verbs: [], nouns: [], adjectives: [], examples: {}, sentences: [] } as DeckData, JSON.stringify(data), "ko", ["ko", "en"]);
    assert.deepEqual(r.errors, [], level);
    const v = loadFrVerbs(data.verbs, grammarSet("ko"));
    assert.ok(Object.keys(v).length >= 14, level);
    for (const e of Object.values(v).flat()) assert.ok(e.tenses.formal[0].endsWith("니다"), String(e.infinitive));
  }
  const v = loadFrVerbs(readL("b2", "verbs"), grammarSet("ko"));
  assert.deepEqual(KO_TENSES.map((t) => v["짓다"][0].tenses[t][0]), ["지어요", "짓습니다", "지었어요", "지을 거예요", "안 지어요", "지으세요"]);
  assert.deepEqual(KO_TENSES.map((t) => v["가져오다"][0].tenses[t][0]).slice(0, 3), ["가져와요", "가져옵니다", "가져왔어요"]);
  const v2 = loadFrVerbs(readL("a2", "verbs"), grammarSet("ko"));
  assert.equal(v2["돕다"][0].tenses.present[0], "도와요"); assert.equal(v2["쉬다"][0].tenses.past[0], "쉬었어요"); assert.equal(v2["울다"][0].tenses.request[0], "우세요");
});
