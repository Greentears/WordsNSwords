// Grammar quiz: fill in the blank with the right ending, case or tense (Polish and French). Port of desktop/grammar.py.
import { japaneseMatches } from "./japanese";
import { koreanMatches } from "./korean";
import { plPastPersons, FR_SET, grammarSet, hasStringTables, LV_ADJ_KEYS, LV_CASES, LV_CASE_NAMES, LV_IMPERATIVE, LV_PERSONS, LV_TENSES, LV_TENSE_LABELS, expandOptional } from "./tables";
import type { GrammarSet, Adjective, FrAdjective, FrNoun, FrVerb, LvAdjective, LvNoun, LvVerb, Noun, Verb } from "./tables";

export const CATEGORIES = ["verbs", "nouns", "adjectives"] as const;
export type Category = (typeof CATEGORIES)[number];
export const CATEGORY_NAMES: Record<Category, string> = { verbs: "Verbs", nouns: "Nouns", adjectives: "Adjectives" };

const PL_PRONOUNS = ["ja", "ty", "on / ona / ono", "my", "wy", "oni / one"];
const PL_PAST = ["on", "ona", "ono", "oni", "one"];
const PL_IMPERATIVE = ["ty", "my", "wy"];
const PL_CASES: [string, string][] = [["nominative", "kto? co?"], ["genitive", "kogo? czego?"], ["dative", "komu? czemu?"],
  ["accusative", "kogo? co?"], ["instrumental", "z kim? z czym?"], ["locative", "o kim? o czym?"], ["vocative", "o!"]];
const PL_ADJ: ["m" | "f" | "n" | "pl", string][] = [["m", "masculine"], ["f", "feminine"], ["n", "neuter"], ["pl", "plural"]];

export interface Question {
  category: Category;
  card: string;
  stem: string;      // what is shown, with the blank: "ja ___"
  label: string;     // what is asked: "denerwować się · present"
  hint: string;
  answers: string[]; // every accepted answer (the first one is shown when you are wrong)
}
export type Pool = Record<Category, Question[]>;

export const norm = (text: string): string =>
  text.normalize("NFC").toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, " ").trim();

/** norm() without accents (ł counts as l). */
export const fold = (text: string): string => norm(text).replace(/ł/g, "l").normalize("NFKD").replace(/[̀-ͯ]/g, "");

function variants(answer: string): string[] {
  const out = [answer];
  if (/(?:^|\s)się(?:\s|$)/.test(answer)) {       // the reflexive "się" may be left out
    const short = answer.replace(/(?:^|\s)się(?=\s|$)/g, " ").replace(/\s+/g, " ").trim();
    if (short) out.push(short);
  }
  return out;
}
const slashes = (form: string | null | undefined): string[] => (form ? form.split(" / ").map((p) => p.trim()) : []);
function answersOf(forms: string[]): string[] {
  const seen: string[] = [];
  for (const f of forms) for (const v of variants(f)) if (v && !seen.includes(v)) seen.push(v);
  return seen;
}
const q = (category: Category, card: string, stem: string, label: string, hint: string, answers: string[]): Question =>
  ({ category, card, stem, label, hint, answers });

function plVerbs(verbs: Record<string, Verb[]>): Question[] {
  const out: Question[] = [];
  for (const [card, entries] of Object.entries(verbs)) for (const v of entries) {
    const inf = v.infinitive ?? card;
    const tense = v.aspect === "perfective" ? "future" : "present";
    const add = (pronouns: string[], forms: (string | null)[] | undefined, what: string) =>
      pronouns.forEach((p, i) => { const f = forms?.[i]; if (f) out.push(q("verbs", card, `${p} ___`, `${inf} · ${what}`, "", answersOf([f]))); });
    add(PL_PRONOUNS, v.forms, tense);
    add(PL_PAST, v.past, "past tense");
    const persons = plPastPersons(v);
    if (persons) [0, 1, 3, 4].forEach((i) => { const f = persons[i]; if (f) out.push(q("verbs", card, `${PL_PRONOUNS[i]} ___`, `${inf} · past tense`, "", answersOf(slashes(f)))); });
    add(PL_IMPERATIVE, v.imperative, "imperative");
  }
  return out;
}

function plNouns(nouns: Record<string, Noun[]>): Question[] {
  const out: Question[] = [];
  for (const [card, entries] of Object.entries(nouns)) for (const n of entries) {
    const lemma = n.lemma ?? card;
    for (const number of ["singular", "plural"] as const) (n[number] ?? []).forEach((form, i) => {
      if (!form || (number === "singular" && i === 0)) return;
      const [name, ask] = PL_CASES[i];
      out.push(q("nouns", card, `${lemma} → ___`, `${name} ${number}`, ask, answersOf(slashes(form))));
    });
  }
  return out;
}

function plAdjectives(adjs: Record<string, Adjective[]>): Question[] {
  const out: Question[] = [];
  for (const [card, entries] of Object.entries(adjs)) for (const a of entries) {
    const lemma = a.lemma ?? card;
    for (const [key, name] of PL_ADJ) (a.forms[key] ?? []).forEach((form, i) => {
      if (!form || i === 6 || (key === "m" && i === 0)) return;
      const [cname, ask] = PL_CASES[i];
      out.push(q("adjectives", card, `${lemma} → ___`, `${name} ${cname}`, ask, answersOf(slashes(form))));
    });
  }
  return out;
}

function frVerbs(verbs: Record<string, FrVerb[]>, set: GrammarSet = FR_SET): Question[] {
  const out: Question[] = [];
  for (const [card, entries] of Object.entries(verbs)) for (const v of entries) {
    const inf = v.infinitive ?? card;
    for (const tense of set.tenses) {
      const forms = v.tenses[tense];
      if (!(Array.isArray(forms) && forms.length === set.persons)) continue;
      for (const form of forms) {
        const m = set.subject.exec(form);
        const subject = m ? m[0] : "";
        const answers = set.japanese ? [form] : expandOptional(form.slice(subject.length)).filter(Boolean);   // Japanese: "たべます (食べます)" is one answer with two spellings
        if (answers.length) out.push(q("verbs", card, `${subject}___`, `${inf} · ${set.tenseLabels[tense]}`, "", answers));
      }
    }
  }
  return out;
}

function frNouns(nouns: Record<string, FrNoun[]>, set: GrammarSet = FR_SET): Question[] {
  const out: Question[] = [];
  for (const [card, entries] of Object.entries(nouns)) for (const n of entries) {
    const { singular: sing, plural: plur } = n;
    if (sing && plur && sing !== plur) {
      const prefix = set.article.exec(plur)?.[0] ?? "";
      out.push(q("nouns", card, `${sing} → ${prefix}___`, "plural", "", [...new Set([plur.slice(prefix.length), plur].filter(Boolean))]));
    }
    if (n.diminutive) {
      const prefix = set.article.exec(n.diminutive)?.[0] ?? "";
      out.push(q("nouns", card, `${sing} → ${prefix}___`, "diminutive", "", [...new Set([n.diminutive.slice(prefix.length), n.diminutive])]));
    }
  }
  return out;
}

function frAdjectives(adjs: Record<string, FrAdjective[]>, set: GrammarSet = FR_SET): Question[] {
  const out: Question[] = [];
  for (const [card, entries] of Object.entries(adjs)) for (const a of entries) {
    const first = set.adj[0][0];
    for (const [key, name] of set.adj) if (key !== first && a.forms[key]) out.push(q("adjectives", card, `${a.forms[first]} → ___`, name, "", [a.forms[key]]));
  }
  return out;
}

function lvVerbs(verbs: Record<string, LvVerb[]>): Question[] {
  const out: Question[] = [];
  for (const [card, entries] of Object.entries(verbs)) for (const v of entries) {
    const inf = v.infinitive ?? card;
    for (const tense of LV_TENSES) {
      const forms = v.tenses[tense];
      if (!(Array.isArray(forms) && forms.length === 5)) continue;
      forms.forEach((form, i) => {
        if (!form) return;
        const shown = LV_PERSONS[i].startsWith("viņš") ? "viņš / viņa" : LV_PERSONS[i];
        out.push(q("verbs", card, `${shown} ___`, `${inf} · ${LV_TENSE_LABELS[tense].toLowerCase()}`, "", answersOf(slashes(form))));
      });
    }
    if (Array.isArray(v.imperative) && v.imperative.length === 3) v.imperative.forEach((form, i) => {
      if (form) out.push(q("verbs", card, `${LV_IMPERATIVE[i]} ___`, `${inf} · imperative`, "", answersOf(slashes(form))));
    });
  }
  return out;
}

function lvNouns(nouns: Record<string, LvNoun[]>): Question[] {
  const out: Question[] = [];
  for (const [card, entries] of Object.entries(nouns)) for (const n of entries) {
    const lemma = n.lemma ?? card;
    for (const number of ["singular", "plural"] as const) (n[number] ?? []).forEach((form, i) => {
      if (!form || (number === "singular" && i === 0) || i === 6) return;
      if (i === 0 && number === "plural" && form === n.singular[0]) return;
      out.push(q("nouns", card, `${lemma} → ___`, `${LV_CASE_NAMES[i]} ${number}`, LV_CASES[i][1], answersOf(slashes(form))));
    });
  }
  return out;
}

function lvAdjectives(adjs: Record<string, LvAdjective[]>): Question[] {
  const out: Question[] = [];
  for (const [card, entries] of Object.entries(adjs)) for (const a of entries) {
    const lemma = a.lemma ?? card;
    for (const [kind, block] of [["", a.forms], ["definite ", a.definite]] as const) {
      if (!block) continue;
      for (const [key, name] of LV_ADJ_KEYS) (block[key] ?? []).forEach((form, i) => {
        if (!form || i === 6 || (key === "m" && i === 0 && !kind)) return;
        out.push(q("adjectives", card, `${lemma} → ___`, `${kind}${name} ${LV_CASE_NAMES[i]}`, LV_CASES[i][1], answersOf(slashes(form))));
      });
    }
  }
  return out;
}

export interface Tables {
  conj: Record<string, Verb[]>; decl: Record<string, Noun[]>; adj: Record<string, Adjective[]>;
  frConj: Record<string, FrVerb[]>; frDecl: Record<string, FrNoun[]>; frAdj: Record<string, FrAdjective[]>;
  lvConj: Record<string, LvVerb[]>; lvDecl: Record<string, LvNoun[]>; lvAdj: Record<string, LvAdjective[]>;
}

/** Every question the tables can make, by category. `language` is "pl", "fr" or "lv". */
export function buildPool(language: string, t: Tables): Pool {
  if (language === "lv") return { verbs: lvVerbs(t.lvConj), nouns: lvNouns(t.lvDecl), adjectives: lvAdjectives(t.lvAdj) };
  const set = grammarSet(language);
  return hasStringTables(language)
    ? { verbs: frVerbs(t.frConj, set), nouns: frNouns(t.frDecl, set), adjectives: frAdjectives(t.frAdj, set) }
    : { verbs: plVerbs(t.conj), nouns: plNouns(t.decl), adjectives: plAdjectives(t.adj) };
}

/** `count` different questions: a category is drawn first, so a big table can't drown the others. */
export function pick(pool: Pool, categories: readonly Category[], count: number, random: () => number = Math.random): Question[] {
  const left = new Map<Category, Question[]>();
  for (const c of categories) if (pool[c]?.length) left.set(c, [...pool[c]]);
  const out: Question[] = [];
  while (left.size && out.length < count) {
    const cats = [...left.keys()].sort();
    const cat = cats[Math.floor(random() * cats.length)];
    const list = left.get(cat)!;
    out.push(list.splice(Math.floor(random() * list.length), 1)[0]);
    if (!list.length) left.delete(cat);
  }
  return out;
}

export type Verdict = "correct" | "accents" | "wrong";
export function check(question: Question, text: string, language = "pl"): Verdict {
  if (language === "ja") return question.answers.some((a) => japaneseMatches(text, a)) ? "correct" : "wrong";   // kana, kanji, katakana or romaji
  if (language === "ko") return question.answers.some((a) => koreanMatches(text, a)) ? "correct" : "wrong";   // Hangul or romanization
  const given = [norm(text)];
  if (language === "fr" || language === "nl") given.push(norm(given[0].replace(grammarSet(language).subject, "")));
  const g = given.filter(Boolean);
  if (g.some((x) => question.answers.some((a) => x === norm(a)))) return "correct";
  if (g.some((x) => question.answers.some((a) => fold(x) === fold(a)))) return "accents";
  return "wrong";
}
