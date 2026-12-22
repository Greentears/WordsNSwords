// Decks (languages), their names and special letters; the folder name of a person.

import { aiLanguage } from "./aidecks";

export const DEFAULT_DECK = "pl-en";
const DECK_NAMES: Record<string, string> = { "pl-en": "Polish → English", "fr-en": "French → English", "lv-lt": "Latvian → Lithuanian", "en-pl": "English → Polish", "nl-fr": "Dutch → French", "en-fr": "English → French", "ja-fr": "Japanese → French", "ko-en": "Korean → English" };
const TRANSLATION_NAMES: Record<string, string> = { en: "English", fr: "French", lt: "Lithuanian", pl: "Polish" };
const translationName = (code: string): string => TRANSLATION_NAMES[code] ?? aiLanguage(code)?.name ?? code.toUpperCase();

/** The language you learn in a deck (its name, code and the special letters for the answer box) and the language
 *  its meanings are written in: a deck id is "<learned>-<meanings>", e.g. "pl-en" or "lv-lt". */
export function languageInfo(deckId: string): { name: string; code: string; letters: string[]; translation: string; translationCode: string } {
  const [code, meant = "en"] = deckId.split("-");
  const translation = translationName(meant);
  if (code === "fr") return { name: "French", code: "fr", letters: ["é", "è", "ê", "à", "â", "ç", "î", "ï", "ô", "ù", "û", "ë", "œ"], translation, translationCode: meant };
  if (code === "en") return { name: "English", code: "en", letters: [], translation, translationCode: meant };
  if (code === "nl") return { name: "Dutch", code: "nl", letters: ["ë", "ï", "é", "è", "ê", "ö", "ü"], translation, translationCode: meant };
  if (code === "ko") return { name: "Korean", code: "ko", letters: [], translation, translationCode: meant };
  if (code === "ja") return { name: "Japanese", code: "ja", letters: [], translation, translationCode: meant };
  if (code === "lv") return { name: "Latvian", code: "lv", letters: ["ā", "č", "ē", "ģ", "ī", "ķ", "ļ", "ņ", "š", "ū", "ž"], translation, translationCode: meant };
  const other = aiLanguage(code);   // any other language: a deck written by the AI (core/aidecks.ts)
  if (other && code !== "pl") return { name: other.name, code, letters: other.letters ?? [], translation, translationCode: meant };
  return { name: "Polish", code: "pl", letters: ["ą", "ć", "ę", "ł", "ń", "ó", "ś", "ź", "ż"], translation, translationCode: meant };
}

/** Readable name of a deck id such as "fr-en". */
export const deckLabel = (id: string): string => {
  if (DECK_NAMES[id]) return DECK_NAMES[id];
  const [a, b = "en"] = id.split("-");
  return aiLanguage(a) ? `${aiLanguage(a)!.name} → ${translationName(b)}` : id;
};

/** The folder name for a name: lower case, no accents, letters / digits / - only (same rule as the PC app). */
/** A test name: it opens the starter deck of every language and keeps nothing online. */
export const ADMIN_SLUG = "admin";
/** "admin", or any name ending in "test" ("DevoriahTest", "my-test"): it only unlocks the public starter decks. */
export const isTestName = (name: string): boolean => { const s = userSlug(name); return s === ADMIN_SLUG || /test$/.test(s); };
export const userSlug = (name: string): string =>
  name.trim().toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9_-]+/g, "-").replace(/^[-_]+|[-_]+$/g, "");
