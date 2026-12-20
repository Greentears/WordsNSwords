// The Japanese syllabaries as data: every row is written once in romaji, the kana are made from it.
import { romajiToKana, toKatakana } from "./japanese";

export interface KanaCell { romaji: string; hira: string; kata: string }
export interface KanaSection { title: string; hint: string; columns: number; cells: (KanaCell | null)[] }

const cell = (romaji: string, kana?: string): KanaCell => { const hira = kana ?? romajiToKana(romaji); return { romaji, hira, kata: toKatakana(hira) }; };
/** null leaves an empty place in the grid. */
const row = (romajis: (string | null)[]): (KanaCell | null)[] => romajis.map((r) => (r ? cell(r) : null));

const VOWELS = ["a", "i", "u", "e", "o"];
const BASIC: (string | null)[][] = [
  VOWELS, ["ka", "ki", "ku", "ke", "ko"], ["sa", "shi", "su", "se", "so"], ["ta", "chi", "tsu", "te", "to"], ["na", "ni", "nu", "ne", "no"],
  ["ha", "hi", "fu", "he", "ho"], ["ma", "mi", "mu", "me", "mo"], ["ya", null, "yu", null, "yo"], ["ra", "ri", "ru", "re", "ro"], ["wa", null, null, null, "wo"],
];
const VOICED: string[][] = [
  ["ga", "gi", "gu", "ge", "go"], ["za", "ji", "zu", "ze", "zo"], ["da", "ji", "zu", "de", "do"], ["ba", "bi", "bu", "be", "bo"], ["pa", "pi", "pu", "pe", "po"],
];
// ぢ and づ sound like じ and ず: the kana are given, the romaji is the sound.
const VOICED_KANA: Record<string, string[]> = { "2": ["だ", "ぢ", "づ", "で", "ど"] };
const COMBO_STARTS = ["ki", "shi", "chi", "ni", "hi", "mi", "ri", "gi", "ji", "bi", "pi"];
const COMBO_ROMAJI: Record<string, string[]> = {
  ki: ["kya", "kyu", "kyo"], shi: ["sha", "shu", "sho"], chi: ["cha", "chu", "cho"], ni: ["nya", "nyu", "nyo"], hi: ["hya", "hyu", "hyo"], mi: ["mya", "myu", "myo"],
  ri: ["rya", "ryu", "ryo"], gi: ["gya", "gyu", "gyo"], ji: ["ja", "ju", "jo"], bi: ["bya", "byu", "byo"], pi: ["pya", "pyu", "pyo"],
};
const SMALL: Record<string, string> = { a: "ゃ", u: "ゅ", o: "ょ" };
const FIRST: Record<string, string> = { ki: "き", shi: "し", chi: "ち", ni: "に", hi: "ひ", mi: "み", ri: "り", gi: "ぎ", ji: "じ", bi: "び", pi: "ぴ" };

export function kanaSections(): KanaSection[] {
  const basic = [...BASIC.flatMap((r) => row(r)), cell("n", "ん"), null, null, null, null];
  const voiced = VOICED.flatMap((r, i) => (VOICED_KANA[String(i)] ? r.map((x, j) => cell(x, VOICED_KANA[String(i)][j])) : row(r)));
  const combos = COMBO_STARTS.flatMap((s) => COMBO_ROMAJI[s].map((r, j) => cell(r, FIRST[s] + SMALL[["a", "u", "o"][j]])));
  return [
    { title: "Basic sounds", hint: "46 letters. Read each row left to right: a i u e o.", columns: 5, cells: basic },
    { title: "Voiced sounds", hint: "Two small dashes (dakuten) or a small circle (handakuten) change the sound: か → が, は → ば → ぱ.", columns: 5, cells: voiced },
    { title: "Combined sounds", hint: "A small ゃ ゅ ょ after an i-letter makes one syllable: き + ゃ = きゃ (kya).", columns: 3, cells: combos },
  ];
}

export const KANA_TIPS: [string, string][] = [
  ["Long vowels", "Hiragana lengthens a vowel with あ い う: おかあさん (okaasan), おにいさん (oniisan), ありがとう (arigatō). Katakana uses a dash: コーヒー."],
  ["Small っ", "A small っ doubles the next consonant, a short pause: きって (kitte), がっこう (gakkō)."],
  ["Katakana", "Katakana is used for foreign words and names: テレビ (television), コーヒー (coffee), アメリカ (America)."],
  ["Particles", "は is read \"wa\", へ is read \"e\" and を is read \"o\" when they are particles: わたしは がくせいです。"],
];
