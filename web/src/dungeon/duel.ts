// A tower duel: two friends climb the Endless Tower at the same time and the higher floor wins.
// Each phone plays its own copy of the hero (the standard hero, or the player's own hero as he is now) in a game manager that is
// never saved, so a duel gives and takes nothing: no coins, no XP, no loot, no changes to the real hero or the word lists.
import { GameManager } from "./manager";
import { MemoryRepository, defaultState } from "./repository";
import * as config from "./config";
import { POINTS_PER_LEVEL, STAT_KEYS } from "./stats";
import type { AnswerResult, Question } from "./battle";
import { ACTIVE, VICTORY } from "./battle";
import type { DeckLike } from "./selector";
import type { Example } from "../core/tables";

export type DuelMode = "standard" | "own";
export const STANDARD_LEVEL = 20;             // the standard hero: level 20, no gear, no companion, points spread evenly
export const DUEL_MS = 10 * 60000;            // a duel lasts at most 10 minutes
export const COUNTDOWN_S = 3;
export const LEFT_MS = 75000;                 // a player who has said nothing for this long has left

/** The saved state a duel starts from. */
export function duelState(mode: DuelMode, ownSave: unknown, name: string): unknown {
  if (mode === "own") {
    const copy = JSON.parse(JSON.stringify(ownSave ?? defaultState())) as Record<string, unknown>;
    const dungeons = { ...((copy.dungeons as Record<string, unknown>) ?? {}) };
    delete dungeons.tower;                    // the real best floor and run stay out of it
    Object.assign(copy, { dungeons, fight: null, event: null, hazard: null, run: {}, missed: {} });
    return copy;
  }
  const maxHp = config.BASE_MAX_HP + config.LEVEL_HP_GAIN * (STANDARD_LEVEL - 1);
  return { ...defaultState(), player: { name, level: STANDARD_LEVEL, xp: 0, hp: maxHp, max_hp: maxHp, coins: 0, stat_points: POINTS_PER_LEVEL * (STANDARD_LEVEL - 1) } };
}

export class DuelRun {
  readonly g: GameManager;
  over: "dead" | "time" | "left" | null = null;
  rested = false;           // the floor just cleared was followed by a resting place
  constructor(deck: DeckLike, examples: Record<string, Example[]>, mode: DuelMode, ownSave: unknown, name: string, language: string, rng: () => number = Math.random) {
    this.g = new GameManager(deck, examples, new MemoryRepository(duelState(mode, ownSave, name)), rng);
    this.g.duelMode = true;
    this.g.language = language;
    this.g.player.name = name;
    if (mode === "standard") {                // spread the points over the six stats, the rest on strength then constitution
      const total = this.g.player.stat_points, each = Math.floor(total / STAT_KEYS.length);
      let extra = total - each * STAT_KEYS.length;
      for (const key of STAT_KEYS) { const n = each + (extra > 0 ? 1 : 0); if (extra > 0) extra--; if (n > 0) this.g.spend_point(key, n); }
    }
    this.g.player.hp = this.g.player.max_hp;
    this.g.select_dungeon("tower", true);
    this.advance();
  }
  /** Floors cleared. */
  get floors(): number { return this.g.progress.tower?.room ?? 0; }
  /** The floor being fought. */
  get floor(): number { return this.floors + 1; }
  get battle() { return this.g.battle; }
  get hero() { return this.g.player; }

  /** Enter the next floor; a resting place heals and the floor after it follows at once. */
  advance(): void {
    this.rested = false;
    if (this.g.battle && this.g.battle.state !== ACTIVE) this.g.leave();      // the floor just won: its battle is over
    for (let i = 0; i < 3 && !this.g.battle; i++) {
      const out = this.g.enter_room();
      if (out === null) return;
      this.rested = true;
    }
  }
  question(): Question | null { return this.g.next_question(); }
  /** Apply an answer, a skip or a timeout; returns what happened and moves on when the floor is won or the hero falls. */
  play(fn: () => AnswerResult): AnswerResult {
    const r = fn();
    if (r.state === VICTORY) { /* the floor is cleared; the caller shows it and calls next() */ }
    else if (r.state !== ACTIVE) this.over = "dead";
    return r;
  }
  next(): void { this.advance(); }
}
