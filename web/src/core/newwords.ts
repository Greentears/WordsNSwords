/**
 * Check and merge new words made by an AI. Same rules as desktop/newwords.py (verified by tests/newwords.test.ts
 * against cases made with the Python code). Works on plain data, so it can run on a phone or in a test.
 */
export type Json = Record<string, unknown>;
export interface DeckData {
  words: Json[];
  verbs: Json[];
  nouns: Json[];
  adjectives: Json[];
  examples: Record<string, Json[]>;
  sentences: Json[];
}
export interface Counts { words: number; skipped: number; verbs: number; nouns: number; adjectives: number; examples: number; sentences: number }

const ASPECTS = ["imperfective", "perfective"];
const GENDERS = ["m", "f", "n", "pl", "num"];
// French (language "fr"): tenses are tables of 6 persons, nouns and adjectives are plain strings.
const FR_TENSES = ["present", "passe_compose", "imparfait", "futur", "conditionnel"];
const FR_GENDERS = ["m", "f"];
const FR_ADJ_FORMS = ["ms", "fs", "mp", "fp"];
// Dutch (language "nl"): the French layout with tenses present / past / perfect, "de" / "het" and four adjective forms (+ an optional diminutive).
const NL_TENSES = ["present", "past", "perfect"];
const NL_GENDERS = ["de", "het"];
const NL_ADJ_FORMS = ["base", "inflected", "comparative", "superlative"];
// Japanese (language "ja"): one form per tense (no persons), written "かな (漢字)"; adjectives have six forms.
const JA_TENSES = ["polite", "negative", "polite_negative", "past", "polite_past", "te"];
const JA_ADJ_FORMS = ["present", "negative", "past", "past_negative", "te", "adverb"];
// Korean (language "ko"): one form per tense (no persons), meanings in English; adjectives have six forms.
const KO_TENSES = ["present", "formal", "past", "future", "negative", "request"];
const KO_ADJ_FORMS = ["present", "formal", "past", "negative", "modifier", "adverb"];
// Latvian (language "lv"): tenses of 5 persons, nouns with 7 cases (+ declension number), adjectives with a definite set.
const LV_TENSES = ["present", "past", "future"];
const LV_GROUPS = ["1", "2", "3", "irregular"];
const LV_GENDERS = ["m", "f", "pron"];
const LV_ADJ = ["m", "f", "mp", "fp"];
/** "fr" for French decks, "lv" for Latvian decks, "en" and "nl" (cards only, no tables), "pl" (the original table format) for everything else. */
export const languageOf = (deck: string): string => { const c = deck.split("-")[0]; return c === "fr" || c === "lv" || c === "en" || c === "nl" || c === "ja" || c === "ko" ? c : c === "pl" || !/^[a-z]{2,3}$/.test(c) ? "pl" : "en"; };   // any other language (made by the AI): cards only, like English

/** ["lv", "lt"] for "lv-lt": the keys of the sentences in examples.json and sentences.json. */
export const textKeys = (deck: string): [string, string] => { const p = deck.split("-"); return p.length === 2 && p.every((x) => /^[a-z]{2,3}$/.test(x)) ? [p[0], p[1]] : ["pl", "en"]; };
/** The keys when only the language code is known (every deck so far: Latvian is explained in Lithuanian, the rest in English). */
const keysOfLanguage = (language: string): [string, string] => [language, language === "lv" ? "lt" : language === "en" ? "pl" : language === "nl" || language === "ja" ? "fr" : "en"];

/** Rename the old sentence keys "pl" / "en" to the deck's own (an answer made with an older prompt). */
export function normaliseKeys(data: Json, keys: [string, string]): Json {
  if (keys[0] === "pl" && keys[1] === "en") return data;
  const fix = (item: unknown): unknown => {
    if (!isObj(item)) return item;
    const out: Json = { ...item };
    for (const [old, nu] of [["pl", keys[0]], ["en", keys[1]]] as const) if (old in out && !(nu in out)) { out[nu] = out[old]; delete out[old]; }
    return out;
  };
  const out: Json = { ...data };
  if (isObj(data.examples)) out.examples = Object.fromEntries(Object.entries(data.examples).map(([c, v]) => [c, Array.isArray(v) ? v.map(fix) : v]));
  if (Array.isArray(data.sentences)) out.sentences = data.sentences.map(fix);
  return out;
}

/** Limits for ONE pasted answer (also an answer from the built-in AI and a word challenge from a friend). */
export const MAX_ANSWER_WORDS = 300;
export const MAX_TEXT = 400;
const MAX_NODES = 40000;

/** Plain text only: control characters and anything that looks like an HTML tag are removed from every text of an answer (the app never builds
 *  the screen from HTML, so this is a second line of defence). Returns the same object. */
export function sanitize<T>(data: T): T {
  const clean = (x: string) => x.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "").replace(/<\/?[a-zA-Z!][^>]*>/g, "");
  const walk = (v: unknown, depth: number): unknown => {
    if (typeof v === "string") return clean(v);
    if (depth > 8) return v;
    if (Array.isArray(v)) return v.map((x) => walk(x, depth + 1));
    if (v && typeof v === "object") { const o = v as Record<string, unknown>; for (const k of Object.keys(o)) o[k] = walk(o[k], depth + 1); return o; }
    return v;
  };
  return walk(data, 0) as T;
}

/** Too many cards, a text that is far too long, or a huge answer. */
export function sizeProblems(data: unknown): string[] {
  const errors: string[] = [];
  let nodes = 0, longest = 0;
  const walk = (v: unknown, depth: number): void => {
    if (++nodes > MAX_NODES || depth > 8) return;
    if (typeof v === "string") { longest = Math.max(longest, v.length); return; }
    if (Array.isArray(v)) v.forEach((x) => walk(x, depth + 1));
    else if (v && typeof v === "object") for (const x of Object.values(v as Record<string, unknown>)) walk(x, depth + 1);
  };
  walk(data, 0);
  if (nodes > MAX_NODES) errors.push("The answer is far too big. Ask the AI for fewer words at a time.");
  if (longest > MAX_TEXT) errors.push(`A text in the answer is longer than ${MAX_TEXT} characters: a word, a sentence or a form should be short.`);
  const words = (data as Json | null)?.words;
  if (Array.isArray(words) && words.length > MAX_ANSWER_WORDS) errors.push(`The answer has ${words.length} words: at most ${MAX_ANSWER_WORDS} at a time.`);
  return errors;
}

const PARTS = ["words", "verbs", "nouns", "adjectives", "examples", "sentences"];

const isObj = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);
const isText = (v: unknown): v is string => typeof v === "string" && v.trim() !== "";
const forms = (v: unknown, count: number, allowNull = false) =>
  Array.isArray(v) && v.length === count && v.every((x) => isText(x) || (allowNull && x === null));

const PRONOUN_FIRST = /^(i|you|he|she|it|we|they)\s+[a-z]/;
/** A single word, not counting a reflexive marker (se / s' / się): "arpenter", "se méfier", "bać się". */
const oneWord = (card: string): boolean => card.trim().replace(/^(se|s')\s*|\s+si[ęe]$/i, "").split(/\s+/).filter(Boolean).length === 1;

/** New single-word cards must be in the dictionary form: a card whose meaning reads like a conjugated verb
 *  ("they walk around") is not an infinitive, and a verb card ("to ...") needs its conjugation table. */
function dictionaryFormProblems(words: unknown[], verbs: unknown, existing: Set<string>): string[] {
  const have = new Set<string>(Array.isArray(verbs) ? verbs.filter((e) => isObj(e) && isText(e.card)).map((e) => ((e as Json).card as string).trim()) : []);
  const errors: string[] = [];
  for (const w of words) {
    if (!isObj(w) || !isText(w.word) || !isText(w.translation)) continue;
    const card = w.word.trim(), meaning = w.translation.trim();
    if (existing.has(card) || !oneWord(card)) continue;
    if (PRONOUN_FIRST.test(meaning.toLowerCase())) {
      errors.push(`words "${card}": this looks like a conjugated form (it means "${meaning}"). A card must be the dictionary form: the infinitive for a verb, the singular for a noun, the masculine singular for an adjective. Ask for the normal form.`);
    } else if (meaning.toLowerCase().startsWith("to ") && !have.has(card)) {
      errors.push(`words "${card}": it is a verb ("${meaning}") but has no entry in "verbs". Every verb needs its conjugation table.`);
    }
  }
  return errors;
}

export function validate(data: unknown, existingCards: Iterable<string> = [], language = "pl", keys: [string, string] = keysOfLanguage(language)): string[] {
  const [ka, kb] = keys;
  const japanese = language === "ja", korean = language === "ko";
  const french = language === "fr" || language === "nl" || japanese || korean;
  const dutch = language === "nl";
  const tenseKeys = korean ? KO_TENSES : japanese ? JA_TENSES : dutch ? NL_TENSES : FR_TENSES, genderKeys = dutch ? NL_GENDERS : FR_GENDERS, adjKeys = korean ? KO_ADJ_FORMS : japanese ? JA_ADJ_FORMS : dutch ? NL_ADJ_FORMS : FR_ADJ_FORMS;
  const personsText = japanese || korean ? "one form: the verb does not change with the person" : dutch ? "ik, jij, hij/zij/het, wij, jullie, zij" : "je, tu, il/elle, nous, vous, ils/elles";
  const perTense = japanese || korean ? 1 : 6;
  const latvian = language === "lv";
  if (!isObj(data)) return ["The answer must be one JSON object with the keys words, verbs, nouns, adjectives, examples, sentences."];
  const errors: string[] = sizeProblems(data);
  if (errors.length) return errors;
  const known = new Set(existingCards);
  const existing = new Set(known);
  let words = data.words ?? [];
  if (!Array.isArray(words)) { errors.push('"words" must be a list.'); words = []; }
  (words as unknown[]).forEach((w, idx) => {
    const i = idx + 1;
    if (!isObj(w) || !isText(w.word) || !isText(w.translation)) { errors.push(`words #${i}: needs a "word" and a "translation".`); return; }
    known.add(w.word.trim());
    for (const key of ["sentence", "sentence_translation"]) {
      if (key in w && typeof w[key] !== "string") errors.push(`words "${w.word}": "${key}" must be text.`);
    }
    if (Boolean(w.sentence) !== Boolean(w.sentence_translation)) errors.push(`words "${w.word}": give both "sentence" and "sentence_translation", or neither.`);
  });
  if (language === "fr" || language === "pl") errors.push(...dictionaryFormProblems(words as unknown[], data.verbs, existing));
  for (const part of ["verbs", "nouns", "adjectives"]) {
    const entries = data[part] ?? [];
    if (!Array.isArray(entries)) { errors.push(`"${part}" must be a list.`); continue; }
    entries.forEach((e, idx) => {
      const where = `${part} #${idx + 1}`;
      if (!isObj(e) || !isText(e.card) || !Array.isArray(e[part]) || (e[part] as unknown[]).length === 0) {
        errors.push(`${where}: needs a "card" and a non-empty "${part}" list.`);
        return;
      }
      if (!known.has(e.card.trim())) errors.push(`${where}: card "${e.card}" is not in words (spell it exactly like the card).`);
      for (const item of e[part] as unknown[]) {
        if (!isObj(item)) errors.push(`${where}: every item must be an object.`);
        else if (part === "verbs" && latvian) {
          if (!isText(item.infinitive)) errors.push(`${where}: needs an "infinitive".`);
          if (!LV_GROUPS.includes(String(item.group ?? ""))) errors.push(`${where}: "group" must be "1", "2", "3" or "irregular" (the conjugation).`);
          const tenses = item.tenses;
          if (!isObj(tenses)) errors.push(`${where}: needs "tenses" with present, past, future (5 forms each: es, tu, 3rd person, mēs, jūs).`);
          else for (const tense of LV_TENSES) if (!forms(tenses[tense], 5)) errors.push(`${where}: "tenses.${tense}" must be 5 forms (es, tu, 3rd person, mēs, jūs).`);
          if ("imperative" in item && !forms(item.imperative, 3)) errors.push(`${where}: "imperative" must be 3 forms (tu, mēs, jūs).`);
        } else if (part === "nouns" && latvian) {
          if (!isText(item.lemma) || !LV_GENDERS.includes(item.gender as string)) errors.push(`${where}: needs "lemma" and "gender" (m, f or pron).`);
          if (!forms(item.singular, 7, true) || !forms(item.plural, 7, true)) errors.push(`${where}: "singular" and "plural" must each have 7 cases (null where none).`);
          if ("declension" in item && ![1, 2, 3, 4, 5, 6].includes(item.declension as number)) errors.push(`${where}: "declension" must be a number from 1 to 6.`);
        } else if (part === "adjectives" && latvian) {
          const f = item.forms;
          if (!isText(item.lemma) || !isObj(f) || !LV_ADJ.every((k) => forms(f[k], 7))) errors.push(`${where}: needs "lemma" and "forms" with m, f, mp, fp of 7 cases each.`);
          const d = item.definite;
          if (d !== undefined && d !== null && (!isObj(d) || !LV_ADJ.every((k) => forms(d[k], 7)))) errors.push(`${where}: "definite" must have m, f, mp, fp of 7 cases each.`);
        } else if (part === "verbs" && french) {
          if (!isText(item.infinitive)) errors.push(`${where}: needs an "infinitive".`);
          const tenses = item.tenses;
          if (!isObj(tenses)) errors.push(`${where}: needs "tenses" with ${tenseKeys.join(", ")} (${perTense} form${perTense > 1 ? "s" : ""} each: ${personsText}).`);
          else for (const t of tenseKeys) if (!forms(tenses[t], perTense)) errors.push(`${where}: "tenses.${t}" must be ${perTense} form${perTense > 1 ? "s" : ""} (${personsText}).`);
        } else if (part === "nouns" && french) {
          if (!isText(item.lemma) || !genderKeys.includes(item.gender as string) || !isText(item.singular) || !(item.plural === null || isText(item.plural))) {
            errors.push(dutch ? `${where}: needs "lemma", "gender" (de or het), "singular" (with its article, e.g. "het huis") and "plural" (or null).`
              : `${where}: needs "lemma", "gender" (m or f), "singular" (with its article, e.g. "l'enjeu") and "plural" (or null).`);
          }
          if (dutch && item.diminutive !== undefined && item.diminutive !== null && !isText(item.diminutive)) errors.push(`${where}: "diminutive" must be text (or null).`);
        } else if (part === "adjectives" && french) {
          const f = item.forms;
          if (!isText(item.lemma) || !isObj(f) || !adjKeys.every((k) => isText(f[k]))) errors.push(`${where}: needs "lemma" and "forms" with ${adjKeys.join(", ")} (one text each).`);
        } else if (part === "verbs") {
          if (!isText(item.infinitive) || !ASPECTS.includes(item.aspect as string)) errors.push(`${where}: needs "infinitive" and "aspect" (${ASPECTS.join(" or ")}).`);
          if (!forms(item.forms, 6)) errors.push(`${where}: "forms" must be 6 forms (ja, ty, on/ona/ono, my, wy, oni/one).`);
          if ("past" in item && !forms(item.past, 5)) errors.push(`${where}: "past" must be 5 forms (m, f, n, men plural, other plural).`);
          if ("past_all" in item && !forms(item.past_all, 8)) errors.push(`${where}: "past_all" must be 8 forms (ja m, ja f, ty m, ty f, my men, my women, wy men, wy women).`);
          if ("imperative" in item && !forms(item.imperative, 3)) errors.push(`${where}: "imperative" must be 3 forms (ty, my, wy).`);
        } else if (part === "nouns") {
          if (!isText(item.lemma) || !GENDERS.includes(item.gender as string)) errors.push(`${where}: needs "lemma" and "gender" (${GENDERS.join(", ")}).`);
          if (!forms(item.singular, 7, true) || !forms(item.plural, 7, true)) errors.push(`${where}: "singular" and "plural" must each have 7 cases (null where none).`);
        } else {
          const f = item.forms;
          if (!isText(item.lemma) || !isObj(f) || !["m", "f", "n", "pl"].every((g) => forms(f[g], 7))) errors.push(`${where}: needs "lemma" and "forms" with m, f, n, pl of 7 cases each.`);
        }
      }
    });
  }
  const examples = data.examples ?? {};
  if (!isObj(examples)) errors.push(`"examples" must be an object {card: [{"${ka}", "${kb}"}]}.`);
  else {
    for (const [card, items] of Object.entries(examples)) {
      if (!known.has(card)) errors.push(`examples: card "${card}" is not in words.`);
      if (!Array.isArray(items) || !items.every((x) => isObj(x) && isText(x[ka]) && isText(x[kb]))) errors.push(`examples "${card}": must be a list of {"${ka}", "${kb}"}.`);
    }
  }
  const sentences = data.sentences ?? [];
  if (!Array.isArray(sentences)) errors.push('"sentences" must be a list.');
  else {
    sentences.forEach((s, idx) => {
      const i = idx + 1;
      if (!isObj(s) || !isText(s[ka]) || !isText(s[kb]) || !Array.isArray(s.words) || s.words.length === 0) errors.push(`sentences #${i}: needs "${ka}", "${kb}" and a non-empty "words" list.`);
      else if (!(s.words as string[]).every((w) => known.has(w))) {
        errors.push(`sentences #${i}: "words" must be cards of the deck (missing: ${(s.words as string[]).filter((w) => !known.has(w)).join(", ")}).`);
      }
    });
  }
  const unknown = Object.keys(data).filter((k) => !PARTS.includes(k));
  if (unknown.length) errors.push(`Unknown keys: ${unknown.join(", ")}.`);
  return errors;
}

/** Python-style deep equality of two JSON values (used to skip duplicate examples). */
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Add `data` to `deck` (a copy is returned). Existing cards, tables and sentences are never changed. */
export function merge(deck: DeckData, rawData: Json, keys: [string, string] = ["pl", "en"]): { deck: DeckData; counts: Counts } {
  const data = normaliseKeys(rawData, keys);
  const out: DeckData = JSON.parse(JSON.stringify(deck));
  const counts: Counts = { words: 0, skipped: 0, verbs: 0, nouns: 0, adjectives: 0, examples: 0, sentences: 0 };
  const have = new Set(out.words.map((w) => w.word as string));
  for (const w of (data.words as Json[] | undefined) ?? []) {
    const word = (w.word as string).trim();
    if (have.has(word)) { counts.skipped++; continue; }
    const card: Json = { word, translation: (w.translation as string).trim() };
    for (const key of ["sentence", "sentence_translation"]) if (w[key]) card[key] = (w[key] as string).trim();
    if (typeof w.from === "string" && w.from.trim()) card.from = w.from.trim().slice(0, 40);      // a word challenge from a friend: the card shows who sent it
    out.words.push(card);
    have.add(word);
    counts.words++;
  }
  for (const part of ["verbs", "nouns", "adjectives"] as const) {
    const done = new Set(out[part].map((e) => e.card as string));
    for (const entry of (data[part] as Json[] | undefined) ?? []) {
      if (!done.has(entry.card as string)) { out[part].push(entry); done.add(entry.card as string); counts[part]++; }
    }
  }
  const ex = (data.examples as Record<string, Json[]> | undefined) ?? {};
  for (const [card, items] of Object.entries(ex)) {
    const mine = (out.examples[card] ??= []);
    for (const item of items) if (!mine.some((m) => same(m, item))) { mine.push(item); counts.examples++; }
  }
  const seen = new Set(out.sentences.map((s) => (s[keys[0]] ?? s.pl) as string));
  for (const s of (data.sentences as Json[] | undefined) ?? []) {
    if (!seen.has(s[keys[0]] as string)) { out.sentences.push(s); seen.add(s[keys[0]] as string); counts.sentences++; }
  }
  return { deck: out, counts };
}

/** Parse the AI's answer (it may be wrapped in a ```json fence). */
/** True when brackets are opened but never closed: the answer was cut off. */
function unbalanced(text: string): boolean {
  let depth = 0, inStr = false, esc = false;
  for (const ch of text) {
    if (inStr) { if (esc) esc = false; else if (ch === "\\") esc = true; else if (ch === '"') inStr = false; }
    else if (ch === '"') inStr = true;
    else if (ch === "[" || ch === "{") depth++;
    else if (ch === "]" || ch === "}") depth--;
  }
  return inStr || depth > 0;
}

/** The JSON part of a chat answer: inside a code fence if there is one, else from the first { to the last }. */
export function extractJson(text: string): string {
  text = text.trim();
  if (text.includes("```")) {
    const fenced = /```[A-Za-z]*\s*([\s\S]*?)```/.exec(text);
    if (fenced) return fenced[1].trim();
    const rest = text.split("```")[1];
    const nl = rest.indexOf("\n");
    return (nl >= 0 ? rest.slice(nl + 1) : rest).trim();                  // a fence that was never closed
  }
  const start = text.indexOf("{"), end = text.lastIndexOf("}");
  return start >= 0 && start < end ? text.slice(start, end + 1) : text;
}

export function parseAnswer(text: string): { data?: Json; error?: string } {
  text = extractJson(text);
  let first = "";
  try {
    return { data: sanitize(repair(JSON.parse(text))) as Json };
  } catch (e) { first = (e as Error).message; }
  const cleaned = cleanText(text);        // chat apps often mangle the text: straighten and retry
  try {
    return { data: sanitize(repair(JSON.parse(cleaned))) as Json };
  } catch (e) {
    if (unbalanced(cleaned)) return { error: "The answer is cut off: it ends before the JSON is complete. Copy the whole answer again, or ask the AI for fewer words at a time." };
    return { error: `The answer is not valid JSON: ${cleaned !== text ? (e as Error).message : first}` };
  }
}

/** Undo what chat apps do to JSON: curly quotes, backslash-escaped brackets, keys left without a value. */
export function cleanText(text: string): string {
  return text
    .replace(/[\u201c\u201d\u201e]/g, '"').replace(/[\u2018\u2019]/g, "'")
    .replace(/\\([[\]_#*])/g, "$1")
    .replace(/("[A-Za-z_]+"\s*:)\s*(?=[,}])/g, "$1 []");            // "adjectives": ,  ->  "adjectives": [],
}

/** Fix the usual shape slips: a single object where a list is wanted. */
export function repair(data: unknown): unknown {
  if (!data || typeof data !== "object" || Array.isArray(data)) return data;
  const d = data as Json;
  const isObj = (x: unknown): boolean => !!x && typeof x === "object" && !Array.isArray(x);
  for (const key of ["words", "verbs", "nouns", "adjectives", "sentences"]) {
    if (isObj(d[key])) d[key] = [d[key]];
    else if (key in d && d[key] === null) d[key] = [];
  }
  for (const key of ["verbs", "nouns", "adjectives"]) {
    for (const entry of (d[key] as Json[] | undefined) ?? []) if (isObj(entry) && isObj(entry[key])) entry[key] = [entry[key]];
  }
  if (Array.isArray(d.examples) && !d.examples.length) d.examples = {};
  if (isObj(d.examples)) {
    const ex = d.examples as Json;
    for (const card of Object.keys(ex)) if (isObj(ex[card])) ex[card] = [ex[card]];
  }
  return data;
}

/** Parse, validate and merge in one go. */
export function checkAndMerge(deck: DeckData, text: string, language = "pl", keys: [string, string] = keysOfLanguage(language)): { errors: string[]; deck?: DeckData; counts?: Counts; data?: Json } {
  const parsed = parseAnswer(text);
  if (parsed.error || !parsed.data) return { errors: [parsed.error ?? "Empty answer."] };
  const data = normaliseKeys(parsed.data as Json, keys);
  const errors = validate(data, deck.words.map((w) => w.word as string), language, keys);
  if (errors.length) return { errors };
  const r = merge(deck, data, keys);
  return { errors: [], deck: r.deck, counts: r.counts, data };
}

/** A card of the answer, as the review list shows it. */
export interface ReviewWord { word: string; translation: string }

/** Check an answer WITHOUT adding it: the new cards (not in the deck yet) to show in a list, how many were there already, and the parsed answer. */
export function reviewAnswer(existingCards: string[], text: string, language = "pl", keys: [string, string] = keysOfLanguage(language)): { errors: string[] } | { errors: []; data: Json; fresh: ReviewWord[]; skipped: number } {
  const parsed = parseAnswer(text);
  if (parsed.error || !parsed.data) return { errors: [parsed.error ?? "Empty answer."] };
  const data = normaliseKeys(parsed.data as Json, keys);
  const errors = validate(data, existingCards, language, keys);
  if (errors.length) return { errors };
  const have = new Set(existingCards.map((w) => w.trim()));
  const fresh: ReviewWord[] = [];
  let skipped = 0;
  for (const w of (data.words ?? []) as Json[]) {
    const word = (w.word as string).trim();
    if (have.has(word) || fresh.some((f) => f.word === word)) { skipped++; continue; }
    fresh.push({ word, translation: (w.translation as string).trim() });
  }
  return { errors: [], data, fresh, skipped };
}

/** The answer without some cards: their entries, grammar tables, examples and the sentences that use them go too. */
export function dropWords(data: Json, remove: Iterable<string>): Json {
  const drop = new Set([...remove].map((w) => w.trim()));
  if (!drop.size) return data;
  const out: Json = { ...data };
  const keep = (list: unknown, key: string) => (Array.isArray(list) ? list.filter((e) => !(isObj(e) && typeof e[key] === "string" && drop.has((e[key] as string).trim()))) : list);
  if ("words" in out) out.words = keep(out.words, "word");
  for (const part of ["verbs", "nouns", "adjectives"]) if (part in out) out[part] = keep(out[part], "card");
  if (isObj(out.examples)) out.examples = Object.fromEntries(Object.entries(out.examples).filter(([card]) => !drop.has(card.trim())));
  // a sentence is built from cards: one that uses a removed card cannot stay
  if (Array.isArray(out.sentences)) out.sentences = out.sentences.filter((x) => !(isObj(x) && Array.isArray(x.words) && x.words.some((w) => typeof w === "string" && drop.has(w.trim()))));
  return out;
}

export function emptyDeck(): DeckData { return { words: [], verbs: [], nouns: [], adjectives: [], examples: {}, sentences: [] }; }

/** Several answers as ONE answer (for "Copy what I added"): the same shape the AI gives. */
export function combineAdditions(additions: Json[]): Json {
  let deck = emptyDeck();
  for (const a of additions) deck = merge(deck, a).deck;
  const out: Json = {};
  for (const [k, v] of Object.entries(deck)) if (Array.isArray(v) ? v.length : Object.keys(v).length) out[k] = v;
  return out;
}

/** Over this many words the AI is asked for a text file instead of a chat answer. */
export const FILE_WORD_LIMIT = 8;
const FILE_NOTE = "\n\nLONG LIST ({n} words): do not write the JSON in the chat. Create a plain-text file named new_words.txt (UTF-8) whose content is exactly the JSON described above, with no code fence and nothing else in it, and give me the download link. This replaces the code-block rule above. If you cannot create a file, answer in several messages of at most 8 words each instead, each one with its own complete JSON object in a code block.";
/** The extra paragraph for a long word list ("" for a short one). */
export function fileNote(count: number): string {
  return count > FILE_WORD_LIMIT ? FILE_NOTE.replace("{n}", String(count)) : "";
}
