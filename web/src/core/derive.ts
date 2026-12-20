// From the tables of the site, the words added on this phone and the deleted cards to what the screens use.
import {
  knownForms, loadAdjectives, loadConjugations, loadDeclensions, loadExamples, loadSentences,
  grammarSet, hasStringTables, loadFrAdjectives, loadFrNouns, loadFrVerbs, frKnownForms, loadLvAdjectives, loadLvNouns, loadLvVerbs, lvKnownForms,
  type LvAdjective, type LvNoun, type LvVerb, type FrAdjective, type FrNoun, type FrVerb, type Adjective, type Example, type Noun, type SentenceItem, type Verb,
} from "./tables";
import { languageOf, textKeys, merge as mergeNewWords, type DeckData, type Json } from "./newwords";
import { deletedWords, stripDeleted, type Op } from "./ops";

export interface Tables {
  conj: Record<string, Verb[]>; decl: Record<string, Noun[]>; adj: Record<string, Adjective[]>;
  /** French decks: tenses / nouns / adjectives in their own shape. */
  frConj: Record<string, FrVerb[]>; frDecl: Record<string, FrNoun[]>; frAdj: Record<string, FrAdjective[]>;
  lvConj: Record<string, LvVerb[]>; lvDecl: Record<string, LvNoun[]>; lvAdj: Record<string, LvAdjective[]>;
  examples: Record<string, Example[]>; sentences: SentenceItem[]; forms: Record<string, string[]>;
}

/** The tables of the site plus every added answer (in order). `words` are the cards as they are now. */
export function withAdditions(repo: DeckData, words: Json[], additions: Json[], deckId: string): DeckData {
  let t: DeckData = { ...repo, words };
  for (const a of additions) t = mergeNewWords(t, a, textKeys(deckId)).deck;
  return t;
}

export function deriveTables(repo: DeckData, additions: Json[], ops: Op[], deckId: string): Tables {
  const t = stripDeleted(withAdditions(repo, [], additions, deckId), deletedWords(ops));
  const language = languageOf(deckId), french = hasStringTables(language), set = grammarSet(language), lv = language === "lv", keys = textKeys(deckId);
  const lvConj = lv ? loadLvVerbs(t.verbs) : {}, lvDecl = lv ? loadLvNouns(t.nouns) : {}, lvAdj = lv ? loadLvAdjectives(t.adjectives) : {};
  const conj = french || lv ? {} : loadConjugations(t.verbs.length ? t.verbs : null);
  const decl = french || lv ? {} : loadDeclensions(t.nouns.length ? t.nouns : null);
  const adj = french || lv ? {} : loadAdjectives(t.adjectives.length ? t.adjectives : null);
  const frConj = french ? loadFrVerbs(t.verbs, set) : {}, frDecl = french ? loadFrNouns(t.nouns) : {}, frAdj = french ? loadFrAdjectives(t.adjectives, set) : {};
  let sentences: SentenceItem[] = [];
  try { sentences = loadSentences(t.sentences, keys); } catch { /* a broken list simply means no sentences */ }
  const forms = lv ? lvKnownForms(lvConj, lvDecl, lvAdj) : french ? frKnownForms(frConj, frDecl, frAdj, set) : knownForms(conj, decl, adj);
  return { conj, decl, adj, frConj, frDecl, frAdj, lvConj, lvDecl, lvAdj, examples: loadExamples(t.examples, keys), sentences, forms };
}
