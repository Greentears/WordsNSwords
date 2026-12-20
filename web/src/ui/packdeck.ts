// The starter deck of a pair made from the two language packs (core/packs.ts): kept on the phone, else from the shared database, else written by the AI.
import { aiProvider } from "../core/aidecks";
import { conceptsFor } from "../core/concepts";
import { buildPairDeck, type DeckCard, type Pack } from "../core/packs";
import { kvGet, kvSet } from "../store";

const packKey = (lang: string, level: string): string => `pack:${lang}:${level}`;

/** Can this level be made from packs? (it has concepts) */
export const packLevel = (level: string): string | null => { const c = conceptsFor(level); return c.concepts.length ? c.level : null; };

export interface PackDeckResult { cards: DeckCard[]; missing: number; stopped: "done" | "cancelled" | "unavailable" }

export async function packDeck(o: { learn: string; spoken: string; level: string; signal?: AbortSignal; onProgress?: (done: number, total: number) => void; onRetry?: () => void }): Promise<PackDeckResult> {
  const { level, concepts } = conceptsFor(o.level);
  const r = await buildPairDeck({
    learn: o.learn, spoken: o.spoken, level, concepts, provider: aiProvider(),
    haveLearn: await kvGet<Pack>(packKey(o.learn, level)), haveSpoken: await kvGet<Pack>(packKey(o.spoken, level)),
    saveLearn: (p) => kvSet(packKey(o.learn, level), p), saveSpoken: (p) => kvSet(packKey(o.spoken, level), p),
    signal: o.signal, onProgress: o.onProgress, onRetry: o.onRetry,
  });
  return { cards: r.cards, missing: r.missing, stopped: r.stopped };
}
