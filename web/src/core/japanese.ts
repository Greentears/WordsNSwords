// Japanese: reading and comparing what is typed. A card is written "たべる (食べる)": the kana first, the kanji in brackets.
// A typed answer counts when it is the kana, the kanji, the same in katakana, or the romaji (Hepburn or kunrei: "tabemasu").

export const KANA = /[\u3040-\u30ff]/;
export const hasJapanese = (s: string): boolean => /[\u3040-\u30ff\u3400-\u9fff]/.test(s);

/** Katakana to hiragana (ー and the small and voiced letters keep their place). */
export const toHiragana = (s: string): string => s.replace(/[\u30a1-\u30f6]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
export const toKatakana = (s: string): string => s.replace(/[\u3041-\u3096]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60));

const ROMAJI: Record<string, string> = {
  a: "あ", i: "い", u: "う", e: "え", o: "お", ka: "か", ki: "き", ku: "く", ke: "け", ko: "こ", sa: "さ", shi: "し", si: "し", su: "す", se: "せ", so: "そ",
  ta: "た", chi: "ち", ti: "ち", tsu: "つ", tu: "つ", te: "て", to: "と", na: "な", ni: "に", nu: "ぬ", ne: "ね", no: "の", ha: "は", hi: "ひ", fu: "ふ", hu: "ふ", he: "へ", ho: "ほ",
  ma: "ま", mi: "み", mu: "む", me: "め", mo: "も", ya: "や", yu: "ゆ", yo: "よ", ra: "ら", ri: "り", ru: "る", re: "れ", ro: "ろ", wa: "わ", wo: "を",
  ga: "が", gi: "ぎ", gu: "ぐ", ge: "げ", go: "ご", za: "ざ", ji: "じ", zi: "じ", zu: "ず", ze: "ぜ", zo: "ぞ", da: "だ", di: "ぢ", du: "づ", de: "で", do: "ど",
  ba: "ば", bi: "び", bu: "ぶ", be: "べ", bo: "ぼ", pa: "ぱ", pi: "ぴ", pu: "ぷ", pe: "ぺ", po: "ぽ",
  kya: "きゃ", kyu: "きゅ", kyo: "きょ", sha: "しゃ", shu: "しゅ", sho: "しょ", sya: "しゃ", syu: "しゅ", syo: "しょ", cha: "ちゃ", chu: "ちゅ", cho: "ちょ", tya: "ちゃ", tyu: "ちゅ", tyo: "ちょ",
  nya: "にゃ", nyu: "にゅ", nyo: "にょ", hya: "ひゃ", hyu: "ひゅ", hyo: "ひょ", mya: "みゃ", myu: "みゅ", myo: "みょ", rya: "りゃ", ryu: "りゅ", ryo: "りょ",
  gya: "ぎゃ", gyu: "ぎゅ", gyo: "ぎょ", ja: "じゃ", ju: "じゅ", jo: "じょ", jya: "じゃ", jyu: "じゅ", jyo: "じょ", zya: "じゃ", zyu: "じゅ", zyo: "じょ",
  bya: "びゃ", byu: "びゅ", byo: "びょ", pya: "ぴゃ", pyu: "ぴゅ", pyo: "ぴょ", dya: "ぢゃ", dyu: "ぢゅ", dyo: "ぢょ",
  fa: "ふぁ", fi: "ふぃ", fe: "ふぇ", fo: "ふぉ", ve: "ゔぇ", va: "ゔぁ", vi: "ゔぃ", vo: "ゔぉ", vu: "ゔ", she: "しぇ", che: "ちぇ", je: "じぇ", ti2: "てぃ", thi: "てぃ", dhi: "でぃ", wi: "うぃ", we: "うぇ",
  la: "ぁ", li: "ぃ", lu: "ぅ", le: "ぇ", lo: "ぉ", xa: "ぁ", xi: "ぃ", xu: "ぅ", xe: "ぇ", xo: "ぉ", xya: "ゃ", xyu: "ゅ", xyo: "ょ", xtu: "っ", xtsu: "っ", ltu: "っ", ltsu: "っ",
};
const MACRONS: Record<string, string> = { ā: "aa", ī: "ii", ū: "uu", ē: "ee", ō: "ou", â: "aa", î: "ii", û: "uu", ê: "ee", ô: "ou" };
const LONGEST = 4;

/** Romaji to hiragana: "tabemasu" gives たべます, "gakkou" がっこう, "konnichiwa" こんにちわ (wa for は is not guessed). Letters that are not romaji stay as they are. */
export function romajiToKana(text: string): string {
  const s = text.toLowerCase().replace(/[āīūēōâîûêô]/g, (c) => MACRONS[c]);
  let out = "", i = 0;
  while (i < s.length) {
    const c = s[i], next = s[i + 1];
    if (!/[a-z']/.test(c)) { out += c; i++; continue; }
    if (c === "n" && next === "'") { out += "ん"; i += 2; continue; }
    if (c === "n" && !(next !== undefined && /[aiueoy]/.test(next))) {   // ん: an n that does not start na / ni / nya...
      out += "ん";
      i += next === "n" && !/[aiueoy]/.test(s[i + 2] ?? "") ? 2 : 1;      // "nn" typed for ん, but "kinnen" is きんねん
      continue;
    }
    if (c === next && /[bcdfghjkmpqrstvwxyz]/.test(c)) { out += "っ"; i++; continue; }
    let matched = false;
    for (let len = Math.min(LONGEST, s.length - i); len >= 1; len--) {
      const kana = ROMAJI[s.slice(i, i + len)];
      if (kana) { out += kana; i += len; matched = true; break; }
    }
    if (!matched) { out += c; i++; }
  }
  return out;
}

const PUNCT = /[\s\u3000.,;:!?'"・、。！？「」『』（）()\-–—~〜…]/g;
/** What two Japanese texts are compared by: katakana as hiragana, no spaces or punctuation, no marks of any kind. */
export const kanaKey = (s: string): string => toHiragana(s.normalize("NFC").toLowerCase()).replace(PUNCT, "");

/** The ways a card's Japanese can be written: "たべる (食べる)" gives たべる, 食べる and the whole; a slash separates meanings. */
export function japaneseVariants(expected: string): string[] {
  const out: string[] = [];
  for (const part of expected.split(" / ")) {
    const plain = part.replace(/\s*[(（][^)）]*[)）]/g, "").trim();
    const inside = [...part.matchAll(/[(（]([^)）]*)[)）]/g)].map((m) => m[1].trim());
    for (const v of [part, plain, ...inside]) { const k = kanaKey(v); if (k && !out.includes(k)) out.push(k); }
  }
  return out;
}

/** True when what was typed (kana, kanji or romaji) is the expected Japanese. */
export function japaneseMatches(given: string, expected: string): boolean {
  const options = new Set(japaneseVariants(expected));
  const tries = [given, given.replace(/\s*[(（][^)）]*[)）]/g, ""), romajiToKana(given), romajiToKana(given.replace(/\s*[(（][^)）]*[)）]/g, ""))];
  return tries.some((t) => { const k = kanaKey(t); return k !== "" && options.has(k); });
}
