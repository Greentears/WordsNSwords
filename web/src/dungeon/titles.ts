import data from "./data.json";
// Honour titles: earned by achievements, one of them is shown under the hero's name.
// The English name and the way to earn it are texts of the interface: they are translated like all the others.

export interface TitleContext {
  level: number;
  stats: Record<string, number>;          // lifetime counters (monsters defeated, ...)
  best_streak: number;                    // the longest daily streak
  completed: (dungeon: string) => boolean;
  tower_best: number;                     // highest floor of the Endless Tower
  pet_level: number;                      // the highest level of any companion
  named: boolean;                         // has named a companion
  companions: number;                     // companions owned
  gifts: number;                          // gifts received from companions
  bestiary: number;                       // monster kinds in the bestiary (beaten at least once)
}

export interface TitleDef {
  key: string; name: string;
  how: string;                            // how to earn it ("{}" is the number to reach)
  need: number;                           // the number to reach (1 for "finish a dungeon")
  have: (c: TitleContext) => number;      // where the player is now
}

export const DEFAULT_TITLE = "novice";

const level = (n: number): Pick<TitleDef, "how" | "need" | "have"> => ({ how: "Reach level {}", need: n, have: (c) => c.level });
const streak = (n: number): Pick<TitleDef, "how" | "need" | "have"> => ({ how: "Keep a daily streak of {} days", need: n, have: (c) => c.best_streak });
const monsters = (n: number): Pick<TitleDef, "how" | "need" | "have"> => ({ how: "Defeat {} monsters", need: n, have: (c) => c.stats.monsters_defeated ?? 0 });
const tower = (n: number): Pick<TitleDef, "how" | "need" | "have"> => ({ how: "Reach floor {} of the Endless Tower", need: n, have: (c) => c.tower_best });
const petLevel = (n: number): Pick<TitleDef, "how" | "need" | "have"> => ({ how: "Raise a companion to level {}", need: n, have: (c) => c.pet_level });
const kinds = (n: number): Pick<TitleDef, "how" | "need" | "have"> => ({ how: "Meet {} kinds of monsters", need: n, have: (c) => c.bestiary });
const dungeon = (key: string, how: string): Pick<TitleDef, "how" | "need" | "have"> => ({ how, need: 1, have: (c) => (c.completed(key) ? 1 : 0) });

export const TITLES: TitleDef[] = [
  { key: DEFAULT_TITLE, name: "Novice", how: "Start your adventure", need: 0, have: () => 0 },
  { key: "squire", name: "Squire", ...level(5) },
  { key: "knight", name: "Knight", ...level(10) },
  { key: "champion", name: "Champion", ...level(20) },
  { key: "steadfast", name: "Steadfast", ...streak(5) },
  { key: "relentless", name: "Relentless", ...streak(10) },
  { key: "unbreakable", name: "Unbreakable", ...streak(20) },
  { key: "eternal_flame", name: "Eternal Flame", ...streak(50) },
  { key: "cellar_cleaner", name: "Cellar Cleaner", ...dungeon("cellar", "Finish The Cellar of Words") },
  { key: "dragonslayer", name: "Dragonslayer", ...dungeon("citadel", "Finish The Frozen Citadel") },
  { key: "deep_diver", name: "Deep Diver", ...dungeon("cathedral", "Finish The Sunken Cathedral") },
  { key: "star_walker", name: "Star Walker", ...dungeon("void_observatory", "Finish The Void Observatory") },
  { key: "monster_hunter", name: "Monster Hunter", ...monsters(50) },
  { key: "monster_slayer", name: "Monster Slayer", ...monsters(250) },
  { key: "naturalist", name: "Naturalist", ...kinds(10) },
  { key: "beast_scholar", name: "Beast Scholar", ...kinds(25) },
  { key: "bestiary_master", name: "Bestiary Master", ...kinds((data.monsters as unknown[]).length) },
  { key: "tower_climber", name: "Tower Climber", ...tower(10) },
  { key: "tower_master", name: "Tower Master", ...tower(30) },
  { key: "pet_friend", name: "Friend of Beasts", ...petLevel(3) },
  { key: "beastmaster", name: "Beastmaster", ...petLevel(5) },
  { key: "name_giver", name: "Name Giver", how: "Give a companion a name", need: 1, have: (c) => (c.named ? 1 : 0) },
  { key: "collector", name: "Companion Collector", how: "Own {} companions", need: 3, have: (c) => c.companions },
  { key: "gift_receiver", name: "Gift Receiver", how: "Receive {} gifts from your companions", need: 10, have: (c) => c.gifts },
];
export const TITLE_BY_KEY: Record<string, TitleDef> = Object.fromEntries(TITLES.map((t) => [t.key, t]));
const isEarned = (t: TitleDef, c: TitleContext): boolean => t.need === 0 || t.have(c) >= t.need;

/** The titles `c` has earned, in the order of TITLES. */
export const earnedTitles = (c: TitleContext): string[] => TITLES.filter((t) => isEarned(t, c)).map((t) => t.key);

export interface TitleState { earned: string[]; selected: string; seen: string[] }   // seen: the titles the player has looked at in the list (the rest get a "new" dot)

/** Titles saved in the game state, cleaned: only known titles, the default one always there, a selected title that is owned. */
export function cleanTitles(data: unknown): TitleState {
  const d = typeof data === "object" && data !== null && !Array.isArray(data) ? (data as Record<string, unknown>) : {};
  const earned = new Set<string>([DEFAULT_TITLE]);
  if (Array.isArray(d.earned)) for (const k of d.earned) if (typeof k === "string" && Object.hasOwn(TITLE_BY_KEY, k)) earned.add(k);
  const selected = typeof d.selected === "string" && earned.has(d.selected) ? d.selected : DEFAULT_TITLE;
  const seen = new Set<string>([DEFAULT_TITLE]);
  if (Array.isArray(d.seen)) for (const k of d.seen) if (typeof k === "string" && earned.has(k)) seen.add(k);
  return { earned: TITLES.map((t) => t.key).filter((k) => earned.has(k)), selected, seen: TITLES.map((t) => t.key).filter((k) => seen.has(k)) };
}
