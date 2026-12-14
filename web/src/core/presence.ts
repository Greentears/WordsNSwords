// Who is online and what they are doing, kept in the Realtime Database for friends only.
//  presence/<uid>   { t: the database's clock, on: "study" | ..., f: floor (tower and duels) }
//  friends/<uid>    { <friendUid>: true }: the people allowed to read my presence (I write it; the rules check it)
// A phone writes its presence about once a minute while the app is open and visible. Someone is online when the last write is
// less than 2.5 minutes old, measured on the database's clock. "Appear offline" means nothing is written at all.
import { SERVER_TIME, rtGet, rtRemove, rtSet } from "./rtdb";
import type { CloudConfig, FetchFn } from "./cloud";

export type Activity = "study" | "review" | "dungeon" | "tower" | "duel" | "other";
export interface Presence { t: number; on: Activity; f: number }
export const ACTIVITIES: Activity[] = ["study", "review", "dungeon", "tower", "duel", "other"];
export const ONLINE_MS = 150000;
export const BEAT_MS = 60000;

export function parsePresence(v: unknown): Presence | null {
  if (!v || typeof v !== "object") return null;
  const { t, on, f } = v as Record<string, unknown>;
  if (typeof t !== "number" || !ACTIVITIES.includes(on as Activity)) return null;
  return { t, on: on as Activity, f: typeof f === "number" && f > 0 ? Math.floor(f) : 0 };
}
export const isOnline = (p: Presence | null, serverNow: number): boolean => !!p && serverNow - p.t < ONLINE_MS;

/** What a friend is doing, as a short English phrase (the app translates it). */
export function activityText(p: Presence): string {
  switch (p.on) {
    case "study": return "Studying cards";
    case "review": return "Reviewing words";
    case "dungeon": return "In the dungeon";
    case "tower": return p.f > 0 ? `In the Endless Tower, floor ${p.f}` : "In the Endless Tower";
    case "duel": return "In a tower duel";
    default: return "Using the app";
  }
}

export const publishFriends = (c: CloudConfig, uid: string, friends: string[], fetchFn: FetchFn = fetch): Promise<boolean> =>
  friends.length ? rtSet(c, `friends/${uid}`, Object.fromEntries(friends.map((f) => [f, true])), fetchFn) : rtRemove(c, `friends/${uid}`, fetchFn);

export const sendPresence = (c: CloudConfig, uid: string, on: Activity, floor = 0, fetchFn: FetchFn = fetch): Promise<boolean> =>
  rtSet(c, `presence/${uid}`, floor > 0 ? { t: SERVER_TIME, on, f: Math.floor(floor) } : { t: SERVER_TIME, on }, fetchFn);

export const clearPresence = (c: CloudConfig, uid: string, fetchFn: FetchFn = fetch): Promise<boolean> => rtRemove(c, `presence/${uid}`, fetchFn);

/** A friend's presence: null when there is none (offline, hidden or not allowed); undefined when the database could not be reached. */
export async function loadPresence(c: CloudConfig, uid: string, fetchFn: FetchFn = fetch): Promise<Presence | null | undefined> {
  const v = await rtGet(c, `presence/${uid}`, fetchFn);
  return v === undefined ? undefined : parsePresence(v);
}

/** How far the database's clock is ahead of this phone's (ms), measured by reading back the presence that was just written. */
export async function clockOffset(c: CloudConfig, uid: string, fetchFn: FetchFn = fetch, now: () => number = Date.now): Promise<number | null> {
  const before = now();
  const p = await loadPresence(c, uid, fetchFn);
  const after = now();
  return p ? p.t - Math.round((before + after) / 2) : null;
}
