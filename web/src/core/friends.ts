// Friends. Everything is stored in four collections (rules: firestore.rules and firestore.strict.rules):
//  * `friends/<ownerUid>__<otherUid>`: "owner wants to be friends with other". Each person owns one half. When both halves exist
//    the two are friends; when only the other person's half exists, it is a request waiting for an answer.
//  * `social/<uid>`: the card friends see: name, level, title, the hero's look, the companion, what is being learned, last seen.
//    Only the owner and the accepted friends can read it.
//  * `blocks/<ownerUid>__<otherUid>`: the owner blocked the other: no requests from them any more.
//  * `challenges/<fromUid>__<toUid>`: one card (the AI's answer for one word) a player sends to a friend; one pending per pair.
//  * `userreports/<uid>__<time>`: "report this player"; create-only, read in the Firebase console.
// Nobody can list people or search them: you find a friend by typing their exact name.
import { deleteDoc, getDoc, putDoc, queryDocs, type CloudConfig, type FetchFn } from "./cloud";
import { rtGet, rtRemove, rtdbOn } from "./rtdb";
export interface Me { uid: string; slug: string; name: string }
export interface Card {
  name: string; level: number; title: string;
  hero: "m" | "f" | "";        // the hero picture
  weapon: boolean; armor: boolean;   // worn (the picture changes)
  pet: string;                 // key of the companion, "" for none
  learning: string;            // deck id: "nl-fr"
  lvl: string;                 // CEFR level they chose ("A2"), "" when none
  seen: string;                // ISO time of the last visit; "" when the player appears offline
}
export interface Link { id: string; uid: string; slug: string; name: string }
export interface Links { friends: Link[]; incoming: Link[]; outgoing: Link[] }

export const ONLINE_MINUTES = 5;
const half = (a: string, b: string) => `${a}__${b}`;

export function cardFields(c: Card): Record<string, string> {
  return { name: c.name.slice(0, 60), level: String(Math.max(1, Math.floor(c.level))), title: c.title.slice(0, 60), hero: c.hero, weapon: c.weapon ? "1" : "0", armor: c.armor ? "1" : "0",
    pet: c.pet.slice(0, 40), learning: c.learning.slice(0, 20), lvl: c.lvl.slice(0, 3), seen: c.seen.slice(0, 40) };
}
export function parseCard(f: Record<string, string>): Card {
  return { name: f.name ?? "", level: Math.max(1, Number(f.level) || 1), title: f.title ?? "", hero: f.hero === "m" || f.hero === "f" ? f.hero : "", weapon: f.weapon === "1", armor: f.armor === "1",
    pet: f.pet ?? "", learning: f.learning ?? "", lvl: f.lvl ?? "", seen: f.seen ?? "" };
}

/** "online" within 5 minutes of the last visit; "hidden" when the player appears offline; otherwise how long ago. */
export function lastSeen(card: Card, now: number = Date.now()): { state: "online" | "hidden" | "ago"; minutes: number } {
  const t = Date.parse(card.seen);
  if (!card.seen || Number.isNaN(t)) return { state: "hidden", minutes: 0 };
  const minutes = Math.max(0, Math.floor((now - t) / 60000));
  return { state: minutes < ONLINE_MINUTES ? "online" : "ago", minutes };
}
/** "3 min", "5 h", "2 days" for a number of minutes. */
export function agoText(minutes: number): { n: number; unit: "min" | "h" | "days" } {
  if (minutes < 60) return { n: Math.max(1, minutes), unit: "min" };
  if (minutes < 60 * 48) return { n: Math.floor(minutes / 60), unit: "h" };
  return { n: Math.floor(minutes / 1440), unit: "days" };
}

/** Put the card where friends can read it. */
export const publishCard = (c: CloudConfig, uid: string, card: Card, fetchFn: FetchFn = fetch): Promise<boolean> => putDoc(c, "social", uid, cardFields(card), fetchFn);
/** The card of a friend: null when there is none (yet), "error" when it is refused (not friends) or could not be reached. */
export async function loadCard(c: CloudConfig, uid: string, fetchFn: FetchFn = fetch): Promise<Card | null | "error"> {
  const f = await getDoc(c, "social", uid, fetchFn);
  return f === null || f === "error" ? f : parseCard(f);
}

const toLink = (otherUid: string, f: Record<string, string>, who: "owner" | "other"): Link =>
  who === "owner" ? { id: "", uid: f.owner, slug: f.slug, name: f.name } : { id: "", uid: otherUid, slug: f.otherSlug, name: f.otherName };

/** Friends, requests to answer and requests you sent. null when it could not be reached. */
export async function loadLinks(c: CloudConfig, me: Me, fetchFn: FetchFn = fetch): Promise<Links | null> {
  const mine = await queryDocs(c, "friends", "owner", me.uid, fetchFn);       // my halves
  const theirs = await queryDocs(c, "friends", "other", me.uid, fetchFn);     // their halves, pointing at me
  if (!mine || !theirs) return null;
  const mineTo = new Map(mine.map((d) => [d.fields.other, d]));
  const theirsFrom = new Map(theirs.map((d) => [d.fields.owner, d]));
  const out: Links = { friends: [], incoming: [], outgoing: [] };
  for (const [other, d] of mineTo) {
    const link = { ...toLink(other, d.fields, "other"), id: d.id };
    (theirsFrom.has(other) ? out.friends : out.outgoing).push(link);
  }
  for (const [owner, d] of theirsFrom) if (!mineTo.has(owner)) out.incoming.push({ ...toLink(owner, d.fields, "owner"), id: d.id });
  const byName = (a: Link, b: Link) => a.name.localeCompare(b.name);
  out.friends.sort(byName); out.incoming.sort(byName); out.outgoing.sort(byName);
  return out;
}

export type RequestResult = "ok" | "unknown" | "self" | "blocked" | "exists" | "error";
const slugOf = (name: string): string => name.trim().toLowerCase();

/** Ask the player called `name` to be friends. */
export async function sendRequest(c: CloudConfig, me: Me, name: string, fetchFn: FetchFn = fetch): Promise<RequestResult> {
  const slug = slugOf(name);
  if (!slug) return "unknown";
  if (slug === me.slug) return "self";
  const target = await getDoc(c, "names", slug, fetchFn);
  if (target === "error") return "error";
  if (!target || !target.uid) return "unknown";
  if (target.uid === me.uid) return "self";
  const existing = await getDoc(c, "friends", half(me.uid, target.uid), fetchFn);
  if (existing === "error") return "error";
  if (existing) return "exists";
  const ok = await putDoc(c, "friends", half(me.uid, target.uid), { owner: me.uid, other: target.uid, slug: me.slug, name: me.name, otherSlug: slug, otherName: target.name || name.trim(), created: new Date().toISOString() }, fetchFn);
  return ok ? "ok" : "blocked";     // the rules refuse a request to someone who blocked you; the app does not say which
}
/** Say yes to a request: my half toward them. */
export function acceptRequest(c: CloudConfig, me: Me, from: Link, fetchFn: FetchFn = fetch): Promise<boolean> {
  return putDoc(c, "friends", half(me.uid, from.uid), { owner: me.uid, other: from.uid, slug: me.slug, name: me.name, otherSlug: from.slug, otherName: from.name, created: new Date().toISOString() }, fetchFn);
}
/** Say no, cancel a request you sent, or stop being friends: both halves go (a half pointing at me can be deleted by me). */
export async function removeLink(c: CloudConfig, me: Me, other: Link, fetchFn: FetchFn = fetch): Promise<boolean> {
  const a = await deleteDoc(c, "friends", half(me.uid, other.uid), fetchFn);
  const b = await deleteDoc(c, "friends", half(other.uid, me.uid), fetchFn);
  return a && b;
}
/** Block: they cannot send requests any more, and the friendship (if any) ends. */
export async function blockPlayer(c: CloudConfig, me: Me, other: Link, fetchFn: FetchFn = fetch): Promise<boolean> {
  const ok = await putDoc(c, "blocks", half(me.uid, other.uid), { owner: me.uid, other: other.uid, name: other.name, created: new Date().toISOString() }, fetchFn);
  return ok && (await removeLink(c, me, other, fetchFn));
}
export const unblockPlayer = (c: CloudConfig, me: Me, otherUid: string, fetchFn: FetchFn = fetch): Promise<boolean> => deleteDoc(c, "blocks", half(me.uid, otherUid), fetchFn);
export async function loadBlocks(c: CloudConfig, me: Me, fetchFn: FetchFn = fetch): Promise<{ uid: string; name: string }[] | null> {
  const rows = await queryDocs(c, "blocks", "owner", me.uid, fetchFn);
  return rows ? rows.map((r) => ({ uid: r.fields.other, name: r.fields.name })) : null;
}

export const REPORT_REASONS = ["name", "behaviour", "other"] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];
/** "Report this player". The owner reads these in the Firebase console. */
export function reportPlayer(c: CloudConfig, me: Me, other: Link, reason: ReportReason, note: string, fetchFn: FetchFn = fetch): Promise<boolean> {
  return putDoc(c, "userreports", `${me.uid}__${Date.now()}`, { uid: me.uid, target: other.uid, targetName: other.name.slice(0, 60), reason, note: note.slice(0, 300), created: new Date().toISOString() }, fetchFn);
}

/**
 * "Delete my account": the card, my halves of friendships, the halves that point at me, my blocks, my word challenges and my live data. Best effort: when the friends
 * rules are not published yet (or a query fails) there is nothing to erase here and the deletion of the account goes on.
 */
export async function deleteFriendData(c: CloudConfig, uid: string, fetchFn: FetchFn = fetch): Promise<void> {
  const mine = (await queryDocs(c, "friends", "owner", uid, fetchFn)) ?? [];
  const theirs = (await queryDocs(c, "friends", "other", uid, fetchFn)) ?? [];
  const blocks = (await queryDocs(c, "blocks", "owner", uid, fetchFn)) ?? [];
  for (const d of [...mine, ...theirs]) await deleteDoc(c, "friends", d.id, fetchFn);
  for (const d of blocks) await deleteDoc(c, "blocks", d.id, fetchFn);
  const sent = (await queryDocs(c, "challenges", "from", uid, fetchFn)) ?? [], got = (await queryDocs(c, "challenges", "to", uid, fetchFn)) ?? [];
  for (const d of [...sent, ...got]) await deleteDoc(c, "challenges", d.id, fetchFn);
  await deleteDoc(c, "social", uid, fetchFn);
  // the live part (Realtime Database): who is online, the list of friends allowed to see it, and duel invitations waiting for me
  if (rtdbOn(c)) {
    await rtRemove(c, `presence/${uid}`, fetchFn);
    await rtRemove(c, `friends/${uid}`, fetchFn);
    const inbox = await rtGet(c, `inbox/${uid}`, fetchFn);
    if (inbox && typeof inbox === "object") for (const from of Object.keys(inbox)) await rtRemove(c, `inbox/${uid}/${from}`, fetchFn);
  }
}

// ---------------------------------------------------------------- word challenges
export const CHALLENGE_MAX = 8000;
export interface Challenge { id: string; fromUid: string; fromName: string; deck: string; data: string }
const challengeId = (from: string, to: string) => `${from}__${to}`;

/** true when I already have a challenge waiting for this friend (only one at a time); "error" when it could not be checked. */
export async function pendingChallenge(c: CloudConfig, me: Me, to: Link, fetchFn: FetchFn = fetch): Promise<boolean | "error"> {
  const d = await getDoc(c, "challenges", challengeId(me.uid, to.uid), fetchFn);
  return d === "error" ? "error" : d !== null;
}
export type SendResult = "ok" | "pending" | "too-big" | "error";
/** Send one card (`data`: the AI's answer for a single word, as text) to a friend, for their deck. */
export async function sendChallenge(c: CloudConfig, me: Me, to: Link, deck: string, data: string, fetchFn: FetchFn = fetch): Promise<SendResult> {
  if (data.length > CHALLENGE_MAX) return "too-big";
  const waiting = await pendingChallenge(c, me, to, fetchFn);
  if (waiting === "error") return "error";
  if (waiting) return "pending";
  return (await putDoc(c, "challenges", challengeId(me.uid, to.uid), { from: me.uid, to: to.uid, fromName: me.name, deck, data, created: new Date().toISOString() }, fetchFn)) ? "ok" : "error";
}
/** The challenges waiting for me. null when it could not be reached. */
export async function loadChallenges(c: CloudConfig, me: Me, fetchFn: FetchFn = fetch): Promise<Challenge[] | null> {
  const rows = await queryDocs(c, "challenges", "to", me.uid, fetchFn);
  return rows ? rows.map((r) => ({ id: r.id, fromUid: r.fields.from, fromName: r.fields.fromName, deck: r.fields.deck, data: r.fields.data })).sort((a, b) => a.id.localeCompare(b.id)) : null;
}
/** Answer a challenge (accepted, declined) or cancel one I sent: it goes away, which frees the slot. */
export const closeChallenge = (c: CloudConfig, id: string, fetchFn: FetchFn = fetch): Promise<boolean> => deleteDoc(c, "challenges", id, fetchFn);
export const challengeIdFor = challengeId;
