// How many words each dungeon asks for: 20 for the first story dungeon, 10 more for each one after it,
// 50 for the Endless Tower. The daily challenge and the Review Guru need only the 20 that open the Dungeon tab.
import type { DungeonStatus } from "../dungeon/manager";

export const BASE_WORDS = 20;
export const STEP_WORDS = 10;
export const TOWER_WORDS = 50;

/** The words a dungeon asks for, going by its place among the story dungeons of this list. */
export function wordsNeeded(list: Pick<DungeonStatus, "key" | "kind" | "endless">[], key: string): number {
  const story = list.filter((d) => d.kind === "story").map((d) => d.key);
  const i = story.indexOf(key);
  if (i >= 0) return BASE_WORDS + STEP_WORDS * i;
  return list.find((d) => d.key === key)?.endless ? TOWER_WORDS : BASE_WORDS;
}

export type GatedStatus = DungeonStatus & { words_needed: number; words_short: boolean; level_short: boolean };

/** The dungeon list with the word requirement added: a dungeon you have too few words for is locked, with the reason. */
export function withWordGate(list: DungeonStatus[], have: number, playerLevel: number): GatedStatus[] {
  return list.map((d): GatedStatus => {
    const need = wordsNeeded(list, d.key), short = have < need, levelShort = playerLevel < d.min_level;
    return { ...d, words_needed: need, words_short: short, level_short: levelShort,
      locked: d.locked || short,
      unavailable: !d.locked && short ? `Needs ${need} words, you have ${have}.` : d.unavailable };
  });
}
