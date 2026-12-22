// Korean: Hangul syllables taken apart and put together, romanization (Revised Romanization, as it is pronounced),
// and comparing a typed answer with a card. A typed answer counts when it is the Hangul (spaces do not matter) or its romanization.

const BASE = 0xac00, LAST = 0xd7a3;
export const hasKorean = (s: string): boolean => /[\uac00-\ud7a3\u1100-\u11ff\u3130-\u318f]/.test(s);
const isSyllable = (c: string): boolean => { const n = c.charCodeAt(0); return n >= BASE && n <= LAST; };

/** The 19 initials, 21 vowels and 28 finals (the first final is "none") in Unicode order. */
export const INITIALS = ["ㄱ", "ㄲ", "ㄴ", "ㄷ", "ㄸ", "ㄹ", "ㅁ", "ㅂ", "ㅃ", "ㅅ", "ㅆ", "ㅇ", "ㅈ", "ㅉ", "ㅊ", "ㅋ", "ㅌ", "ㅍ", "ㅎ"];
export const VOWELS = ["ㅏ", "ㅐ", "ㅑ", "ㅒ", "ㅓ", "ㅔ", "ㅕ", "ㅖ", "ㅗ", "ㅘ", "ㅙ", "ㅚ", "ㅛ", "ㅜ", "ㅝ", "ㅞ", "ㅟ", "ㅠ", "ㅡ", "ㅢ", "ㅣ"];
export const FINALS = ["", "ㄱ", "ㄲ", "ㄳ", "ㄴ", "ㄵ", "ㄶ", "ㄷ", "ㄹ", "ㄺ", "ㄻ", "ㄼ", "ㄽ", "ㄾ", "ㄿ", "ㅀ", "ㅁ", "ㅂ", "ㅄ", "ㅅ", "ㅆ", "ㅇ", "ㅈ", "ㅊ", "ㅋ", "ㅌ", "ㅍ", "ㅎ"];

/** [initial, vowel, final] indexes of a syllable, or null when it is not a Hangul syllable. */
export function decompose(c: string): [number, number, number] | null {
  if (!c || !isSyllable(c)) return null;
  const n = c.charCodeAt(0) - BASE;
  return [Math.floor(n / 588), Math.floor((n % 588) / 28), n % 28];
}
/** A syllable from initial, vowel and final indexes: compose(11, 0, 0) is 아. */
export const compose = (l: number, v: number, t = 0): string => String.fromCharCode(BASE + (l * 21 + v) * 28 + t);

const VOWEL_RR = ["a", "ae", "ya", "yae", "eo", "e", "yeo", "ye", "o", "wa", "wae", "oe", "yo", "u", "wo", "we", "wi", "yu", "eu", "ui", "i"];
const INITIAL_RR = ["g", "kk", "n", "d", "tt", "r", "m", "b", "pp", "s", "ss", "", "j", "jj", "ch", "k", "t", "p", "h"];
// sound of a final at the end of a syllable (index in FINALS → one of ㄱㄴㄷㄹㅁㅂㅇ)
const FINAL_SOUND: Record<string, string> = { ㄱ: "ㄱ", ㄲ: "ㄱ", ㄳ: "ㄱ", ㄺ: "ㄱ", ㅋ: "ㄱ", ㄴ: "ㄴ", ㄵ: "ㄴ", ㄶ: "ㄴ", ㄷ: "ㄷ", ㅅ: "ㄷ", ㅆ: "ㄷ", ㅈ: "ㄷ", ㅊ: "ㄷ", ㅌ: "ㄷ", ㅎ: "ㄷ", ㄹ: "ㄹ", ㄼ: "ㄹ", ㄽ: "ㄹ", ㄾ: "ㄹ", ㅀ: "ㄹ", ㅁ: "ㅁ", ㄻ: "ㅁ", ㅂ: "ㅂ", ㅍ: "ㅂ", ㅄ: "ㅂ", ㄿ: "ㅂ", ㅇ: "ㅇ" };
const FINAL_RR: Record<string, string> = { ㄱ: "k", ㄴ: "n", ㄷ: "t", ㄹ: "l", ㅁ: "m", ㅂ: "p", ㅇ: "ng" };
// a double final, split when the next syllable starts with a vowel: the first stays, the second moves on
const SPLIT: Record<string, [string, string]> = { ㄳ: ["ㄱ", "ㅅ"], ㄵ: ["ㄴ", "ㅈ"], ㄶ: ["ㄴ", "ㅎ"], ㄺ: ["ㄹ", "ㄱ"], ㄻ: ["ㄹ", "ㅁ"], ㄼ: ["ㄹ", "ㅂ"], ㄽ: ["ㄹ", "ㅅ"], ㄾ: ["ㄹ", "ㅌ"], ㄿ: ["ㄹ", "ㅍ"], ㅀ: ["ㄹ", "ㅎ"], ㅄ: ["ㅂ", "ㅅ"] };
const initialIndex = (j: string): number => INITIALS.indexOf(j);

interface Syl { l: string; v: number; t: string }   // initial jamo, vowel index, final jamo ("" = none)

/** One word (no spaces) in Revised Romanization: "한국어" → "hangugeo", "감사합니다" → "gamsahamnida", "학교" → "hakgyo". */
export function romanizeWord(word: string): string {
  const parts: (Syl | string)[] = [];
  for (const ch of word.normalize("NFC")) {
    const d = decompose(ch);
    parts.push(d ? { l: INITIALS[d[0]], v: d[1], t: FINALS[d[2]] } : ch);
  }
  let out = "";
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    if (typeof p === "string") { out += p; continue; }
    out += initialRR(p.l) + VOWEL_RR[p.v];
    const fin = p.t;
    if (!fin) continue;
    const next = typeof parts[i + 1] === "object" ? (parts[i + 1] as Syl) : null;
    if (!next) { out += FINAL_RR[FINAL_SOUND[fin]] ?? ""; continue; }
    const n = next.l;
    if (n === "ㅇ") {   // a vowel follows: the final moves on to the next syllable (먹어요 meogeoyo, 읽어요 ilgeoyo)
      if (fin === "ㅇ") { out += "ng"; continue; }
      if (fin === "ㅎ") continue;   // silent: 좋아요 joayo
      if (SPLIT[fin]) { out += FINAL_RR[FINAL_SOUND[SPLIT[fin][0]]]; if (SPLIT[fin][1] !== "ㅎ") next.l = SPLIT[fin][1]; continue; }
      if ((fin === "ㄷ" || fin === "ㅌ") && next.v === 20) { next.l = fin === "ㄷ" ? "ㅈ" : "ㅊ"; continue; }   // 같이 gachi
      next.l = fin;
      continue;
    }
    let s = FINAL_SOUND[fin] ?? fin;
    if (fin === "ㅎ" && "ㄱㄷㅈ".includes(n)) { next.l = n === "ㄱ" ? "ㅋ" : n === "ㄷ" ? "ㅌ" : "ㅊ"; continue; }   // 좋다 jota
    if (n === "ㅎ" && "ㄱㄷㅂㅈ".includes(s)) { next.l = s === "ㄱ" ? "ㅋ" : s === "ㄷ" ? "ㅌ" : s === "ㅂ" ? "ㅍ" : "ㅊ"; continue; }   // 입학 iphak
    if (n === "ㄴ" && s === "ㄹ") { out += "l"; next.l = "L"; continue; }
    if (n === "ㄴ" || n === "ㅁ") { if (s === "ㄱ") s = "ㅇ"; else if (s === "ㄷ") s = "ㄴ"; else if (s === "ㅂ") s = "ㅁ"; }
    else if (n === "ㄹ") {
      if (s === "ㄴ" || s === "ㄹ") { out += "l"; next.l = "L"; continue; }   // 설날 seollal
      next.l = "ㄴ";   // 심리 simni, 종로 jongno
      if (s === "ㄱ") s = "ㅇ"; else if (s === "ㅂ") s = "ㅁ"; else if (s === "ㄷ") s = "ㄴ";
    }
    out += FINAL_RR[s] ?? "";
  }
  return out;
}
/** The consonant a syllable starts with ("L" is an ㄹ made into "l" by an ㄴ or ㄹ before it). */
function initialRR(initial: string): string {
  if (initial === "L") return "l";
  const i = initialIndex(initial);
  return i < 0 ? "" : INITIAL_RR[i];
}

/** Hangul text in Revised Romanization, word by word; anything else (punctuation, numbers) stays. */
export function romanize(text: string): string {
  return text.split(/(\s+|\/)/).map((tok) => (hasKorean(tok) ? tok.replace(/[\uac00-\ud7a3]+/g, (w) => romanizeWord(w)) : tok)).join("");
}

/** What a word is simply read letter by letter, without any change of sound (how many learners type it). */
function plainRomanize(text: string): string {
  return text.normalize("NFC").replace(/[\uac00-\ud7a3]/g, (c) => { const [l, v, t] = decompose(c)!; return INITIAL_RR[l] + VOWEL_RR[v] + (t ? FINAL_RR[FINAL_SOUND[FINALS[t]]] ?? "" : ""); });
}

const PUNCT = /[\s\u3000.,;:!?'"·、。！？「」『』（）()\-–—~〜…~]/g;
/** What two Korean texts are compared by: no spaces or punctuation; letters as written (NFC). */
export const hangulKey = (s: string): string => s.normalize("NFC").toLowerCase().replace(PUNCT, "");
const latinKey = (s: string): string => s.toLowerCase().replace(/[^a-z]/g, "");

/** The ways a card's Korean can be written: "은/는" gives 은/는, 은 and 는; " / " separates meanings. */
export function koreanVariants(expected: string): string[] {
  const out: string[] = [];
  for (const part of expected.split(" / ")) {
    const plain = part.replace(/\s*[(（][^)）]*[)）]/g, "").trim();
    for (const v of [part, plain, ...plain.split("/")]) { const k = hangulKey(v); if (k && !out.includes(k)) out.push(k); }
  }
  return out;
}

/** True when what was typed (Hangul, or romanization) is the expected Korean. */
export function koreanMatches(given: string, expected: string): boolean {
  const options = koreanVariants(expected);
  const g = hangulKey(given);
  if (g && options.includes(g)) return true;
  if (hasKorean(given)) return false;
  const typed = latinKey(given);
  if (!typed) return false;
  for (const part of expected.split(" / ")) {
    const plain = part.replace(/\s*[(（][^)）]*[)）]/g, "").trim();
    for (const v of [plain, ...plain.split("/")]) {
      if (!v) continue;
      if (latinKey(romanize(v)) === typed || latinKey(plainRomanize(v)) === typed) return true;
    }
  }
  return false;
}
