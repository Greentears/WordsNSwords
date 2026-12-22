// Loaders for verbs / nouns / adjectives / examples / sentences JSON: ports of the Python loaders.
export interface Verb { infinitive?: string; aspect?: string; forms: string[]; past?: string[]; past_all?: string[]; imperative?: string[] }

const splitHead = (f: string): [string, string] => { const i = f.indexOf(" "); return i < 0 ? [f, ""] : [f.slice(0, i), f.slice(i)]; };
const both = (a: string | null, b: string | null): string | null => [a, b].filter(Boolean).join(" / ") || null;

/** The Polish past tense for all six persons (ja, ty, on/ona/ono, my, wy, oni/one), gender variants joined with " / ".
 *  Uses the verb's own "past_all" (ja m, ja f, ty m, ty f, my men, my women, wy men, wy women) when it has one. Otherwise it
 *  derives them from the five stored forms: the feminine and the plurals add the endings to ona / oni / one; the masculine
 *  "-em / -eś" goes on "on" (szedłem, osiągnąłem) except where ó turns into o (mógł gives mogłem, przyniósł gives przyniosłem).
 *  Null when the verb has no past tense. */
export function plPastPersons(v: Verb): (string | null)[] | null {
  const p = v.past;
  if (!Array.isArray(p) || p.length !== 5 || p.some((f) => typeof f !== "string")) return null;
  const all = v.past_all;
  let a: (string | null)[];
  if (Array.isArray(all) && all.length === 8 && all.every((f) => typeof f === "string")) a = all;
  else {
    const [oh, ot] = splitHead(p[0]), [ah, at] = splitHead(p[1]), [ih, it] = splitHead(p[3]), [eh, et] = splitHead(p[4]);
    const base = ah.endsWith("a") && oh.replace("ó", "o") === ah.slice(0, -1) ? ah.slice(0, -1) : oh;   // ó -> o before -em / -eś
    a = [base + "em" + ot, ah + "m" + at, base + "eś" + ot, ah + "ś" + at, ih + "śmy" + it, eh + "śmy" + et, ih + "ście" + it, eh + "ście" + et];
  }
  return [both(a[0], a[1]), both(a[2], a[3]), p.slice(0, 3).join(" / "), both(a[4], a[5]), both(a[6], a[7]), p.slice(3).join(" / ")];
}
export interface Noun { lemma?: string; gender?: string; singular: (string | null)[]; plural: (string | null)[]; rare_plural?: boolean }
export interface Adjective { lemma?: string; forms: Record<"m" | "f" | "n" | "pl", (string | null)[]> }
export type Example = [string, string];
export interface SentenceItem { pl: string; en: string; words?: string[] }

const isObj = (v: unknown): v is Record<string, any> => v !== null && typeof v === "object" && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === "string";

function byCard<T>(data: unknown, key: string, ok: (v: any) => boolean): Record<string, T[]> {
  const result: Record<string, T[]> = {};
  for (const item of Array.isArray(data) ? data : []) {
    if (!isObj(item) || !isStr(item.card)) continue;
    const list = (Array.isArray(item[key]) ? item[key] : []).filter(ok);
    if (list.length) result[item.card] = list;
  }
  return result;
}

export const loadConjugations = (data: unknown) =>
  byCard<Verb>(data, "verbs", (v) => isObj(v) && Array.isArray(v.forms) && v.forms.length === 6);

export const loadDeclensions = (data: unknown) =>
  byCard<Noun>(data, "nouns", (n) => isObj(n) && Array.isArray(n.singular) && n.singular.length === 7 && Array.isArray(n.plural) && n.plural.length === 7);

export const loadAdjectives = (data: unknown) =>
  byCard<Adjective>(data, "adjectives", (a) =>
    isObj(a) && isObj(a.forms) && (["m", "f", "n", "pl"] as const).every((k) => Array.isArray(a.forms[k]) && a.forms[k].length === 7));

export function loadExamples(data: unknown, keys: [string, string] = ["pl", "en"]): Record<string, Example[]> {
  const result: Record<string, Example[]> = {};
  if (!isObj(data)) return result;
  for (const [word, items] of Object.entries(data)) {
    if (!Array.isArray(items)) continue;
    const pairs: Example[] = items
      .map((e) => (isObj(e) ? [e[keys[0]] ?? e.pl, e[keys[1]] ?? e.en ?? ""] : null))
      .filter((e): e is Example => !!e && isStr(e[0]) && e[0].trim() !== "")
      .map((e) => [e[0], isStr(e[1]) ? e[1] : ""] as Example);
    if (pairs.length) result[word] = pairs;
  }
  return result;
}

/** The result always uses pl (the learned language) and en (the translation) as keys, whatever the deck's own keys are. */
export function loadSentences(data: unknown, keys: [string, string] = ["pl", "en"]): SentenceItem[] {
  if (!Array.isArray(data)) throw new Error("sentences.json must be a list.");
  return data.filter(isObj).map((s) => ({ ...s, pl: s[keys[0]] || s.pl, en: s[keys[1]] || s.en })).filter((s) => s.pl && s.en) as SentenceItem[];
}

/** Every inflected form per card word (port of ui._known_forms). */
export function knownForms(
  conj: Record<string, Verb[]>, decl: Record<string, Noun[]>, adj: Record<string, Adjective[]>,
): Record<string, string[]> {
  const forms: Record<string, string[]> = {};
  const add = (w: string, fs: (string | null | undefined)[]) => {
    (forms[w] ??= []).push(...(fs.filter(Boolean) as string[]));
  };
  for (const [w, verbs] of Object.entries(conj)) for (const v of verbs) add(w, [...v.forms, ...(v.past ?? []), ...(v.imperative ?? [])]);
  for (const [w, nouns] of Object.entries(decl)) for (const n of nouns) add(w, [...n.singular, ...n.plural]);
  for (const [w, adjs] of Object.entries(adj)) for (const a of adjs) for (const col of Object.values(a.forms)) add(w, col);
  return forms;
}

// ------------------------------------------------------------------ Latvian (ports of desktop/latvian.py)
export const LV_PERSONS = ["es", "tu", "viņš / viņa / viņi / viņas", "mēs", "jūs"];
export const LV_TENSES = ["present", "past", "future"] as const;
export const LV_TENSE_LABELS: Record<string, string> = { present: "Present", past: "Past", future: "Future" };
export const LV_IMPERATIVE = ["tu", "mēs", "jūs"];
export const LV_GROUPS: Record<string, string> = { "1": "1st conjugation", "2": "2nd conjugation", "3": "3rd conjugation", irregular: "irregular" };
export const LV_CASES: [string, string][] = [["Nominatīvs", "kas?"], ["Ģenitīvs", "kā?"], ["Datīvs", "kam?"], ["Akuzatīvs", "ko?"],
  ["Instrumentālis", "ar ko?"], ["Lokatīvs", "kur? kā?"], ["Vokatīvs", "!"]];
export const LV_CASE_NAMES = ["nominative", "genitive", "dative", "accusative", "instrumental", "locative", "vocative"];
export const LV_GENDERS: Record<string, string> = { m: "masculine", f: "feminine", pron: "pronoun" };
export type LvAdjKey = "m" | "f" | "mp" | "fp";
export const LV_ADJ_KEYS: [LvAdjKey, string][] = [["m", "masculine"], ["f", "feminine"], ["mp", "masc. plural"], ["fp", "fem. plural"]];
export type LvColumns = Record<LvAdjKey, (string | null)[]>;
export interface LvVerb { infinitive?: string; group?: string | number; tenses: Record<string, string[]>; imperative?: string[] }
export interface LvNoun { lemma?: string; gender?: string; declension?: number; singular: (string | null)[]; plural: (string | null)[] }
export interface LvAdjective { lemma?: string; forms: LvColumns; definite?: LvColumns }

const n5 = (v: unknown): v is string[] => Array.isArray(v) && v.length === 5;
const n7 = (v: unknown): boolean => Array.isArray(v) && v.length === 7;
const lvColumns = (f: unknown): f is LvColumns => isObj(f) && LV_ADJ_KEYS.every(([k]) => n7(f[k]));
export const loadLvVerbs = (data: unknown) => byCard<LvVerb>(data, "verbs", (v) => isObj(v) && isObj(v.tenses) && LV_TENSES.some((t) => n5(v.tenses[t])));
export const loadLvNouns = (data: unknown) => byCard<LvNoun>(data, "nouns", (n) => isObj(n) && n7(n.singular) && n7(n.plural));
export const loadLvAdjectives = (data: unknown) => byCard<LvAdjective>(data, "adjectives", (a) => isObj(a) && lvColumns(a.forms));

export function lvKnownForms(conj: Record<string, LvVerb[]>, decl: Record<string, LvNoun[]>, adj: Record<string, LvAdjective[]>): Record<string, string[]> {
  const forms: Record<string, string[]> = {};
  const add = (w: string, fs: (string | null | undefined)[]) => {
    for (const f of fs) for (const part of f ? f.split(" / ").map((p) => p.trim()) : []) {
      const list = (forms[w] ??= []);
      if (part && !list.includes(part)) list.push(part);
    }
  };
  for (const [w, verbs] of Object.entries(conj)) for (const v of verbs) {
    add(w, LV_TENSES.flatMap((t) => v.tenses[t] ?? []));
    add(w, v.imperative ?? []);
  }
  for (const [w, nouns] of Object.entries(decl)) for (const n of nouns) add(w, [...n.singular, ...n.plural]);
  for (const [w, adjs] of Object.entries(adj)) for (const a of adjs) for (const block of [a.forms, a.definite]) for (const [k] of LV_ADJ_KEYS) add(w, block?.[k] ?? []);
  return forms;
}

// ------------------------------------------------------------------ French (ports of desktop/french.py)
export const FR_TENSES = ["present", "passe_compose", "imparfait", "futur", "conditionnel"] as const;
export const FR_TENSE_LABELS: Record<string, string> = { present: "Présent", passe_compose: "Passé composé", imparfait: "Imparfait", futur: "Futur simple", conditionnel: "Conditionnel" };
export const FR_ADJ_LABELS: [FrAdjKey, string][] = [["ms", "masculine singular"], ["fs", "feminine singular"], ["mp", "masculine plural"], ["fp", "feminine plural"]];
export type FrAdjKey = string;
export interface FrVerb { infinitive?: string; tenses: Record<string, string[]> }
export interface FrNoun { lemma?: string; gender?: string; singular: string; plural?: string | null; diminutive?: string | null }
export interface FrAdjective { lemma?: string; forms: Record<FrAdjKey, string> }


/**
 * What differs between the languages whose tables are written as plain strings (French, Dutch): the tenses and their names,
 * the adjective forms, the genders and how to take a subject pronoun or an article off a form.
 */
export interface GrammarSet {
  tenses: readonly string[]; tenseLabels: Record<string, string>; adj: [string, string][]; genders: Record<string, string>;
  subject: RegExp; reflexive: RegExp; article: RegExp;
  /** Forms per tense: six persons (je, tu, il...) in French and Dutch, one in Japanese (no persons). */
  persons: number; japanese?: boolean; korean?: boolean;
}
const SUBJECT = /^(?:j'|je |tu |il\/elle |ils\/elles |nous |vous )/i;
const REFLEXIVE = /^(?:me |m'|te |t'|se |s'|nous |vous )/i;
const ARTICLE = /^(?:l'|la |le |les |un |une |des )/i;
export const FR_SET: GrammarSet = { tenses: FR_TENSES, tenseLabels: FR_TENSE_LABELS, adj: FR_ADJ_LABELS, genders: { m: "masculine", f: "feminine" }, subject: SUBJECT, reflexive: REFLEXIVE, article: ARTICLE, persons: 6 };

// ------------------------------------------------------------------ Dutch (same layout as French: a string per person)
export const NL_TENSES = ["present", "past", "perfect"] as const;
export const NL_TENSE_LABELS: Record<string, string> = { present: "Present", past: "Past (verleden tijd)", perfect: "Perfect (voltooid)" };
export const NL_ADJ_LABELS: [string, string][] = [["base", "basic form"], ["inflected", "before a noun (+e)"], ["comparative", "comparative"], ["superlative", "superlative"]];
const NL_SUBJECT = /^(?:ik |jij |je |hij\/zij\/het |hij |zij |ze |het |wij |we |jullie |u )/i;
const NL_REFLEXIVE = /^(?:me |je |zich |ons )/i;
const NL_ARTICLE = /^(?:de |het |een )/i;
export const NL_SET: GrammarSet = { tenses: NL_TENSES, tenseLabels: NL_TENSE_LABELS, adj: NL_ADJ_LABELS, genders: { de: "de-word", het: "het-word" }, subject: NL_SUBJECT, reflexive: NL_REFLEXIVE, article: NL_ARTICLE, persons: 6 };

// ------------------------------------------------------------------ Japanese (one form per tense: the verb does not change with the person)
export const JA_TENSES = ["polite", "negative", "polite_negative", "past", "polite_past", "te"] as const;
export const JA_TENSE_LABELS: Record<string, string> = {
  polite: "Polite present (-masu)", negative: "Plain negative (-nai)", polite_negative: "Polite negative (-masen)",
  past: "Plain past (-ta)", polite_past: "Polite past (-mashita)", te: "Te-form (-te)",
};
export const JA_ADJ_LABELS: [string, string][] = [["present", "present"], ["negative", "negative"], ["past", "past"], ["past_negative", "past negative"], ["te", "te-form"], ["adverb", "as an adverb"]];
const NEVER = /^(?!)/;
export const JA_SET: GrammarSet = { tenses: JA_TENSES, tenseLabels: JA_TENSE_LABELS, adj: JA_ADJ_LABELS, genders: {}, subject: NEVER, reflexive: NEVER, article: NEVER, persons: 1, japanese: true };
// ------------------------------------------------------------------ Korean (one form per tense, spoken style 해요 / 합니다)
export const KO_TENSES = ["present", "formal", "past", "future", "negative", "request"] as const;
export const KO_TENSE_LABELS: Record<string, string> = {
  present: "Polite present (-아/어요)", formal: "Formal present (-ㅂ니다)", past: "Polite past (-았/었어요)",
  future: "Future (-ㄹ 거예요)", negative: "Negative (안 ...)", request: "Polite request (-(으)세요)",
};
export const KO_ADJ_LABELS: [string, string][] = [["present", "polite present"], ["formal", "formal present"], ["past", "polite past"], ["negative", "negative"], ["modifier", "before a noun"], ["adverb", "as an adverb"]];
export const KO_SET: GrammarSet = { tenses: KO_TENSES, tenseLabels: KO_TENSE_LABELS, adj: KO_ADJ_LABELS, genders: {}, subject: NEVER, reflexive: NEVER, article: NEVER, persons: 1, korean: true };
/** Languages whose tables are written as plain strings (French, Dutch, Japanese, Korean). */
export const hasStringTables = (language: string): boolean => language === "fr" || language === "nl" || language === "ja" || language === "ko";
/** The set of a language with string tables ("nl", "ja"), French for everything else. */
export const grammarSet = (language: string): GrammarSet => (language === "nl" ? NL_SET : language === "ja" ? JA_SET : language === "ko" ? KO_SET : FR_SET);

export const loadFrVerbs = (data: unknown, set: GrammarSet = FR_SET) =>
  byCard<FrVerb>(data, "verbs", (v) => isObj(v) && isObj(v.tenses) && set.tenses.some((t) => Array.isArray(v.tenses[t]) && v.tenses[t].length === set.persons));
export const loadFrNouns = (data: unknown) => byCard<FrNoun>(data, "nouns", (n) => isObj(n) && isStr(n.singular));
export const loadFrAdjectives = (data: unknown, set: GrammarSet = FR_SET) =>
  byCard<FrAdjective>(data, "adjectives", (a) => isObj(a) && isObj(a.forms) && set.adj.every(([k]) => isStr(a.forms[k])));

/** 'aperçu(e)(s)' -> every combination of the bracketed letters, in the same order as the Python code. */
export function expandOptional(form: string): string[] {
  const parts = form.split(/\(([^()]*)\)/);
  if (parts.length === 1) return [form];
  let combos: string[] = [""];
  parts.forEach((part, i) => {
    const options = i % 2 === 0 ? [part] : ["", part];
    combos = combos.flatMap((c) => options.map((o) => c + o));
  });
  return [...new Set(combos)];
}

/** Forms as they appear in a sentence: no leading subject / reflexive pronoun, bracketed letters expanded. */
export function clozeForms(forms: (string | null | undefined)[], set: GrammarSet = FR_SET): string[] {
  const out: string[] = [];
  for (const form of forms) {
    if (!form) continue;
    const text = form.trim().replace(set.subject, "").replace(set.reflexive, "");
    for (const v of expandOptional(text)) if (v && !out.includes(v)) out.push(v);
  }
  return out;
}

export function frKnownForms(conj: Record<string, FrVerb[]>, decl: Record<string, FrNoun[]>, adj: Record<string, FrAdjective[]>, set: GrammarSet = FR_SET): Record<string, string[]> {
  const forms: Record<string, string[]> = {};
  const add = (w: string, fs: string[]) => { (forms[w] ??= []).push(...fs); };
  if (set.japanese) {   // "たべます (食べます)": the kana and the kanji are both ways to write it
    const pieces = (f: string | null | undefined): string[] => (f ? [f.replace(/\s*[(（][^)）]*[)）]/g, ""), ...[...f.matchAll(/[(（]([^)）]*)[)）]/g)].map((m) => m[1])].map((x) => x.trim()).filter(Boolean) : []);
    for (const [w, verbs] of Object.entries(conj)) add(w, [...new Set(verbs.flatMap((v) => set.tenses.flatMap((t) => v.tenses[t] ?? [])).flatMap(pieces))]);
    for (const [w, adjs] of Object.entries(adj)) add(w, [...new Set(adjs.flatMap((a) => set.adj.map(([k]) => a.forms[k])).flatMap(pieces))]);
    return forms;
  }
  for (const [w, verbs] of Object.entries(conj)) add(w, clozeForms(verbs.flatMap((v) => set.tenses.flatMap((t) => v.tenses[t] ?? [])), set));
  for (const [w, nouns] of Object.entries(decl)) add(w, clozeForms(nouns.flatMap((n) => [n.singular, n.plural, n.diminutive]).filter(Boolean).map((f) => (f as string).replace(set.article, "")), set));
  for (const [w, adjs] of Object.entries(adj)) add(w, clozeForms(adjs.flatMap((a) => set.adj.map(([k]) => a.forms[k])), set));
  return forms;
}
