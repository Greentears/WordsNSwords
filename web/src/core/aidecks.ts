/**
 * A starter deck for ANY language pair, written by the built-in AI (not available yet: see features.ts).
 *
 * The AI is behind a small interface (`AiProvider`): when it exists it registers itself with `setAiProvider`, until then
 * nothing here shows or runs. A deck is made in batches of words by theme; every answer goes through the same check and
 * merge as words a person pastes in (`App.addWords`), so a bad answer is rejected, never half-added.
 */
import { features } from "../features";
import { sharedStore } from "./shared";
import type { Json } from "./newwords";
import { isLevel, levelText, themeRequest, withLevel } from "./prompt";

export interface AiLanguage { code: string; name: string; native: string; letters?: string[] }

/** The languages offered when making a deck: the code is the deck id part ("es-fr" = learn Spanish, meanings in French). */
export const AI_LANGUAGES: AiLanguage[] = [
  { code: "en", name: "English", native: "English" },
  { code: "fr", name: "French", native: "Français", letters: ["é", "è", "ê", "à", "â", "ç", "î", "ï", "ô", "ù", "û", "ë", "œ"] },
  { code: "nl", name: "Dutch", native: "Nederlands", letters: ["ë", "ï", "é", "è", "ê", "ö", "ü"] },
  { code: "de", name: "German", native: "Deutsch", letters: ["ä", "ö", "ü", "ß"] },
  { code: "es", name: "Spanish", native: "Español", letters: ["á", "é", "í", "ó", "ú", "ñ", "ü", "¿", "¡"] },
  { code: "it", name: "Italian", native: "Italiano", letters: ["à", "è", "é", "ì", "ò", "ù"] },
  { code: "pt", name: "Portuguese", native: "Português", letters: ["á", "â", "ã", "à", "ç", "é", "ê", "í", "ó", "ô", "õ", "ú"] },
  { code: "pl", name: "Polish", native: "Polski", letters: ["ą", "ć", "ę", "ł", "ń", "ó", "ś", "ź", "ż"] },
  { code: "lt", name: "Lithuanian", native: "Lietuvių", letters: ["ą", "č", "ę", "ė", "į", "š", "ų", "ū", "ž"] },
  { code: "lv", name: "Latvian", native: "Latviešu", letters: ["ā", "č", "ē", "ģ", "ī", "ķ", "ļ", "ņ", "š", "ū", "ž"] },
  { code: "et", name: "Estonian", native: "Eesti", letters: ["ä", "ö", "õ", "ü", "š", "ž"] },
  { code: "fi", name: "Finnish", native: "Suomi", letters: ["ä", "ö", "å"] },
  { code: "sv", name: "Swedish", native: "Svenska", letters: ["å", "ä", "ö"] },
  { code: "da", name: "Danish", native: "Dansk", letters: ["æ", "ø", "å"] },
  { code: "no", name: "Norwegian", native: "Norsk", letters: ["æ", "ø", "å"] },
  { code: "cs", name: "Czech", native: "Čeština", letters: ["á", "č", "ď", "é", "ě", "í", "ň", "ó", "ř", "š", "ť", "ú", "ů", "ý", "ž"] },
  { code: "sk", name: "Slovak", native: "Slovenčina", letters: ["á", "ä", "č", "ď", "é", "í", "ĺ", "ľ", "ň", "ó", "ô", "ŕ", "š", "ť", "ú", "ý", "ž"] },
  { code: "sl", name: "Slovenian", native: "Slovenščina", letters: ["č", "š", "ž"] },
  { code: "hr", name: "Croatian", native: "Hrvatski", letters: ["č", "ć", "đ", "š", "ž"] },
  { code: "hu", name: "Hungarian", native: "Magyar", letters: ["á", "é", "í", "ó", "ö", "ő", "ú", "ü", "ű"] },
  { code: "ro", name: "Romanian", native: "Română", letters: ["ă", "â", "î", "ș", "ț"] },
  { code: "bg", name: "Bulgarian", native: "Български" },
  { code: "el", name: "Greek", native: "Ελληνικά" },
  { code: "tr", name: "Turkish", native: "Türkçe", letters: ["ç", "ğ", "ı", "İ", "ö", "ş", "ü"] },
  { code: "ru", name: "Russian", native: "Русский" },
  { code: "uk", name: "Ukrainian", native: "Українська" },
  { code: "ar", name: "Arabic", native: "العربية" },
  { code: "he", name: "Hebrew", native: "עברית" },
  { code: "fa", name: "Persian", native: "فارسی" },
  { code: "hi", name: "Hindi", native: "हिन्दी" },
  { code: "bn", name: "Bengali", native: "বাংলা" },
  { code: "zh", name: "Chinese", native: "中文" },
  { code: "ja", name: "Japanese", native: "日本語" },
  { code: "ko", name: "Korean", native: "한국어" },
  { code: "vi", name: "Vietnamese", native: "Tiếng Việt" },
  { code: "th", name: "Thai", native: "ไทย" },
  { code: "id", name: "Indonesian", native: "Bahasa Indonesia" },
  { code: "ms", name: "Malay", native: "Bahasa Melayu" },
];

export const aiLanguage = (code: string): AiLanguage | undefined => AI_LANGUAGES.find((l) => l.code === code);

/** The language of the phone, when it is one we can make decks for; otherwise English. */
export function phoneLanguage(browserLanguage = typeof navigator !== "undefined" ? navigator.language : ""): string {
  const code = browserLanguage.slice(0, 2).toLowerCase();
  const fixed = code === "nb" || code === "nn" ? "no" : code === "iw" ? "he" : code;   // old and regional codes
  return aiLanguage(fixed) ? fixed : "en";
}

/** "es-fr": learn Spanish, its meanings in French (the same "<learned>-<meanings>" as every deck). */
export const aiDeckId = (learn: string, spoken: string): string => `${learn}-${spoken}`;

/** Why a pair cannot be made, or "" when it can. */
export function pairProblem(learn: string, spoken: string): string {
  if (!aiLanguage(learn) || !aiLanguage(spoken)) return "Choose a language from the list.";
  if (learn === spoken) return "Choose two different languages.";
  return "";
}

// ------------------------------------------------------------------ the AI

/** What the built-in AI has to offer: send a prompt, get the answer text. */
export interface AiProvider {
  name: string;
  ready(): boolean;
  complete(prompt: string, signal?: AbortSignal): Promise<string>;
}
let provider: AiProvider | null = null;
/** The built-in AI calls this when it is there. */
export function setAiProvider(p: AiProvider | null): void { provider = p; }
export const aiProvider = (): AiProvider | null => (provider && provider.ready() ? provider : null);
/** True when the deck maker may show: the switch is on and an AI or the shared database is there (a pack somebody made before costs no AI). */
export const aiDecksAvailable = (): boolean => features.aiDecks && (aiProvider() !== null || sharedStore() !== null);
/** True when "Write them with the AI" may show in Add words. */
export const aiWordsAvailable = (): boolean => features.aiWords && aiProvider() !== null;

// ------------------------------------------------------------------ the prompt

/** The prompt for any pair: the words are chosen by the AI (`{WORDS}` is replaced by the request), cards only (no grammar tables). */
export function deckPrompt(learn: string, spoken: string): string {
  const L = aiLanguage(learn)?.name ?? learn, S = aiLanguage(spoken)?.name ?? spoken;
  return `You are helping me build a ${L} -> ${S} vocabulary deck (I speak ${S} and I am learning ${L}). For the words at the end, write ONE JSON object
and nothing else: no explanation, no markdown fence.

DICTIONARY FORM FIRST (most important rule):
Every card is the dictionary form of a word, written in ${L} in its normal script, never in romanisation: a verb in its infinitive, a noun in the singular
(with its article when ${L} has articles that belong to the word), an adjective in its basic form. The "translation" is the meaning of that
form in ${S}, in its dictionary form too. Never make a card for an inflected form. Fixed phrases ("good morning") are allowed as one card.
If a word has alternatives, separate them with " / ".

"words": one entry per word:
  {"word": "<${L} card text>", "translation": "<short ${S} meaning>",
   "sentence": "<one natural ${L} sentence using the word, level A2-B1>",
   "sentence_translation": "<its ${S} translation>"}

"examples": {"<card text exactly>": [two more natural sentences {"${learn}": "<${L}>", "${spoken}": "<${S}>"} using the word in different situations]}

"sentences": 5 to 8 short practice sentences that combine several of the words:
  [{"${learn}": "<${L}>", "${spoken}": "<${S}>", "words": ["<card text of each word used>"]}]

There are no grammar tables for this language: "verbs", "nouns" and "adjectives" are always empty lists [].

FORMAT (important, the answer is checked by a program):
- The top level is ONE object with exactly these six keys: "words", "verbs", "nouns", "adjectives", "examples", "sentences".
  Always include all six; "verbs", "nouns" and "adjectives" are [].
- "words" and "sentences" are ALWAYS arrays [ ... ], even with a single entry.
- "examples" is an object whose keys are card texts and whose values are ARRAYS of two sentence objects (never a single object).
- Use only straight double quotes ". Never curly quotes and never a backslash before a bracket or any other character.
- Put the ENTIRE JSON inside ONE code block (\`\`\`json ... \`\`\`), as one single block that is never split. Write nothing before or after it.

WORDS:
{WORDS}`;
}

/** The themes of a starter deck, in order: the first words, then everyday life. */
export const STARTER_THEMES = [
  "greetings and the very first words", "family and people", "food and drink", "the home and daily life",
  "numbers, time and the calendar", "travel and places", "work and school", "feelings, health and the body",
];
export const STARTER_WORDS_PER_THEME = 8;

/** The full prompt for one batch of words. */
export function batchPrompt(o: { learn: string; spoken: string; level: string; theme: string; count: number; have: string[] }): string {
  const L = aiLanguage(o.learn)?.name ?? o.learn;
  const request = themeRequest({ language: L, theme: o.theme, count: o.count, level: o.level, have: o.have });
  return withLevel(deckPrompt(o.learn, o.spoken), o.level).replace("{WORDS}", () => request);
}

/** The same prompt again, with what was wrong in the first answer. */
export function retryPrompt(prompt: string, errors: string[]): string {
  return `${prompt}\n\nYour previous answer was rejected by the checking program for these reasons. Answer again with the corrected JSON (the whole object, in one code block):\n${errors.slice(0, 8).map((e) => `- ${e}`).join("\n")}`;
}

// ------------------------------------------------------------------ making the deck

export interface MakeDeckOptions {
  learn: string;
  spoken: string;
  level?: string;
  provider: AiProvider;
  /** The words the deck has now (so a batch never repeats one). */
  have: () => string[];
  /** Check and add an answer: `App.addWords`. */
  add: (text: string) => Promise<{ errors: string[]; counts?: { words: number } }>;
  themes?: string[];
  perTheme?: number;
  retries?: number;
  onProgress?: (done: number, total: number) => void;
  /** A batch was wrong and is being asked again (`attempt` 1 = the first retry). */
  onRetry?: (theme: string, attempt: number) => void;
  signal?: AbortSignal;
}
export interface MakeDeckResult { added: number; failedThemes: string[]; stopped: "done" | "cancelled" | "unavailable" }

/** Write a starter deck batch by batch. A batch whose answer stays wrong after the retries is skipped; an AI that fails stops it. */
export async function makeDeck(o: MakeDeckOptions): Promise<MakeDeckResult> {
  const themes = o.themes ?? STARTER_THEMES;
  const level = isLevel(o.level ?? "") ? (o.level as string) : "";
  const retries = o.retries ?? 2;
  let added = 0;
  const failedThemes: string[] = [];
  o.onProgress?.(0, themes.length);
  for (let i = 0; i < themes.length; i++) {
    if (o.signal?.aborted) return { added, failedThemes, stopped: "cancelled" };
    const base = batchPrompt({ learn: o.learn, spoken: o.spoken, level, theme: themes[i], count: o.perTheme ?? STARTER_WORDS_PER_THEME, have: o.have() });
    let prompt = base, ok = false;
    for (let attempt = 0; attempt <= retries && !ok; attempt++) {
      let text: string;
      try { text = await o.provider.complete(prompt, o.signal); } catch { return { added, failedThemes, stopped: o.signal?.aborted ? "cancelled" : "unavailable" }; }
      const r = await o.add(text);
      if (r.errors.length === 0) { ok = true; added += r.counts?.words ?? 0; } else if (attempt < retries) { prompt = retryPrompt(base, r.errors); o.onRetry?.(themes[i], attempt + 1); }
    }
    if (!ok) failedThemes.push(themes[i]);
    o.onProgress?.(i + 1, themes.length);
  }
  return { added, failedThemes, stopped: "done" };
}

export { levelText };


// ------------------------------------------------------------------ words added later (Add words)

/** Join the checked answers of several batches into one answer: words, tables and sentences in a row, examples together. */
export function mergeAnswers(parts: Json[]): Json {
  const out: Json = { words: [], verbs: [], nouns: [], adjectives: [], examples: {}, sentences: [] };
  for (const p of parts) {
    for (const k of ["words", "verbs", "nouns", "adjectives", "sentences"]) if (Array.isArray(p[k])) (out[k] as unknown[]).push(...(p[k] as unknown[]));
    if (p.examples && typeof p.examples === "object") Object.assign(out.examples as object, p.examples);
  }
  return out;
}

/** How many words one request to the AI asks for (long answers go wrong more often). */
export const WORDS_PER_REQUEST = 10;

/** Split a count into requests of at most WORDS_PER_REQUEST: 25 -> [10, 10, 5]. */
export function splitCount(n: number): number[] {
  const out: number[] = [];
  for (let left = Math.max(0, Math.floor(n)); left > 0; left -= WORDS_PER_REQUEST) out.push(Math.min(WORDS_PER_REQUEST, left));
  return out;
}

export interface WriteWordsOptions {
  provider: AiProvider;
  /** One prompt per request; it is given the words the earlier requests wrote, so none repeats. */
  prompts: ((written: string[]) => string)[];
  /** Check one answer (`App.reviewWords`): the problems, or the data. */
  check: (text: string) => { errors: string[]; data?: Json };
  retries?: number;
  onProgress?: (done: number, total: number) => void;
  onRetry?: (attempt: number) => void;
  signal?: AbortSignal;
}
export interface WriteWordsResult { data: Json | null; failed: number; stopped: "done" | "cancelled" | "unavailable" }

/** Ask for the words request by request; the checked answers come back as one (null when nothing was written). */
export async function writeWords(o: WriteWordsOptions): Promise<WriteWordsResult> {
  const parts: Json[] = [], written: string[] = [];
  let failed = 0;
  const retries = o.retries ?? 2;
  o.onProgress?.(0, o.prompts.length);
  for (let i = 0; i < o.prompts.length; i++) {
    if (o.signal?.aborted) return { data: parts.length ? mergeAnswers(parts) : null, failed, stopped: "cancelled" };
    const base = o.prompts[i](written);
    let prompt = base, ok = false;
    for (let attempt = 0; attempt <= retries && !ok; attempt++) {
      let text: string;
      try { text = await o.provider.complete(prompt, o.signal); } catch { return { data: parts.length ? mergeAnswers(parts) : null, failed, stopped: o.signal?.aborted ? "cancelled" : "unavailable" }; }
      const r = o.check(text);
      if (!r.errors.length && r.data) { ok = true; parts.push(r.data); for (const w of (r.data.words as { word?: unknown }[] | undefined) ?? []) written.push(String(w.word)); }
      else if (attempt < retries) { prompt = retryPrompt(base, r.errors); o.onRetry?.(attempt + 1); }
    }
    if (!ok) failed++;
    o.onProgress?.(i + 1, o.prompts.length);
  }
  return { data: parts.length ? mergeAnswers(parts) : null, failed, stopped: "done" };
}
