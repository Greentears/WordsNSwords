// Progress (level and fails of each card) follows the name to other phones. Every change of a card gets a time stamp;
// when two phones disagree the newer change wins, card by card.
import type { Word } from "./deck";

/** [level, fails, time of the last change in ms] */
export type Entry = [number | null, number, number];
export type Progress = Record<string, Entry>;

const key = (level: number | null, fails: number) => `${level}|${fails}`;
const isEntry = (e: unknown): e is Entry =>
  Array.isArray(e) && e.length === 3 && (e[0] === null || typeof e[0] === "number") && typeof e[1] === "number" && typeof e[2] === "number";

export function cleanProgress(v: unknown): Progress {
  const out: Progress = {};
  if (!v || typeof v !== "object" || Array.isArray(v)) return out;
  for (const [w, e] of Object.entries(v)) if (isEntry(e)) out[w] = [e[0], e[1], e[2]];
  return out;
}

/** The newer entry of each card (on a tie the same one on every phone: the smaller text). */
export function mergeProgress(a: Progress, b: Progress): Progress {
  const out: Progress = { ...a };
  for (const [w, e] of Object.entries(b)) {
    const cur = out[w];
    if (!cur || e[2] > cur[2] || (e[2] === cur[2] && JSON.stringify(e) < JSON.stringify(cur))) out[w] = e;
  }
  return out;
}

export const sameProgress = (a: Progress, b: Progress): boolean => {
  const ka = Object.keys(a);
  return ka.length === Object.keys(b).length && ka.every((w) => b[w] && JSON.stringify(a[w]) === JSON.stringify(b[w]));
};

/** Remembers when each card's level / fails last changed on this phone. */
export class ProgressTracker {
  private seen = new Map<string, string>();

  constructor(words: Word[], public stamps: Record<string, number> = {}) {
    for (const w of words) this.seen.set(w.word, key(w.level, w.fails));
  }

  /** Call after the cards changed: cards whose level / fails differ from last time get the time `now`. True when any did. */
  update(words: Word[], now = Date.now()): boolean {
    let changed = false;
    for (const w of words) {
      const k = key(w.level, w.fails);
      if ((this.seen.get(w.word) ?? key(null, 0)) === k) continue;
      this.seen.set(w.word, k);
      this.stamps[w.word] = now;
      changed = true;
    }
    return changed;
  }

  private stampOf(w: Word): number { return this.stamps[w.word] ?? (w.level !== null || w.fails > 0 ? 1 : 0); }

  /** The cards with progress (or with a change that must reach the other phones). */
  snapshot(words: Word[]): Progress {
    const out: Progress = {};
    for (const w of words) { const t = this.stampOf(w); if (t > 0) out[w.word] = [w.level, w.fails, t]; }
    return out;
  }

  /** Take the entries that are newer than what this phone has. Changes the cards; returns true when any card changed. */
  merge(words: Word[], remote: Progress): boolean {
    let changed = false;
    for (const w of words) {
      const r = remote[w.word];
      if (!r || r[2] <= this.stampOf(w)) continue;
      if (key(w.level, w.fails) !== key(r[0], r[1])) { w.level = r[0]; w.fails = r[1]; changed = true; }
      this.stamps[w.word] = r[2];
      this.seen.set(w.word, key(r[0], r[1]));
    }
    return changed;
  }
}
