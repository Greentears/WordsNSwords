// Choosing which vocabulary card each question uses. Reads the deck, never changes it.
import * as config from "./config";
import type { Weights } from "./config";
import type { Word } from "../core/deck";
import { ARCHIVED } from "../core/deck";
import { isDict, isInt, weightedIndex, type Rng } from "./util";
import { shuffle } from "../core/text";

export interface DeckLike { words: Word[] }

/** Words answered wrongly in the dungeon, with the streak of correct answers since. */
export class MissedWords {
  private streaks = new Map<string, number>();

  constructor(data: unknown = null) {
    if (isDict(data)) {
      for (const [word, streak] of Object.entries(data)) {
        if (isInt(streak)) this.streaks.set(word, Math.max(0, Math.min(streak, config.MISSED_CLEAR_STREAK - 1)));
      }
    }
  }

  get size(): number { return this.streaks.size; }
  has(word: string): boolean { return this.streaks.has(word); }
  words(): string[] { return [...this.streaks.keys()].sort(); }
  miss(word: string): void { this.streaks.set(word, 0); }

  /** Register a correct answer; true when this cleared the word from the list. */
  correct(word: string): boolean {
    const s = this.streaks.get(word);
    if (s === undefined) return false;
    if (s + 1 >= config.MISSED_CLEAR_STREAK) { this.streaks.delete(word); return true; }
    this.streaks.set(word, s + 1);
    return false;
  }

  to_dict(): Record<string, number> { return Object.fromEntries(this.streaks); }
}

export class VocabularySelector {
  weights: Weights;
  recent: number[] = [];
  only_missed = false;   // review mode: ask only words you missed (when there are any)
  /** List Boss: the card words of the chosen list (null: not in a list fight). Each is asked once before any comes back. */
  only_list: ReadonlySet<string> | null = null;
  private list_queue: number[] = [];

  constructor(public deck: DeckLike, public missed: MissedWords, public rng: Rng, weights?: Weights) {
    this.weights = new Map(weights ?? config.LEVEL_WEIGHTS);
  }

  weight(wordId: number, weights?: Weights): number {
    const w = this.deck.words[wordId];
    if (w.level === ARCHIVED || !w.word.trim() || !w.translation.trim()) return 0;
    let value = (weights ?? this.weights).get(w.level) ?? 0;
    if (value > 0 && this.missed.has(w.word)) value *= config.MISSED_WEIGHT_BONUS;
    return value;
  }

  candidates(weights?: Weights): number[] {
    let ids = this.deck.words.map((_, i) => i).filter((i) => this.weight(i, weights) > 0);
    if (this.only_missed) {
      const missed = ids.filter((i) => this.missed.has(this.deck.words[i].word));
      if (missed.length) ids = missed;
    }
    return ids;
  }

  /** The cards of the list that can be asked (archived ones too: a test covers everything in the list). */
  private listCandidates(): number[] {
    const ids: number[] = [];
    this.deck.words.forEach((w, i) => { if (this.only_list!.has(w.word) && w.word.trim() && w.translation.trim()) ids.push(i); });
    return ids;
  }

  /** List fight: the next card of a shuffled round of the list; a new round starts when it is used up. */
  private pickFromList(maxWords: number): number | null {
    if (!this.list_queue.length) {
      const all = this.listCandidates();
      if (!all.length) return null;
      const round = shuffle(all, this.rng).slice(0, Math.max(1, maxWords));
      if (round.length > 1 && round[0] === this.recent[this.recent.length - 1]) [round[0], round[1]] = [round[1], round[0]];
      this.list_queue = round;
    }
    const choice = this.list_queue.shift()!;
    this.recent.push(choice);
    if (this.recent.length > config.RECENT_WINDOW) this.recent.shift();
    return choice;
  }

  /** A word that was answered wrong comes back after a few other cards. */
  requeue(word: string): void {
    const id = this.deck.words.findIndex((w) => w.word === word);
    if (id < 0 || !this.only_list?.has(word) || this.list_queue.includes(id)) return;
    this.list_queue.splice(Math.min(this.list_queue.length, 3), 0, id);
  }

  startListRound(): void { this.list_queue = []; }

  /** A card id, or null when nothing in the deck can be asked. Recently asked cards are skipped. */
  pick(weights?: Weights, maxWords = 60): number | null {
    if (this.only_list) return this.pickFromList(maxWords);
    const ids = this.candidates(weights);
    if (!ids.length) return null;
    let fresh = ids.filter((i) => !this.recent.includes(i));
    if (!fresh.length) {
      const last = this.recent.length ? this.recent[this.recent.length - 1] : null;
      fresh = ids.filter((i) => i !== last);
      if (!fresh.length) fresh = ids;
    }
    const choice = fresh[weightedIndex(this.rng, fresh.map((i) => this.weight(i, weights)))];
    this.recent.push(choice);
    if (this.recent.length > config.RECENT_WINDOW) this.recent.shift();
    return choice;
  }
}
