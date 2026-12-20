/**
 * Starter words per LANGUAGE, joined into a deck for any pair (not open yet: features.ts).
 *
 * Instead of one deck per pair (36 languages = 1,260 pairs) there is one list of concepts per level (core/concepts.ts: a
 * numbered meaning, a short English gloss and an English example sentence) and one PACK per language and level: the word and
 * the example sentence of every concept in that language. A deck for "learn French, speak Spanish" is the French pack joined
 * with the Spanish pack on the concept numbers: no AI is needed for a pair when both packs exist. A pack is written by the AI
 * once, kept on the phone, and shared with everybody (core/shared.ts).
 *
 * Where a pair needs a better word than the two packs give (to know: saber / conocer, savoir / connaître), a correction for
 * that pair (`PairFixes`) wins over the packs.
 */
import { aiLanguage, type AiProvider } from "./aidecks";
import { parseObject } from "./aitranslate";
import { sharedId, sharedStore } from "./shared";
import type { Concept } from "./concepts";

export interface PackEntry { w: string; s: string }
/** concept id -> the word and the example sentence in one language */
export type Pack = Record<string, PackEntry>;
/** concept id -> what a person fixed for one pair: w = the word you learn, t = its meaning, s / st = the sentence and its translation */
export type PairFixes = Record<string, { w?: string; t?: string; s?: string; st?: string }>;

export const CONCEPTS_PER_REQUEST = 20;
const MAX_WORD = 80, MAX_SENTENCE = 240;

export function packPrompt(languageName: string, concepts: Concept[]): string {
  const list = concepts.map((c) => ({ id: c.id, meaning: c.gloss + (c.sense ? ` (${c.sense})` : ""), english_sentence: c.example }));
  return `Write starter vocabulary for a language-learning app, in ${languageName}.

For every concept below give:
- "w": the ${languageName} word or short phrase a learner should learn for that meaning (dictionary form; a noun with its article or gender mark the way ${languageName} textbooks write it; a verb in the infinitive).
- "s": the English example sentence translated into natural, simple ${languageName} that uses that word (or a form of it).

Rules:
- Answer with ONE JSON object and nothing else (you may put it in one \`\`\`json code block). Its keys are the "id" values, each value is {"w": "...", "s": "..."}.
- Use the sense in "meaning", not another meaning of the English word.
- Write ${languageName} only (no English, no romanization unless ${languageName} is normally written that way).
- Use only straight double quotes in the JSON, and escape any double quote inside a text.

CONCEPTS:
${JSON.stringify(list, null, 1)}`;
}

/** The good entries of an answer, and what was wrong with the rest. */
export function checkPack(concepts: Concept[], answer: Record<string, unknown> | null): { good: Pack; problems: string[] } {
  const good: Pack = {}, problems: string[] = [];
  if (!answer) return { good, problems: ["the answer is not a JSON object"] };
  for (const c of concepts) {
    const v = answer[c.id] as Partial<PackEntry> | undefined;
    const w = typeof v?.w === "string" ? v.w.trim() : "", s = typeof v?.s === "string" ? v.s.trim() : "";
    if (!w || !s) problems.push(`missing: ${c.id}`);
    else if (w.length > MAX_WORD || s.length > MAX_SENTENCE) problems.push(`too long: ${c.id}`);
    else good[c.id] = { w, s };
  }
  return { good, problems };
}

/** A pack that came from outside (the database, a file): only entries for known concepts with a word and a sentence. */
export function cleanPack(concepts: Concept[], data: unknown): Pack {
  if (!data || typeof data !== "object" || Array.isArray(data)) return {};
  return checkPack(concepts, data as Record<string, unknown>).good;
}
export function cleanFixes(concepts: Concept[], data: unknown): PairFixes {
  const out: PairFixes = {};
  if (!data || typeof data !== "object" || Array.isArray(data)) return out;
  const known = new Set(concepts.map((c) => c.id));
  for (const [id, v] of Object.entries(data as Record<string, unknown>)) {
    if (!known.has(id) || !v || typeof v !== "object") continue;
    const fix: PairFixes[string] = {};
    for (const k of ["w", "t", "s", "st"] as const) {
      const x = (v as Record<string, unknown>)[k];
      if (typeof x === "string" && x.trim() && x.length <= MAX_SENTENCE) fix[k] = x.trim();
    }
    if (Object.keys(fix).length) out[id] = fix;
  }
  return out;
}

export interface PackOptions {
  language: string;
  level: string;
  concepts: Concept[];
  provider?: AiProvider | null;
  /** What the phone kept from an earlier try. */
  have?: Pack;
  /** Called with the whole pack after every step (keep it on the phone here). */
  save?: (pack: Pack) => void | Promise<void>;
  retries?: number;
  onProgress?: (done: number, total: number) => void;
  onRetry?: (attempt: number) => void;
  signal?: AbortSignal;
}
export interface PackResult { pack: Pack; missing: number; source: "kept" | "shared" | "ai" | "none"; stopped: "done" | "cancelled" | "unavailable" }

/**
 * The pack of a language: kept on the phone, else shared, else written by the AI (and then offered to everybody).
 * Only what is still missing is asked.
 */
export async function ensurePack(o: PackOptions): Promise<PackResult> {
  const pack: Pack = { ...cleanPack(o.concepts, o.have) };
  const left = () => o.concepts.filter((c) => !pack[c.id]);
  if (!left().length) return { pack, missing: 0, source: "kept", stopped: "done" };
  const store = sharedStore();
  const id = sharedId("pack", o.language, o.level);
  if (store) {
    const shared = cleanPack(o.concepts, await store.get(id));
    if (Object.keys(shared).length) {
      Object.assign(pack, shared);
      await o.save?.(pack);
      if (!left().length) return { pack, missing: 0, source: "shared", stopped: "done" };
    }
  }
  if (!o.provider) return { pack, missing: left().length, source: "none", stopped: "unavailable" };
  const name = aiLanguage(o.language)?.name ?? o.language;
  const todo = left();
  const chunks: Concept[][] = [];
  for (let i = 0; i < todo.length; i += CONCEPTS_PER_REQUEST) chunks.push(todo.slice(i, i + CONCEPTS_PER_REQUEST));
  const retries = o.retries ?? 2;
  o.onProgress?.(0, chunks.length);
  for (let i = 0; i < chunks.length; i++) {
    if (o.signal?.aborted) return { pack, missing: left().length, source: "ai", stopped: "cancelled" };
    let pending = chunks[i];
    for (let attempt = 0; attempt <= retries && pending.length; attempt++) {
      let answer: string;
      try { answer = await o.provider.complete(packPrompt(name, pending), o.signal); }
      catch { return { pack, missing: left().length, source: "ai", stopped: o.signal?.aborted ? "cancelled" : "unavailable" }; }
      Object.assign(pack, checkPack(pending, parseObject(answer)).good);
      pending = pending.filter((c) => !pack[c.id]);
      if (pending.length && attempt < retries) o.onRetry?.(attempt + 1);
    }
    await o.save?.(pack);
    o.onProgress?.(i + 1, chunks.length);
  }
  if (!left().length && store) await store.submit(id, pack);   // everybody can have it once it is approved
  return { pack, missing: left().length, source: "ai", stopped: "done" };
}

export interface DeckCard { word: string; translation: string; sentence: string; sentence_translation: string }

/**
 * The deck of a pair: for every concept both packs have, the word you learn, its meaning (the word in the language you speak),
 * the sentence and its translation. A fix for the pair wins. A word that is already in the deck is skipped (two concepts can
 * have the same word in one language).
 */
export function joinDeck(concepts: Concept[], learn: Pack, spoken: Pack, fixes: PairFixes = {}): DeckCard[] {
  const out: DeckCard[] = [], seen = new Set<string>();
  for (const c of concepts) {
    const a = learn[c.id], b = spoken[c.id], f = fixes[c.id] ?? {};
    if (!a || !b) continue;
    const word = f.w ?? a.w;
    if (seen.has(word.toLowerCase())) continue;
    seen.add(word.toLowerCase());
    out.push({ word, translation: f.t ?? b.w, sentence: f.s ?? a.s, sentence_translation: f.st ?? b.s });
  }
  return out;
}

/** The cards as the answer `App.addWords` takes (the same six parts an AI answer has; no tables, examples or practice sentences yet). */
export const deckAnswer = (cards: DeckCard[]): string => JSON.stringify({ words: cards, verbs: [], nouns: [], adjectives: [], examples: {}, sentences: [] });

export interface PairDeckOptions {
  learn: string; spoken: string; level: string; concepts: Concept[];
  provider?: AiProvider | null;
  haveLearn?: Pack; haveSpoken?: Pack;
  saveLearn?: (p: Pack) => void | Promise<void>; saveSpoken?: (p: Pack) => void | Promise<void>;
  onProgress?: (done: number, total: number) => void;
  onRetry?: (attempt: number) => void;
  signal?: AbortSignal;
}
export interface PairDeckResult { cards: DeckCard[]; missing: number; stopped: "done" | "cancelled" | "unavailable"; fromAi: boolean }

/** Both packs (each from the phone, the database or the AI), the fixes of the pair, and the joined deck. */
export async function buildPairDeck(o: PairDeckOptions): Promise<PairDeckResult> {
  let step = 0;
  const prog = (n: number) => (done: number) => o.onProgress?.(step + done, n);
  const need = (have: Pack | undefined) => o.concepts.some((c) => !cleanPack(o.concepts, have)[c.id]);
  const total = Math.max(1, (need(o.haveLearn) ? Math.ceil(o.concepts.length / CONCEPTS_PER_REQUEST) : 0) + (need(o.haveSpoken) ? Math.ceil(o.concepts.length / CONCEPTS_PER_REQUEST) : 0));
  const mk = (language: string, have: Pack | undefined, save: ((p: Pack) => void | Promise<void>) | undefined) =>
    ensurePack({ language, level: o.level, concepts: o.concepts, provider: o.provider, have, save, signal: o.signal, onRetry: o.onRetry, onProgress: prog(total) });
  const a = await mk(o.learn, o.haveLearn, o.saveLearn);
  step += Math.ceil(o.concepts.length / CONCEPTS_PER_REQUEST);
  const b = a.stopped === "done" ? await mk(o.spoken, o.haveSpoken, o.saveSpoken) : { pack: {}, missing: o.concepts.length, source: "none", stopped: a.stopped } as PackResult;
  const store = sharedStore();
  const fixes = store ? cleanFixes(o.concepts, await store.get(sharedId("pair", `${o.learn}-${o.spoken}`, o.level))) : {};
  const stopped = a.stopped !== "done" ? a.stopped : b.stopped;
  return { cards: joinDeck(o.concepts, a.pack, b.pack, fixes), missing: Math.max(a.missing, b.missing), stopped, fromAi: a.source === "ai" || b.source === "ai" };
}
