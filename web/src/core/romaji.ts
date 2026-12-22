// Kana → romaji (Hepburn without macrons: "gakkou", "oishii"), for the little line under Japanese text.
import { toHiragana } from "./japanese";
import { hasKorean, romanize } from "./korean";

const BASE: Record<string, string> = {
  あ: "a", い: "i", う: "u", え: "e", お: "o", か: "ka", き: "ki", く: "ku", け: "ke", こ: "ko", さ: "sa", し: "shi", す: "su", せ: "se", そ: "so",
  た: "ta", ち: "chi", つ: "tsu", て: "te", と: "to", な: "na", に: "ni", ぬ: "nu", ね: "ne", の: "no", は: "ha", ひ: "hi", ふ: "fu", へ: "he", ほ: "ho",
  ま: "ma", み: "mi", む: "mu", め: "me", も: "mo", や: "ya", ゆ: "yu", よ: "yo", ら: "ra", り: "ri", る: "ru", れ: "re", ろ: "ro", わ: "wa", ゐ: "i", ゑ: "e", を: "o", ん: "n",
  が: "ga", ぎ: "gi", ぐ: "gu", げ: "ge", ご: "go", ざ: "za", じ: "ji", ず: "zu", ぜ: "ze", ぞ: "zo", だ: "da", ぢ: "ji", づ: "zu", で: "de", ど: "do",
  ば: "ba", び: "bi", ぶ: "bu", べ: "be", ぼ: "bo", ぱ: "pa", ぴ: "pi", ぷ: "pu", ぺ: "pe", ぽ: "po", ぁ: "a", ぃ: "i", ぅ: "u", ぇ: "e", ぉ: "o", ゔ: "vu",
};
const SMALL: Record<string, string> = { ゃ: "ya", ゅ: "yu", ょ: "yo" };
const VOWEL = /[aiueo]$/;

/** Romaji of kana text; anything that is not kana (kanji, spaces, punctuation) is kept or dropped by the caller. */
export function kanaToRomaji(text: string): string {
  const s = toHiragana(text);
  let out = "", doubled = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i], next = s[i + 1];
    if (c === "っ") { doubled = true; continue; }
    if (c === "ー") { const m = out.match(/[aiueo]$/); out += m ? m[0] : ""; continue; }
    let r = BASE[c];
    if (r === undefined) { out += c; doubled = false; continue; }
    if (next && SMALL[next] && r.endsWith("i")) {   // きゃ → kya, しゃ → sha, ちゃ → cha, じゃ → ja
      const y = SMALL[next];
      r = r === "shi" ? "sh" + y.slice(1) : r === "chi" ? "ch" + y.slice(1) : r === "ji" ? "j" + y.slice(1) : r.slice(0, -1) + y; i++;
    } else if (next && "ぁぃぅぇぉ".includes(next) && /^(f|v|sh|ch|j|ts)/.test(r)) { r = r.replace(/[aiueo]+$/, "").replace(/u$/, "") + BASE[next]; i++; }   // ふぁ → fa, ちぇ → che
    if (doubled) { r = (r.startsWith("ch") ? "t" : r[0]) + r; doubled = false; }
    if (c === "ん" && next && /[あいうえおやゆよ]/.test(next)) r = "n'";
    out += r;
  }
  return out;
}

/**
 * The romaji line of a card or form: "たべる (食べる)" → "taberu"; a sentence "わたしは がくせいです。" → "watashi wa gakusei desu.".
 * The kanji in brackets are dropped (the kana already say the reading); returns "" when there is no kana.
 */
export function romajiOf(text: string): string {
  if (hasKorean(text)) return romanize(text.replace(/\s*[(（][^)）]*[)）]/g, ""));   // Korean: Revised Romanization
  if (!/[\u3040-\u30ff]/.test(text)) return "";
  const main = text.replace(/\s*[(（][^)）]*[)）]/g, "").split(" / ")[0];
  const words = main.split(/\s+/).filter(Boolean).map((tok) => {
    const m = tok.match(/^(.*?)([、。？！?!,.]*)$/)!;
    let body = m[1], tail = m[2].replace("。", ".").replace("、", ",").replace("？", "?").replace("！", "!");
    if (/^(こんにちは|こんばんは)$/.test(body)) return kanaToRomaji(body.slice(0, -1)) + "wa" + tail;
    const particle = body.length > 1 && /[はをへ]$/.test(body) ? body.slice(-1) : "";
    if (particle) body = body.slice(0, -1);
    const r = kanaToRomaji(body);
    return particle ? `${r} ${particle === "は" ? "wa" : particle === "を" ? "o" : "e"}${tail}` : r + tail;
  });
  return words.join(" ");
}

let shown = true;
export const setRomajiShown = (on: boolean): void => { shown = on; };
export const romajiShown = (): boolean => shown;
