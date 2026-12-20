import { test } from "node:test";
import assert from "node:assert/strict";
import { japaneseMatches, japaneseVariants, kanaKey, romajiToKana, toHiragana, toKatakana, hasJapanese } from "../src/core/japanese";
import { checkAnswer } from "../src/core/answer";
import { check as dungeonCheck } from "../src/dungeon/answers";

test("romaji to hiragana", () => {
  const cases: [string, string][] = [["tabemasu", "たべます"], ["gakkou", "がっこう"], ["shinbun", "しんぶん"], ["konnichiwa", "こんにちわ"], ["kinnen", "きんねん"],
    ["sensei", "せんせい"], ["ocha", "おちゃ"], ["kyou", "きょう"], ["nihon", "にほん"], ["n'a", "んあ"], ["hon", "ほん"], ["shashin", "しゃしん"], ["tsukue", "つくえ"], ["jikan", "じかん"],
    ["ohayō", "おはよう"], ["kippu", "きっぷ"], ["mattaku", "まったく"], ["chotto", "ちょっと"], ["ame", "あめ"], ["nn", "ん"]];
  for (const [r, k] of cases) assert.equal(romajiToKana(r), k, r);
  assert.equal(romajiToKana("kunrei: si ti tu hu zi"), "くんれい: し ち つ ふ じ");
});

test("katakana and hiragana are one thing for comparing", () => {
  assert.equal(toHiragana("コーヒー"), "こーひー"); assert.equal(toKatakana("こーひー"), "コーヒー");
  assert.equal(kanaKey("コーヒー を ください。"), kanaKey("こーひーをください"));
  assert.equal(hasJapanese("たべる"), true); assert.equal(hasJapanese("manger"), false);
});

test("a card 'たべる (食べる)' accepts kana, kanji, katakana and romaji; not another word", () => {
  const card = "たべる (食べる)";
  for (const ok of ["たべる", "食べる", "タベル", "taberu", "Taberu", "たべる (食べる)", " たべる "]) assert.equal(japaneseMatches(ok, card), true, ok);
  for (const no of ["のむ", "tabemasu", "", "食べます", "たべ"]) assert.equal(japaneseMatches(no, card), false, no);
  assert.deepEqual(japaneseVariants("ねこ (猫) / ネコ"), [kanaKey("ねこ (猫)"), kanaKey("ねこ"), kanaKey("猫")]);
  assert.equal(japaneseMatches("が", "か"), false);    // voiced and unvoiced are different letters
  assert.equal(japaneseMatches("kaki", "かき (柿) / かき (牡蠣)"), true);
});

test("the answer checkers use it", () => {
  assert.deepEqual(checkAnswer("neko", "ねこ (猫)"), [true, true]);
  assert.deepEqual(checkAnswer("inu", "ねこ (猫)"), [false, false]);
  assert.deepEqual(checkAnswer("le chat", "le chat"), [true, true]);          // other languages are untouched
  assert.deepEqual(dungeonCheck("gakkou", "がっこう (学校)"), [true, true]);
  assert.deepEqual(dungeonCheck("ecole", "がっこう (学校)"), [false, false]);
});
