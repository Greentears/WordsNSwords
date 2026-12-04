// Deleting and editing cards on the phone. Every change is an entry in an append-only list (so two phones can be merged
// without losing anything); replaying the list over the cards gives the same result everywhere, and a card that was
// deleted does not come back from the repository or from the online copy.
import type { Word } from "./deck";
import type { Json } from "./newwords";

export type EditField = "translation" | "sentence" | "sentence_translation";
export const EDIT_FIELDS: EditField[] = ["translation", "sentence", "sentence_translation"];

export interface Op {
  /** When it happened (ms since 1970); the latest entry for a card wins. */
  t: number;
  op: "del" | "restore" | "edit";
  word: string;
  translation?: string;
  sentence?: string;
  sentence_translation?: string;
}

export function cleanOps(list: unknown): Op[] {
  if (!Array.isArray(list)) return [];
  const out: Op[] = [];
  for (const x of list) {
    if (!x || typeof x !== "object") continue;
    const o = x as Record<string, unknown>;
    if (typeof o.t !== "number" || typeof o.word !== "string" || !["del", "restore", "edit"].includes(o.op as string)) continue;
    const op: Op = { t: o.t, op: o.op as Op["op"], word: o.word };
    for (const f of EDIT_FIELDS) if (typeof o[f] === "string") op[f] = o[f] as string;
    out.push(op);
  }
  return out;
}

/** Both lists as one, without doubles, oldest first. */
export function unionOps(a: Op[], b: Op[]): Op[] {
  const seen = new Set<string>(), out: Op[] = [];
  for (const o of [...a, ...b]) { const k = JSON.stringify(o); if (!seen.has(k)) { seen.add(k); out.push(o); } }
  return out.map((o, i) => [o, i] as const).sort((x, y) => x[0].t - y[0].t || x[1] - y[1]).map(([o]) => o);
}

/** The same list in its shortest form: per card the latest delete / restore entry and one entry with all its edits. */
export function compactOps(ops: Op[]): Op[] {
  const state = new Map<string, Op>(), edits = new Map<string, Op>();
  for (const o of unionOps([], ops)) {
    if (o.op !== "edit") { state.set(o.word, o); continue; }
    const e = edits.get(o.word) ?? { t: 0, op: "edit" as const, word: o.word };
    for (const f of EDIT_FIELDS) if (o[f] !== undefined) e[f] = o[f];
    e.t = o.t;
    edits.set(o.word, e);
  }
  return unionOps([...state.values()], [...edits.values()]);
}

export const sameOps = (a: Op[], b: Op[]): boolean => JSON.stringify(compactOps(a)) === JSON.stringify(compactOps(b));

/** The cards that are deleted right now (the latest delete / restore entry of each card decides). */
export function deletedWords(ops: Op[]): Set<string> {
  const gone = new Set<string>();
  for (const o of ops) { if (o.op === "del") gone.add(o.word); else if (o.op === "restore") gone.delete(o.word); }
  return gone;
}

/** Cards without the deleted ones, with the edits applied. Returns the same list when there is nothing to do. */
export function applyOps(words: Word[], ops: Op[]): Word[] {
  if (!ops.length) return words;
  const gone = deletedWords(ops);
  const edits = new Map<string, Partial<Record<EditField, string>>>();
  for (const o of ops) {
    if (o.op !== "edit") continue;
    const e = edits.get(o.word) ?? {};
    for (const f of EDIT_FIELDS) if (o[f] !== undefined) e[f] = o[f];
    edits.set(o.word, e);
  }
  return words.filter((w) => !gone.has(w.word)).map((w) => {
    const e = edits.get(w.word);
    if (!e) return w;
    const copy: Word = { ...w };
    if (e.translation?.trim()) copy.translation = e.translation.trim();
    if (e.sentence !== undefined) copy.sentence = e.sentence.trim();
    if (e.sentence_translation !== undefined) copy.sentence_translation = e.sentence_translation.trim();
    return copy;
  });
}

/** Tables (verbs, nouns, examples, sentences ...) without anything that belongs to a deleted card. */
export function stripDeleted<T extends { words: Json[]; verbs: Json[]; nouns: Json[]; adjectives: Json[]; examples: Record<string, Json[]>; sentences: Json[] }>(t: T, gone: Set<string>): T {
  if (!gone.size) return t;
  const keep = (x: Json) => typeof x.card !== "string" || !gone.has(x.card);
  const examples: Record<string, Json[]> = {};
  for (const [k, v] of Object.entries(t.examples)) if (!gone.has(k)) examples[k] = v;
  return {
    ...t,
    words: t.words.filter((x) => typeof x.word !== "string" || !gone.has(x.word)),
    verbs: t.verbs.filter(keep), nouns: t.nouns.filter(keep), adjectives: t.adjectives.filter(keep), examples,
    sentences: t.sentences.filter((s) => !(Array.isArray(s.words) && s.words.some((w) => typeof w === "string" && gone.has(w)))),
  };
}
