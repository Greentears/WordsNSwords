// The List Boss (the web app only): one long fight against a boss who asks every word of a word list the player
// chooses, for revising (a test, a unit). It has no loot, no coins and no XP, so it cannot be farmed.
import { MONSTER, makeRoom, type Dungeon } from "./models";

export const LIST_BOSS_KEY = "list_boss";
export const LIST_BOSS_MIN = 3;       // a list needs this many cards to be a fight
export const LIST_BOSS_MAX = 60;      // one fight asks at most this many words (a longer list gives a different 60 each time)

export const LIST_BOSS: Dungeon = {
  key: LIST_BOSS_KEY, name: "The List Boss",
  description: "One long fight against a boss who asks every word of a word list you choose. A right answer wears him down; a word you miss comes back soon. No coins, XP or loot: it is for revising. At the end you see the words you failed.",
  rooms: [makeRoom({ kind: MONSTER, title: "The Examiner's Hall", monster: "review_guru" })],
  min_level: 1, requires: null, complete_xp: 0, complete_coins: 0, kind: "listboss",
  reward_scale: 0, hp_scale: 1, damage_scale: 1, room_factory: null,
};

/** Dungeons whose fight is about revising chosen words: the missed words are listed at the end, nothing is dropped. */
export const isRevisionKind = (kind: string): boolean => kind === "review" || kind === "listboss";
