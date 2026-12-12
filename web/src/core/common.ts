// "Add random useful words": a built-in list of very common words per deck (languages/<deck>/common.json) from which a random
// few that the learner doesn't have yet (and did not delete) are added, no AI needed.
export interface CommonWord { word: string; translation: string; sentence?: string; sentence_translation?: string;
  /** a verb's conjugation table (decks that need one): the entry of "verbs" in an answer */ verb?: Record<string, unknown> }

export const COMMON_MAX = 20;

/** `n` random words of the bank that are neither in `have` nor in `gone`. `rnd` gives numbers in [0, 1). */
export function pickCommon(bank: CommonWord[], have: Iterable<string>, gone: Iterable<string>, n: number, rnd: () => number = Math.random): CommonWord[] {
  const skip = new Set([...have, ...gone]);
  const left = bank.filter((w) => w && typeof w.word === "string" && typeof w.translation === "string" && !skip.has(w.word));
  for (let i = left.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [left[i], left[j]] = [left[j], left[i]]; }
  return left.slice(0, Math.max(0, Math.floor(n)));
}

/** How many words of the bank are still to be added. */
export const commonLeft = (bank: CommonWord[], have: Iterable<string>, gone: Iterable<string>): number => pickCommon(bank, have, gone, bank.length).length;

/** The picked words as an answer in the format the AI gives (cards, plus the tables of the verbs). */
export function commonAnswer(pick: CommonWord[]): Record<string, unknown> {
  const verbs = pick.filter((w) => w.verb).map((w) => ({ card: w.word, verbs: [w.verb] }));
  const out: Record<string, unknown> = { words: pick.map(({ verb: _v, ...w }) => w) };
  if (verbs.length) out.verbs = verbs;
  return out;
}
