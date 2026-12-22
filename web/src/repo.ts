// What the site delivers: users/index.json, the starter decks and the word / table files of a name.
import { DEFAULT_DECK } from "./core/languages";
import { parseWords, type Word } from "./core/deck";
import { languageOf, type DeckData, type Json } from "./core/newwords";

export async function fetchJson(url: string): Promise<any> {
  try { const res = await fetch(url, { cache: "no-cache" }); return res.ok ? await res.json() : null; } catch { return null; }
}

/** The languages the repository has for a name (users/index.json is written when the site is built), or null. */
export async function decksOf(slug: string): Promise<string[] | null> {
  const index = await fetchJson("users/index.json");
  const listed = index && Array.isArray(index[slug]) ? (index[slug] as string[]) : null;
  return listed && listed.length ? listed : null;
}

/** The languages that have a starter deck (users/_template/<deck>). */
export async function templateDecks(): Promise<string[]> {
  return (await decksOf("_template")) ?? [DEFAULT_DECK];
}

/** The reference tables (verbs, nouns, adjectives, examples, sentences) in a folder of the site. */
export async function loadRepoTables(base: string, deckId: string): Promise<DeckData> {
  // Grammar tables exist for Polish, French, Latvian and Dutch; other languages show cards, examples and sentences only.
  const grammar = deckId === DEFAULT_DECK || ["fr", "lv", "nl", "ja", "ko"].includes(languageOf(deckId));
  const get = (name: string) => (!grammar && ["verbs", "nouns", "adjectives"].includes(name) ? null : fetchJson(`${base}/${name}.json`));
  const [verbs, nouns, adjs, ex, sents] = await Promise.all(["verbs", "nouns", "adjectives", "examples", "sentences"].map(get));
  const list = (v: unknown) => (Array.isArray(v) ? (v as Json[]) : []);
  return {
    words: [], verbs: list(verbs), nouns: list(nouns), adjectives: list(adjs),
    examples: ex && typeof ex === "object" && !Array.isArray(ex) ? (ex as DeckData["examples"]) : {},
    sentences: list(sents),
  };
}

/** The starter-list folders to try for a level, best first: A1 (and no level) uses the deck's own list, A2 the "a2" one,
 *  B1 the "b1" one, B2 and above the "b2" one; each falls back to the nearest list below it that the deck has. */
export function starterFolders(level: string): string[] {
  if (level === "A2") return ["a2"];
  if (level === "B1") return ["b1", "a2"];
  if (["B2", "C1", "C2"].includes(level)) return ["b2", "b1", "a2"];
  return [];
}

/** The cards of a name in the repository: the folder of the name, or the starter deck when `useStarter`. */
export async function seedCards(slug: string, deckId: string, useStarter: boolean, level = ""): Promise<{ cards: Record<string, unknown>[]; base: string } | "missing" | "offline"> {
  let base = `users/${slug}/${deckId}`;
  let cards = await fetchJson(`${base}/words.json`);
  if (!cards) {
    if (!useStarter) return (await fetchJson(`users/_template/${deckId}/words.json`)) ? "missing" : "offline";
    base = `users/_template/${deckId}`;
    // a starter list for the learner's level (users/_template/<deck>/a2 or /b1): the nearest one at or below the level, when the deck has it
    for (const folder of starterFolders(level)) {
      const higher = await fetchJson(`${base}/${folder}/words.json`);
      if (higher) { cards = higher; base = `${base}/${folder}`; break; }
    }
    if (!cards || base === `users/_template/${deckId}`) {
      cards = await fetchJson(`${base}/words.json`);
      if (!cards) return "offline";
    }
  }
  return { cards, base };
}

/** Cards of a name from the repository, parsed; null when they could not be read. */
export async function repoCards(base: string): Promise<Word[] | null> {
  const cards = await fetchJson(`${base}/words.json`);
  if (!cards) return null;
  try { return parseWords(cards); } catch { return null; }
}
