// The online side of a tower duel (Realtime Database; rules: database.rules.json).
//  inbox/<toUid>/<fromUid>   { id, name, mode, t }: an invitation waiting for its receiver
//  duels/<fromUid>__<toUid>  { a, b, aName, bName, mode, state, created, p: { <uid>: { floor, t, done } } }
// The inviter writes the duel and the invitation; the guest answers by setting state to "go" or "declined"; each player writes only his own floor.
import { SERVER_TIME, rtGet, rtRemove, rtSet } from "./rtdb";
import type { CloudConfig, FetchFn } from "./cloud";
import type { DuelMode } from "../dungeon/duel";

export interface Player { uid: string; name: string }
export type DuelState = "invited" | "go" | "declined";
export interface Floor { floor: number; t: number; done: boolean }
export interface DuelNode { id: string; a: string; b: string; aName: string; bName: string; mode: DuelMode; state: DuelState; created: number; p: Record<string, Floor> }
export interface Invite { id: string; from: string; name: string; mode: DuelMode; t: number }

export const INVITE_MS = 180000;          // an invitation nobody answers fades after 3 minutes
export const duelId = (from: string, to: string): string => `${from}__${to}`;

const isMode = (v: unknown): v is DuelMode => v === "standard" || v === "own";
export function parseDuel(id: string, v: unknown): DuelNode | null {
  if (!v || typeof v !== "object") return null;
  const d = v as Record<string, unknown>;
  if (typeof d.a !== "string" || typeof d.b !== "string" || typeof d.aName !== "string" || typeof d.bName !== "string" || !isMode(d.mode)) return null;
  if (d.state !== "invited" && d.state !== "go" && d.state !== "declined") return null;
  const p: Record<string, Floor> = {};
  for (const [uid, f] of Object.entries((d.p && typeof d.p === "object" ? d.p : {}) as Record<string, unknown>)) {
    const x = f as Record<string, unknown>;
    if (x && typeof x.floor === "number" && typeof x.t === "number") p[uid] = { floor: Math.max(0, Math.floor(x.floor)), t: x.t, done: x.done === true };
  }
  return { id, a: d.a, b: d.b, aName: d.aName, bName: d.bName, mode: d.mode, state: d.state, created: typeof d.created === "number" ? d.created : 0, p };
}
export function parseInbox(v: unknown): Invite[] {
  if (!v || typeof v !== "object") return [];
  const out: Invite[] = [];
  for (const [from, x] of Object.entries(v as Record<string, unknown>)) {
    const i = x as Record<string, unknown>;
    if (i && typeof i.id === "string" && typeof i.name === "string" && isMode(i.mode) && typeof i.t === "number") out.push({ id: i.id, from, name: i.name, mode: i.mode, t: i.t });
  }
  return out;
}

/** Invite a friend. "busy": a duel with this friend is already going on. */
export async function sendInvite(c: CloudConfig, me: Player, friend: Player, mode: DuelMode, serverNow: number, fetchFn: FetchFn = fetch): Promise<"ok" | "busy" | "error"> {
  const id = duelId(me.uid, friend.uid);
  const old = await rtGet(c, `duels/${id}`, fetchFn);
  if (old === undefined) return "error";
  const prev = parseDuel(id, old);
  if (prev) {
    const age = serverNow - prev.created;
    if ((prev.state === "invited" && age < INVITE_MS) || (prev.state === "go" && age < 20 * 60000)) return "busy";
    await rtRemove(c, `duels/${id}`, fetchFn);      // left over from an old duel
  }
  const ok = await rtSet(c, `duels/${id}`, { a: me.uid, b: friend.uid, aName: me.name.slice(0, 40), bName: friend.name.slice(0, 40), mode, state: "invited", created: SERVER_TIME }, fetchFn);
  if (!ok) return "error";
  if (!(await rtSet(c, `inbox/${friend.uid}/${me.uid}`, { id, name: me.name.slice(0, 40), mode, t: SERVER_TIME }, fetchFn))) { await rtRemove(c, `duels/${id}`, fetchFn); return "error"; }
  return "ok";
}
/** The inviter changes his mind (or nobody answered). */
export async function cancelInvite(c: CloudConfig, me: Player, friendUid: string, fetchFn: FetchFn = fetch): Promise<void> {
  await rtRemove(c, `duels/${duelId(me.uid, friendUid)}`, fetchFn);
  await rtRemove(c, `inbox/${friendUid}/${me.uid}`, fetchFn);
}
/** The guest answers. */
export async function answerInvite(c: CloudConfig, me: Player, inv: Invite, accept: boolean, fetchFn: FetchFn = fetch): Promise<boolean> {
  const ok = await rtSet(c, `duels/${inv.id}/state`, accept ? "go" : "declined", fetchFn);
  await rtRemove(c, `inbox/${me.uid}/${inv.from}`, fetchFn);
  return ok;
}
export const loadInbox = async (c: CloudConfig, uid: string, fetchFn: FetchFn = fetch): Promise<Invite[] | undefined> => {
  const v = await rtGet(c, `inbox/${uid}`, fetchFn);
  return v === undefined ? undefined : parseInbox(v);
};
/** Say where I am: my floor, and whether I am finished. */
export const reportFloor = (c: CloudConfig, id: string, uid: string, floor: number, done: boolean, fetchFn: FetchFn = fetch): Promise<boolean> =>
  rtSet(c, `duels/${id}/p/${uid}`, done ? { floor, t: SERVER_TIME, done: true } : { floor, t: SERVER_TIME }, fetchFn);
export const removeDuel = (c: CloudConfig, id: string, fetchFn: FetchFn = fetch): Promise<boolean> => rtRemove(c, `duels/${id}`, fetchFn);

export type Verdict = "win" | "lose" | "draw";
export const verdict = (mine: number, theirs: number): Verdict => (mine > theirs ? "win" : mine < theirs ? "lose" : "draw");
/** Has this player stopped playing: finished, or silent for too long (his phone was closed)? */
export const finished = (f: Floor | undefined, serverNow: number, leftMs: number): boolean => !!f && (f.done || serverNow - f.t > leftMs);
