// Word lists: a learner's own groups of cards ("Test on Friday, unit 5"). A card can be in several lists.
// The names live on the card itself (`extra.lists`), so lists need no new storage: they sync, back up and
// travel with the card like everything else. Deleting a list only takes its name off the cards.
import { fold } from "./text";
import type { Word } from "./deck";

/** The level of an archived card (the same number as ARCHIVED in deck.ts; a test checks it): kept here so deck.ts can use this file. */
export const ARCHIVED_LEVEL = 4;

export const LIST_NAME_MAX = 40;
export const MAX_LISTS = 30;          // more than this is clutter, and keeps the data on a card small

/** A list name as typed: spaces tidied and cut to length. "" when nothing is left. */
export function cleanListName(name: string): string {
  return name.replace(/\s+/g, " ").trim().slice(0, LIST_NAME_MAX).trim();
}

/** The lists a card is in (always an array of clean, distinct names). */
export function listsOf(w: Pick<Word, "extra">): string[] {
  const raw = w.extra?.lists;
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const v of raw) {
    if (typeof v !== "string") continue;
    const n = cleanListName(v);
    if (n && !out.some((o) => fold(o) === fold(n))) out.push(n);
  }
  return out;
}

const same = (a: string, b: string) => fold(a) === fold(b);

export function inList(w: Pick<Word, "extra">, name: string): boolean {
  return listsOf(w).some((l) => same(l, name));
}

function setLists(w: Word, lists: string[]): void {
  if (lists.length) w.extra = { ...w.extra, lists };
  else { const { lists: _gone, ...rest } = w.extra ?? {}; w.extra = rest; }
}

export interface ListInfo { name: string; count: number; }

/** Every list with the number of cards in it (archived cards count too), by name. */
export function allLists(words: readonly Word[]): ListInfo[] {
  const byKey = new Map<string, ListInfo>();
  for (const w of words) {
    for (const l of listsOf(w)) {
      const k = fold(l), cur = byKey.get(k);
      if (cur) cur.count++; else byKey.set(k, { name: l, count: 1 });
    }
  }
  return [...byKey.values()].sort((a, b) => fold(a.name).localeCompare(fold(b.name)));
}

/** Indexes of the cards of a list, in deck order. */
export function idsOfList(words: readonly Word[], name: string): number[] {
  const ids: number[] = [];
  words.forEach((w, i) => { if (inList(w, name)) ids.push(i); });
  return ids;
}

/** The cards of a list that can be asked: they have a word and a meaning (archived ones can, too). */
export function askableOfList(words: readonly Word[], name: string): number[] {
  return idsOfList(words, name).filter((i) => words[i].word.trim() && words[i].translation.trim());
}

/** The spelling a list already has in this deck (so "TEST" and "test" are one list), or the cleaned name. */
export function canonicalName(words: readonly Word[], name: string): string {
  const n = cleanListName(name);
  return allLists(words).find((l) => same(l.name, n))?.name ?? n;
}

export type ListChange = "ok" | "empty" | "too-many";

/** Put the cards `ids` in list `name` (created when new). Returns "too-many" past MAX_LISTS. */
export function addToList(words: Word[], ids: Iterable<number>, name: string): ListChange {
  const n = canonicalName(words, name);
  if (!n) return "empty";
  if (!allLists(words).some((l) => same(l.name, n)) && allLists(words).length >= MAX_LISTS) return "too-many";
  for (const i of ids) {
    const w = words[i];
    if (!w || inList(w, n)) continue;
    setLists(w, [...listsOf(w), n]);
  }
  return "ok";
}

export function removeFromList(words: Word[], ids: Iterable<number>, name: string): void {
  for (const i of ids) {
    const w = words[i];
    if (w && inList(w, name)) setLists(w, listsOf(w).filter((l) => !same(l, name)));
  }
}

/** Rename a list; renaming onto another existing list merges the two. Returns false when `to` is empty. */
export function renameList(words: Word[], from: string, to: string): boolean {
  const n = canonicalName(words, to);
  if (!n) return false;
  for (const w of words) {
    if (!inList(w, from)) continue;
    const rest = listsOf(w).filter((l) => !same(l, from) && !same(l, n));
    setLists(w, [...rest, n]);
  }
  return true;
}

/** Delete a list: only its name leaves the cards. Returns how many cards were in it. */
export function deleteList(words: Word[], name: string): number {
  const ids = idsOfList(words, name);
  removeFromList(words, ids, name);
  return ids.length;
}

/** A way back for a change of list names: remembers the lists of every card, puts them back. */
export function snapshotLists(words: readonly Word[]): () => void {
  const saved = words.map((w) => [w, listsOf(w)] as const);
  return () => { for (const [w, l] of saved) setLists(w, l); };
}

export interface PasteResult { ids: number[]; missing: string[]; }

/** The words typed or pasted for a test: one per line (or separated by , ; or tabs). Each is matched to a
 *  card by its word or its meaning, ignoring capitals and accents. What no card has comes back as `missing`. */
export function matchPasted(words: readonly Word[], text: string): PasteResult {
  const tokens = text.split(/[\n\r,;\t]+/).map((s) => s.replace(/\s+/g, " ").trim()).filter(Boolean);
  const byWord = new Map<string, number>(), byMeaning = new Map<string, number>();
  words.forEach((w, i) => {
    const k = fold(w.word);
    if (k && !byWord.has(k)) byWord.set(k, i);
    // a meaning can be "to leave / to go away": any part of it counts
    for (const part of w.translation.split(/[\/,;]/)) {
      const m = fold(part.replace(/\([^)]*\)/g, ""));
      if (m && !byMeaning.has(m)) byMeaning.set(m, i);
    }
  });
  const ids: number[] = [], missing: string[] = [];
  for (const tok of tokens.slice(0, 500)) {
    const k = fold(tok);
    const hit = byWord.get(k) ?? byMeaning.get(k);
    if (hit === undefined) { if (!missing.some((m) => fold(m) === k)) missing.push(tok); }
    else if (!ids.includes(hit)) ids.push(hit);
  }
  return { ids, missing };
}

/** Cards of a list that are not archived (what the Study chip and the quizzes use). */
export const activeOfList = (words: readonly Word[], name: string): number[] =>
  idsOfList(words, name).filter((i) => words[i].level !== ARCHIVED_LEVEL);
