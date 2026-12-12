// Statistics and the dungeon save follow the name too (see core/cloud.ts).
//  * Statistics are counters that every device adds to. Each device keeps its own part online (a map device id ->
//    counters); what you see is the sum of all devices, so nothing is lost when two devices are used in turn.
//  * The dungeon save is one game: the newer save wins (play on one device at a time).
import { stable } from "./stable";

export type Counters = { sessions: number; cards_reviewed: number; known: number; unknown: number };
export const COUNTER_KEYS = ["sessions", "cards_reviewed", "known", "unknown"] as const;
export type StatsMap = Record<string, Counters>;

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);
export const counters = (v: unknown): Counters => {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  return { sessions: num(o.sessions), cards_reviewed: num(o.cards_reviewed), known: num(o.known), unknown: num(o.unknown) };
};
export const addCounters = (a: Counters, b: Counters): Counters => counters(Object.fromEntries(COUNTER_KEYS.map((k) => [k, a[k] + b[k]])));
/** a - b, never below 0. */
export const subCounters = (a: Counters, b: Counters): Counters => counters(Object.fromEntries(COUNTER_KEYS.map((k) => [k, a[k] - b[k]])));

export function cleanStatsMap(v: unknown): StatsMap {
  const out: StatsMap = {};
  if (v && typeof v === "object" && !Array.isArray(v)) for (const [id, c] of Object.entries(v)) if (c && typeof c === "object") out[id] = counters(c);
  return out;
}
export const sameStatsMap = (a: StatsMap, b: StatsMap): boolean => stable(a) === stable(b);

/** The counters of every device except `myId`, added up. */
export function sumOthers(map: StatsMap, myId: string): Counters {
  return Object.entries(map).filter(([id]) => id !== myId).reduce((sum, [, c]) => addCounters(sum, c), counters({}));
}

export interface DungeonDoc { t: number; hero: string | null; save: unknown /* null = started over */ }

export function cleanDungeon(v: unknown): DungeonDoc | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  if (typeof o.t !== "number" || !("save" in o) || (o.save !== null && typeof o.save !== "object")) return null;
  return { t: o.t, hero: typeof o.hero === "string" ? o.hero : null, save: o.save };
}

/** The newer of two saves (same on every device when both have the same time: the smaller text). */
export function newerDungeon(a: DungeonDoc | null, b: DungeonDoc | null): DungeonDoc | null {
  if (!a || !b) return a ?? b;
  if (a.t !== b.t) return a.t > b.t ? a : b;
  return stable(a) <= stable(b) ? a : b;
}
export const sameDungeon = (a: DungeonDoc | null, b: DungeonDoc | null): boolean => (a === null || b === null ? a === b : stable(a) === stable(b));
