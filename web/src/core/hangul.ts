// The Korean alphabet (Hangul) as data: consonants, vowels and the syllable blocks they make.
import { INITIALS, VOWELS, compose, romanizeWord } from "./korean";

export interface HangulCell { char: string; sound: string; say: string }
export interface HangulSection { title: string; hint: string; columns: number; cells: HangulCell[]; dense?: boolean }

const BASIC_CONSONANTS: [string, string][] = [["ㄱ", "g / k"], ["ㄴ", "n"], ["ㄷ", "d / t"], ["ㄹ", "r / l"], ["ㅁ", "m"], ["ㅂ", "b / p"], ["ㅅ", "s"], ["ㅇ", "– / ng"], ["ㅈ", "j"], ["ㅊ", "ch"], ["ㅋ", "k"], ["ㅌ", "t"], ["ㅍ", "p"], ["ㅎ", "h"]];
const DOUBLE_CONSONANTS: [string, string][] = [["ㄲ", "kk"], ["ㄸ", "tt"], ["ㅃ", "pp"], ["ㅆ", "ss"], ["ㅉ", "jj"]];
const BASIC_VOWELS: [string, string][] = [["ㅏ", "a"], ["ㅑ", "ya"], ["ㅓ", "eo"], ["ㅕ", "yeo"], ["ㅗ", "o"], ["ㅛ", "yo"], ["ㅜ", "u"], ["ㅠ", "yu"], ["ㅡ", "eu"], ["ㅣ", "i"]];
const COMPOUND_VOWELS: [string, string][] = [["ㅐ", "ae"], ["ㅒ", "yae"], ["ㅔ", "e"], ["ㅖ", "ye"], ["ㅘ", "wa"], ["ㅙ", "wae"], ["ㅚ", "oe"], ["ㅝ", "wo"], ["ㅞ", "we"], ["ㅟ", "wi"], ["ㅢ", "ui"]];

const SILENT = INITIALS.indexOf("ㅇ");
/** What the voice says for a lone letter: a consonant with ㅏ, a vowel with the silent ㅇ in front. */
const sayConsonant = (j: string): string => compose(INITIALS.indexOf(j), 0);
const sayVowel = (j: string): string => compose(SILENT, VOWELS.indexOf(j));

export function hangulSections(): HangulSection[] {
  const blocks: HangulCell[] = BASIC_CONSONANTS.flatMap(([c]) => BASIC_VOWELS.map(([v]) => {
    const char = compose(INITIALS.indexOf(c), VOWELS.indexOf(v));
    return { char, sound: romanizeWord(char), say: char };
  }));
  return [
    { title: "Basic consonants", hint: "14 consonants. ㅇ is silent at the start of a syllable and sounds like \"ng\" at the end.", columns: 5, cells: BASIC_CONSONANTS.map(([c, s]) => ({ char: c, sound: s, say: sayConsonant(c) })) },
    { title: "Double consonants", hint: "The same letter twice is tenser and sharper, with no puff of air: 가 (ga) and 까 (kka).", columns: 5, cells: DOUBLE_CONSONANTS.map(([c, s]) => ({ char: c, sound: s, say: sayConsonant(c) })) },
    { title: "Basic vowels", hint: "10 vowels. A vertical stroke (ㅏ ㅓ ㅣ) goes to the right of the consonant, a horizontal one (ㅗ ㅜ ㅡ) below it.", columns: 5, cells: BASIC_VOWELS.map(([v, s]) => ({ char: v, sound: s, say: sayVowel(v) })) },
    { title: "Compound vowels", hint: "Two vowels written together: ㅏ + ㅣ = ㅐ, ㅗ + ㅏ = ㅘ.", columns: 4, cells: COMPOUND_VOWELS.map(([v, s]) => ({ char: v, sound: s, say: sayVowel(v) })) },
    { title: "Syllable blocks", hint: "Every syllable is a block: consonant + vowel (가), and sometimes a consonant at the bottom (한). Each row is one consonant with the 10 basic vowels.", columns: 10, cells: blocks, dense: true },
  ];
}

export const HANGUL_TIPS: [string, string][] = [
  ["Silent ㅇ", "A syllable that starts with a vowel is written with ㅇ in front: 아 (a), 이 (i), 오 (o). At the bottom of a block, ㅇ sounds like \"ng\": 한강 (Hangang)."],
  ["Final consonant (받침)", "A consonant at the bottom closes the syllable: 한 (han), 국 (guk), 밥 (bap). Before a vowel it moves to the next syllable: 먹어요 sounds like meo-geo-yo."],
  ["Sounds that change", "ㄱ ㄷ ㅂ ㅈ are softer (g d b j) between vowels and sharper (k t p) at the end of a syllable. ㄹ is \"r\" before a vowel and \"l\" at the end."],
  ["Particles", "Particles are written after the word and change with the last letter: 은 / 는 and 이 / 가 and 을 / 를 (the first one after a consonant, the second after a vowel)."],
  ["Reading order", "Read each block left to right, top to bottom, and the blocks left to right, like a line of text. There are no capital letters."],
];
