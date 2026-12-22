// Grammar tables and extra examples shown under a revealed card (collapsible, scrollable).
import { romajiNote } from "./romaji";
import { h } from "./h";
import type { App } from "../state";
import { plPastPersons, grammarSet, type GrammarSet, LV_ADJ_KEYS, LV_CASES, LV_GENDERS, LV_GROUPS, LV_IMPERATIVE, LV_PERSONS, LV_TENSES, LV_TENSE_LABELS, type LvAdjective, type LvColumns, type LvNoun, type LvVerb, type Adjective, type FrAdjective, type FrNoun, type FrVerb, type Noun, type Verb } from "../core/tables";
import { languageOf } from "../core/newwords";

const CASES: [string, string][] = [
  ["Mianownik", "kto? co?"], ["Dopełniacz", "kogo? czego?"], ["Celownik", "komu? czemu?"], ["Biernik", "kogo? co?"],
  ["Narzędnik", "z kim? z czym?"], ["Miejscownik", "o kim? o czym?"], ["Wołacz", "o!"],
];
const GENDERS: Record<string, string> = { m: "masculine", f: "feminine", n: "neuter", pl: "plural only", num: "" };
const PRONOUNS = ["ja", "ty", "on / ona / ono", "my", "wy", "oni / one"];
const ASPECT: Record<string, string> = { imperfective: "present tense", perfective: "future tense (perfective verbs have no present)" };

const scroll = (t: HTMLElement) => h("div", { class: "scroll-x" }, t);
const cell = (v: string | null | undefined, bold = false) =>
  v ? h("td", null, bold ? h("b", null, v) : v) : h("td", { class: "muted" }, "–");
const caseCell = (i: number) => h("th", { scope: "row" }, CASES[i][0], " ", h("span", { class: "q" }, CASES[i][1]));

function details(title: string, sub: string, body: Node, open = false): HTMLElement {
  const d = h("details", { class: "fold" }, h("summary", null, h("span", { class: "fold-title" }, title), sub && h("span", { class: "fold-sub" }, sub)), body);
  d.open = open;
  return d;
}

/** Forms in a grid of three columns, so nothing is wider than the screen. */
function grid3(title: string, labels: string[], forms: (string | null | undefined)[]): Node[] {
  const rows: HTMLElement[] = [];
  for (let i = 0; i < labels.length; i += 3)
    rows.push(h("tr", null, [0, 1, 2].filter((k) => i + k < labels.length).map((k) => h("td", null, h("span", { class: "lbl" }, labels[i + k]), ...(forms[i + k] ? String(forms[i + k]).split(" / ").flatMap((p, n) => (n ? [h("br"), p] : [p])) : ["–"])))));
  return [h("div", { class: "cap" }, title), scroll(h("table", { class: "grid center wrap" }, rows))];
}

function verbTable(v: Verb): HTMLElement {
  const rows = [0, 3].map((s) => h("tr", null, [0, 1, 2].map((k) => h("td", null, h("span", { class: "lbl" }, PRONOUNS[s + k]), h("b", null, String(v.forms[s + k]))))));
  const persons = plPastPersons(v);
  const past = persons ? grid3("past tense", PRONOUNS, persons)
    : Array.isArray(v.past) && v.past.length === 5 ? grid3("past tense", ["on", "ona", "ono", "oni", "one"], v.past) : [];
  const imperative = Array.isArray(v.imperative) && v.imperative.length === 3 ? grid3("imperative", ["ty", "my", "wy"], v.imperative) : [];
  return h("div", null,
    h("div", { class: "cap" }, [v.infinitive, ASPECT[v.aspect ?? ""]].filter(Boolean).join(" · ")),
    scroll(h("table", { class: "grid center" }, rows)),
    ...past, ...imperative);
}

function nounTable(n: Noun): HTMLElement {
  const numeral = n.gender === "num";
  const g = GENDERS[n.gender ?? ""] ?? "";
  const caption = `${n.lemma ?? ""} · ${numeral ? "numeral" : "noun"}${g ? ", " + g : ""}`;
  const head = h("tr", null, h("th"), h("th", null, numeral ? "forms" : "singular"), !numeral && h("th", null, n.rare_plural ? "plural (rare)" : "plural"));
  const rows = CASES.map((_, i) => h("tr", null, caseCell(i), cell(n.singular[i], i === 0), !numeral && cell(n.plural[i], i === 0)));
  return h("div", null, h("div", { class: "cap" }, caption), scroll(h("table", { class: "grid" }, head, rows)));
}

function adjTable(a: Adjective): HTMLElement {
  const cols: ["m" | "f" | "n" | "pl", string][] = [["m", "masculine"], ["f", "feminine"], ["n", "neuter"], ["pl", "plural"]];
  const head = h("tr", null, h("th"), cols.map(([, l]) => h("th", null, l)));
  const rows = CASES.map((_, i) => h("tr", null, caseCell(i), cols.map(([k]) => cell(a.forms[k][i], i === 0))));
  return h("div", null, h("div", { class: "cap" }, `${a.lemma ?? ""} · adjective`), scroll(h("table", { class: "grid" }, head, rows)));
}

// ---- French and Dutch (a string per person)
const frVerbTable = (set: GrammarSet) => (v: FrVerb): HTMLElement => {
  const tenses = set.tenses.filter((t) => Array.isArray(v.tenses[t]) && v.tenses[t].length === set.persons);
  if (set.persons === 1) {   // Japanese: one form per tense, listed down the page
    return h("div", null, h("div", { class: "cap" }, v.infinitive ?? ""),
      scroll(h("table", { class: "grid" }, tenses.map((t) => h("tr", null, h("th", { scope: "row" }, set.tenseLabels[t]), h("td", null, jaText(v.tenses[t][0])))))));
  }
  const head = h("tr", null, tenses.map((t) => h("th", null, set.tenseLabels[t])));
  const rows = [0, 1, 2, 3, 4, 5].map((i) => h("tr", null, tenses.map((t) => h("td", null, v.tenses[t][i]))));
  return h("div", null, h("div", { class: "cap" }, v.infinitive ?? ""), scroll(h("table", { class: "grid" }, head, rows)));
};

const frNounTable = (set: GrammarSet) => (n: FrNoun): HTMLElement => {
  const g = set.genders[n.gender ?? ""] ?? "";
  const cols: [string, string][] = [["singular", n.singular], ...(n.plural ? [["plural", n.plural] as [string, string]] : []), ...(n.diminutive ? [["diminutive", n.diminutive] as [string, string]] : [])];
  return h("div", null, h("div", { class: "cap" }, `${n.lemma ?? ""} · noun${g ? ", " + g : ""}`),
    scroll(h("table", { class: "grid center" }, h("tr", null, cols.map(([l, v]) => h("td", null, h("span", { class: "lbl" }, l), h("b", null, v)))))));
};

/** Japanese text with its romaji line under it. */
const jaText = (text: string): (string | HTMLElement | null)[] => [text, romajiNote(text)];

const frAdjTable = (set: GrammarSet) => (a: FrAdjective): HTMLElement =>
  set.persons === 1
    ? h("div", null, h("div", { class: "cap" }, `${a.lemma ?? ""} · adjective`),   // down the page: the forms are long
        scroll(h("table", { class: "grid" }, set.adj.map(([k, l]) => h("tr", null, h("th", { scope: "row" }, l), h("td", null, jaText(a.forms[k])))))))
  : h("div", null, h("div", { class: "cap" }, `${a.lemma ?? ""} · adjective`),
    scroll(h("table", { class: "grid center" }, h("tr", null, set.adj.map(([k, l]) => h("td", null, h("span", { class: "lbl" }, l), h("b", null, a.forms[k])))))));

// ---- Latvian
function lvVerbTable(v: LvVerb): HTMLElement {
  const tenses = LV_TENSES.filter((t) => Array.isArray(v.tenses[t]) && v.tenses[t].length === 5);
  const head = h("tr", null, h("th"), tenses.map((t) => h("th", null, LV_TENSE_LABELS[t])));
  const rows = LV_PERSONS.map((p, i) => h("tr", null, h("th", { scope: "row" }, p), tenses.map((t) => h("td", null, v.tenses[t][i]))));
  const imp = Array.isArray(v.imperative) && v.imperative.length === 3
    ? [h("div", { class: "cap" }, "imperative"), h("table", { class: "grid center" }, h("tr", null, v.imperative.map((f, i) => h("td", null, h("span", { class: "lbl" }, LV_IMPERATIVE[i]), String(f)))))]
    : [];
  return h("div", null, h("div", { class: "cap" }, [v.infinitive, LV_GROUPS[String(v.group ?? "")]].filter(Boolean).join(" · ")),
    scroll(h("table", { class: "grid" }, head, rows)), ...imp);
}

const lvCaseCell = (i: number) => h("th", { scope: "row" }, LV_CASES[i][0], " ", h("span", { class: "q" }, LV_CASES[i][1]));

function lvNounTable(n: LvNoun): HTMLElement {
  const pron = n.gender === "pron";
  const g = pron ? "" : LV_GENDERS[n.gender ?? ""] ?? "";
  const caption = [n.lemma ?? "", (pron ? "pronoun" : "noun") + (g ? ", " + g : ""), n.declension ? `${n.declension}. declension` : ""].filter(Boolean).join(" · ");
  const head = h("tr", null, h("th"), h("th", null, "singular"), h("th", null, "plural"));
  const rows = LV_CASES.map((_, i) => h("tr", null, lvCaseCell(i), cell(n.singular[i], i === 0), cell(n.plural[i], i === 0)));
  return h("div", null, h("div", { class: "cap" }, caption), scroll(h("table", { class: "grid" }, head, rows)));
}

function lvAdjBlock(title: string, f: LvColumns): HTMLElement {
  const head = h("tr", null, h("th"), LV_ADJ_KEYS.map(([, l]) => h("th", null, l)));
  const rows = LV_CASES.map((_, i) => h("tr", null, lvCaseCell(i), LV_ADJ_KEYS.map(([k]) => cell(f[k][i], i === 0))));
  return h("div", null, h("div", { class: "cap" }, title), scroll(h("table", { class: "grid" }, head, rows)));
}

function lvAdjTable(a: LvAdjective): HTMLElement {
  const lemma = a.lemma ?? "";
  return h("div", null, lvAdjBlock(`${lemma} · adjective, indefinite`, a.forms),
    a.definite && LV_ADJ_KEYS.every(([k]) => Array.isArray(a.definite![k]) && a.definite![k].length === 7)
      ? lvAdjBlock(`${lemma} · definite (the ${lemma} one: -ais, -ā, -ie, -ās)`, a.definite) : null);
}

/** Everything that appears under a revealed card; null when there is nothing to show. */
export function extras(app: App, word: string): HTMLElement | null {
  const parts: HTMLElement[] = [];
  const s = app.settings;
  if (s.showGrammar && languageOf(app.deckId) === "lv") {
    const v = app.lvConj[word], n = app.lvDecl[word], a = app.lvAdj[word];
    if (v) parts.push(details("Verb forms", v.map((x) => x.infinitive).filter(Boolean).join(", "), h("div", null, v.map(lvVerbTable))));
    if (n) parts.push(details(n.every((x) => x.gender === "pron") ? "Pronoun cases" : "Noun cases", n.map((x) => x.lemma).filter(Boolean).join(", "), h("div", null, n.map(lvNounTable))));
    if (a) parts.push(details("Adjective forms", a.map((x) => x.lemma).filter(Boolean).join(", "), h("div", null, a.map(lvAdjTable))));
  } else if (s.showGrammar && ["fr", "nl", "ja", "ko"].includes(languageOf(app.deckId))) {
    const set = grammarSet(languageOf(app.deckId));
    const v = app.frConj[word], n = app.frDecl[word], a = app.frAdj[word];
    if (v) parts.push(details("Verb forms", v.map((x) => x.infinitive).filter(Boolean).join(", "), h("div", null, v.map(frVerbTable(set)))));
    if (n) parts.push(details("Noun forms", n.map((x) => x.lemma).filter(Boolean).join(", "), h("div", null, n.map(frNounTable(set)))));
    if (a) parts.push(details("Adjective forms", a.map((x) => x.lemma).filter(Boolean).join(", "), h("div", null, a.map(frAdjTable(set)))));
  } else if (s.showGrammar) {
    const v = app.conj[word], n = app.decl[word], a = app.adj[word];
    if (v) parts.push(details("Verb forms", v.map((x) => x.infinitive).filter(Boolean).join(", "), h("div", null, v.map(verbTable))));
    if (n) parts.push(details(n.every((x) => x.gender === "num") ? "Numeral forms" : "Noun cases", n.map((x) => x.lemma).filter(Boolean).join(", "), h("div", null, n.map(nounTable))));
    if (a) parts.push(details("Adjective forms", a.map((x) => x.lemma).filter(Boolean).join(", "), h("div", null, a.map(adjTable))));
  }
  const ex = s.showExamples ? app.examples[word] : undefined;
  if (ex) {
    parts.push(details("More examples", `${ex.length}`, h("div", { class: "examples" }, ex.map(([pl, en]) => h("p", null, h("span", { class: "pl" }, pl, romajiNote(pl)), h("span", { class: "en" }, en)))), true));
  }
  return parts.length ? h("div", { class: "extras" }, parts) : null;
}
