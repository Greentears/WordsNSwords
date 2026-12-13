// Decks (languages), their names and special letters; the folder name of a person.

export const DEFAULT_DECK = "pl-en";
const DECK_NAMES: Record<string, string> = { "pl-en": "Polish → English", "fr-en": "French → English", "lv-lt": "Latvian → Lithuanian", "en-pl": "English → Polish", "nl-fr": "Dutch → French", "en-fr": "English → French" };
const TRANSLATION_NAMES: Record<string, string> = { en: "English", fr: "French", lt: "Lithuanian", pl: "Polish" };

/** The language you learn in a deck (its name, code and the special letters for the answer box) and the language
 *  its meanings are written in: a deck id is "<learned>-<meanings>", e.g. "pl-en" or "lv-lt". */
export function languageInfo(deckId: string): { name: string; code: string; letters: string[]; translation: string; translationCode: string } {
  const [code, meant = "en"] = deckId.split("-");
  const translation = TRANSLATION_NAMES[meant] ?? meant.toUpperCase();
  if (code === "fr") return { name: "French", code: "fr", letters: ["é", "è", "ê", "à", "â", "ç", "î", "ï", "ô", "ù", "û", "ë", "œ"], translation, translationCode: meant };
  if (code === "en") return { name: "English", code: "en", letters: [], translation, translationCode: meant };
  if (code === "nl") return { name: "Dutch", code: "nl", letters: ["ë", "ï", "é", "è", "ê", "ö", "ü"], translation, translationCode: meant };
  if (code === "lv") return { name: "Latvian", code: "lv", letters: ["ā", "č", "ē", "ģ", "ī", "ķ", "ļ", "ņ", "š", "ū", "ž"], translation, translationCode: meant };
  return { name: "Polish", code: "pl", letters: ["ą", "ć", "ę", "ł", "ń", "ó", "ś", "ź", "ż"], translation, translationCode: meant };
}

/** Readable name of a deck id such as "fr-en". */
export const deckLabel = (id: string): string => DECK_NAMES[id] ?? id;

/** The folder name for a name: lower case, no accents, letters / digits / - only (same rule as the PC app). */
export const userSlug = (name: string): string =>
  name.trim().toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9_-]+/g, "-").replace(/^[-_]+|[-_]+$/g, "");
