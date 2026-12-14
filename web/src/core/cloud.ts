// Words added on a phone, deleted / edited cards and progress are kept online (Firebase Firestore, plain REST calls) so
// they follow the name to any device. Off until public/firebase-config.json has a projectId and an apiKey (the web API
// key of a Firebase project is not a secret; what protects the data are the Firestore rules, see README).
//
// Layout in the collection `additions`:
//   <slug>__<deck>            the list: parts (ids of the parts), ops, progress, stats, dungeon, updated
//   <slug>__<deck>__p<hash>   one part = one checked AI answer (immutable: its id is a hash of its content)
// A phone downloads only the parts it does not have yet, so a name can grow without any document getting too big.
import type { Json } from "./newwords";
import { stable } from "./stable";
import { cleanDungeon, cleanStatsMap, newerDungeon, sameDungeon, sameStatsMap, type DungeonDoc, type StatsMap } from "./extras";
import { compactOps, sameOps, unionOps, cleanOps, type Op } from "./ops";
import { cleanProgress, mergeProgress, sameProgress, type Progress } from "./progress";

/** `googleClientId` (optional): the OAuth web client of the Firebase project's Google sign-in; without it there is no Google button. */
export interface CloudConfig { projectId: string; apiKey: string; googleClientId?: string; databaseURL?: string }
export type FetchFn = (url: string, init?: RequestInit) => Promise<Response>;

export function parseConfig(data: unknown): CloudConfig | null {
  if (!data || typeof data !== "object") return null;
  const { projectId, apiKey, googleClientId, databaseURL } = data as Record<string, unknown>;
  if (!(typeof projectId === "string" && projectId.trim() && typeof apiKey === "string" && apiKey.trim())) return null;
  const out: CloudConfig = { projectId: projectId.trim(), apiKey: apiKey.trim() };
  if (typeof googleClientId === "string" && googleClientId.trim()) out.googleClientId = googleClientId.trim();
  // The Realtime Database (live presence and tower duels). The sign-in token is sent to this address, so only Firebase hosts are accepted.
  if (typeof databaseURL === "string") {
    const u = databaseURL.trim().replace(/\/+$/, "");
    if (/^https:\/\/[a-z0-9-]+(\.[a-z0-9-]+)*\.(firebasedatabase\.app|firebaseio\.com)$/.test(u)) out.databaseURL = u;
  }
  return out;
}

export async function loadConfig(fetchFn: FetchFn = fetch): Promise<CloudConfig | null> {
  try { const res = await fetchFn("firebase-config.json", { cache: "no-cache" }); return res.ok ? parseConfig(await res.json()) : null; } catch { return null; }
}

/** The list of a name and language: additions/<slug>__<deck>. */
export const docId = (slug: string, deck: string): string => `${slug}__${deck}`;

export { stable };

/** 53-bit hash of a text (cyrb53), as 14 hex characters. */
export function hashText(s: string): string {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(14, "0");
}

export const partId = (addition: Json): string => hashText(stable(addition));
const partDoc = (id: string, part: string) => `${id}__p${part}`;

/** Who is signed in (set by the app): requests carry the token, and what is written is stamped with the uid. */
export interface CloudAuth { uid: string; token(): Promise<string | null> }
let auth: CloudAuth | null = null;
export const setCloudAuth = (a: CloudAuth | null): void => { auth = a; };
export const cloudUid = (): string | null => auth?.uid ?? null;
/** A fresh sign-in token (null when nobody is signed in). */
export const cloudToken = async (): Promise<string | null> => (auth ? auth.token() : null);

const url = (c: CloudConfig, doc: string, extra = "", collection = "additions") =>
  `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(c.projectId)}/databases/(default)/documents/${collection}/${encodeURIComponent(doc)}?key=${encodeURIComponent(c.apiKey)}${extra}`;

/** A request to Firestore, with the signed-in token when there is one. */
async function call(fetchFn: FetchFn, u: string, init: RequestInit = {}): Promise<Response> {
  const token = auth ? await auth.token() : null;
  return fetchFn(u, token ? { ...init, headers: { ...(init.headers as Record<string, string> | undefined), authorization: `Bearer ${token}` } } : init);
}

const parseJson = (v: unknown): unknown => { try { return typeof v === "string" ? JSON.parse(v) : undefined; } catch { return undefined; } };
const list = (v: unknown): unknown[] => { const x = parseJson(v); return Array.isArray(x) ? x : []; };

export interface Manifest { parts: string[]; legacy: Json[]; ops: Op[]; progress: Progress; stats: StatsMap; dungeon: DungeonDoc | null }

/** The list of a name; empty when there is nothing yet; null when it could not be reached. */
export async function loadManifest(c: CloudConfig, id: string, fetchFn: FetchFn = fetch): Promise<Manifest | null> {
  try {
    const res = await call(fetchFn, url(c, id));
    if (res.status === 404) return { parts: [], legacy: [], ops: [], progress: {}, stats: {}, dungeon: null };
    if (!res.ok) return null;
    const f = (await res.json())?.fields;
    return {
      parts: list(f?.parts?.stringValue).filter((p): p is string => typeof p === "string"),
      // versions before 1.15 kept every answer in one text field
      legacy: list(f?.data?.stringValue).filter((x) => x && typeof x === "object") as Json[],
      ops: cleanOps(list(f?.ops?.stringValue)),
      progress: cleanProgress(parseJson(f?.progress?.stringValue)),
      stats: cleanStatsMap(parseJson(f?.stats?.stringValue)),
      dungeon: cleanDungeon(parseJson(f?.dungeon?.stringValue)),
    };
  } catch { return null; }
}

/** One part: the answer, or null when it could not be read. */
export async function loadPart(c: CloudConfig, id: string, part: string, fetchFn: FetchFn = fetch): Promise<Json | null> {
  try {
    const res = await call(fetchFn, url(c, partDoc(id, part)));
    if (!res.ok) return null;
    const x = parseJson((await res.json())?.fields?.data?.stringValue);
    return x && typeof x === "object" && !Array.isArray(x) ? (x as Json) : null;
  } catch { return null; }
}

async function patch(c: CloudConfig, doc: string, fields: Record<string, string>, fetchFn: FetchFn, collection = "additions"): Promise<boolean> {
  // what a signed-in account writes in `additions` is stamped with its uid (that is how a name is owned)
  const all: Record<string, string> = collection === "additions" && auth ? { ...fields, owner: auth.uid } : fields;
  const names = collection === "additions" ? [...Object.keys(all), "updated"] : Object.keys(all);
  const mask = names.map((k) => `&updateMask.fieldPaths=${k}`).join("");
  const body = Object.entries(collection === "additions" ? { ...all, updated: new Date().toISOString() } : all);
  try {
    const res = await call(fetchFn, url(c, doc, mask, collection), {
      method: "PATCH", headers: { "content-type": "application/json" },
      body: JSON.stringify({ fields: Object.fromEntries(body.map(([k, v]) => [k, { stringValue: v }])) }),
    });
    return res.ok;
  } catch { return false; }
}

/** One text-only document of another collection (`names`, `profiles`): its fields, null when there is none, "error" when it could not be read. */
export async function getDoc(c: CloudConfig, collection: string, id: string, fetchFn: FetchFn = fetch): Promise<Record<string, string> | null | "error"> {
  try {
    const res = await call(fetchFn, url(c, id, "", collection));
    if (res.status === 404) return null;
    if (!res.ok) return "error";
    const f = (await res.json())?.fields ?? {};
    return Object.fromEntries(Object.entries(f).map(([k, v]) => [k, (v as { stringValue?: string })?.stringValue ?? ""]));
  } catch { return "error"; }
}
/** Create / replace the fields of a document of another collection. false when it was refused or could not be reached. */
export const putDoc = (c: CloudConfig, collection: string, id: string, fields: Record<string, string>, fetchFn: FetchFn = fetch): Promise<boolean> => patch(c, id, fields, fetchFn, collection);

/** The documents of a collection whose text field `field` equals `value` (a query; the rules decide what the account may see). null when it could not be reached or was refused. */
export async function queryDocs(c: CloudConfig, collection: string, field: string, value: string, fetchFn: FetchFn = fetch): Promise<{ id: string; fields: Record<string, string> }[] | null> {
  try {
    const res = await call(fetchFn, `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(c.projectId)}/databases/(default)/documents:runQuery?key=${encodeURIComponent(c.apiKey)}`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ structuredQuery: { from: [{ collectionId: collection }], where: { fieldFilter: { field: { fieldPath: field }, op: "EQUAL", value: { stringValue: value } } }, limit: 200 } }),
    });
    if (!res.ok) return null;
    const rows = (await res.json()) as { document?: { name: string; fields?: Record<string, { stringValue?: string }> } }[];
    return rows.filter((r) => r.document).map((r) => ({
      id: decodeURIComponent(r.document!.name.split("/").pop() ?? ""),
      fields: Object.fromEntries(Object.entries(r.document!.fields ?? {}).map(([k, v]) => [k, v?.stringValue ?? ""])),
    }));
  } catch { return null; }
}

/** Delete one document of any collection. true when it is gone (a document that was never there counts), false when it was refused or could not be reached. */
export async function deleteDoc(c: CloudConfig, collection: string, id: string, fetchFn: FetchFn = fetch): Promise<boolean> {
  try {
    const res = await call(fetchFn, url(c, id, "", collection), { method: "DELETE" });
    if (res.ok || res.status === 404) return true;
    return (await call(fetchFn, url(c, id, "", collection))).status === 404;   // refused because there was nothing to delete (the rules cannot see an owner there)
  } catch { return false; }
}

/** Delete every online document of a name: the parts first, then the list of each of these decks (so a failed try can simply be repeated). */
export async function deleteNameDocs(c: CloudConfig, slug: string, decks: string[], fetchFn: FetchFn = fetch): Promise<boolean> {
  for (const deck of decks) {
    const id = docId(slug, deck);
    const m = await loadManifest(c, id, fetchFn);
    if (!m) return false;
    for (const p of m.parts) if (!(await deleteDoc(c, "additions", partDoc(id, p), fetchFn))) return false;
    if (!(await deleteDoc(c, "additions", id, fetchFn))) return false;
  }
  return true;
}

/** Stamp the documents of a name (the list and its parts, for these decks) with the signed-in uid: "this name is mine". */
export async function claimDocs(c: CloudConfig, slug: string, decks: string[], fetchFn: FetchFn = fetch): Promise<boolean> {
  let ok = true;
  for (const deck of decks) {
    const id = docId(slug, deck);
    const m = await loadManifest(c, id, fetchFn);
    if (!m) { ok = false; continue; }
    if (!(m.parts.length || m.legacy.length || m.ops.length || m.dungeon || Object.keys(m.progress).length || Object.keys(m.stats).length)) continue;   // nothing there
    const done = await Promise.all([id, ...m.parts.map((p) => partDoc(id, p))].map((d) => patch(c, d, {}, fetchFn)));
    ok = ok && done.every(Boolean);
  }
  return ok;
}

/** Both lists as one, without doubles; the online ones come first. Additions are only ever appended, so this loses nothing. */
export function unionAdditions(online: Json[], local: Json[]): Json[] {
  const seen = new Set<string>(), out: Json[] = [];
  for (const a of [...online, ...local]) { const k = stable(a); if (!seen.has(k)) { seen.add(k); out.push(a); } }
  return out;
}

/** `stats`: only this device's counters when sending, every device's when received. `dungeon`: the save, or null. */
export interface SyncData { additions: Json[]; ops: Op[]; progress: Progress; stats: StatsMap; dungeon: DungeonDoc | null }
export interface SyncResult {
  /** Everything, online and on this phone put together. */
  data: SyncData;
  /** True when this phone was missing something (so the screens must be refreshed). */
  changed: boolean;
  /** False when something could not be sent (it is tried again later). */
  saved: boolean;
}

/**
 * Make the online copy and this phone the same: download what is only online, send what is only here.
 * Returns null when the online copy could not be read completely (nothing is changed then).
 */
export async function syncOnline(c: CloudConfig, id: string, local: SyncData, fetchFn: FetchFn = fetch): Promise<SyncResult | null> {
  const m = await loadManifest(c, id, fetchFn);
  if (!m) return null;
  const mine = new Map(local.additions.map((a) => [partId(a), a]));
  const online = new Map<string, Json>();
  const missing = m.parts.filter((p) => !mine.has(p));
  const fetched = await Promise.all(missing.map((p) => loadPart(c, id, p, fetchFn)));
  if (fetched.some((x) => !x)) return null;
  missing.forEach((p, i) => online.set(p, fetched[i]!));
  for (const p of m.parts) { const a = mine.get(p) ?? online.get(p); if (a) online.set(p, a); }
  const onlineList = [...m.legacy, ...m.parts.map((p) => online.get(p)!)];

  const additions = unionAdditions(onlineList, local.additions);
  const ops = compactOps(unionOps(m.ops, local.ops));
  const progress = mergeProgress(m.progress, local.progress);
  const stats: StatsMap = { ...m.stats, ...local.stats };
  const dungeon = newerDungeon(m.dungeon, local.dungeon);
  const changed = additions.length > local.additions.length || !sameOps(ops, local.ops) || !sameProgress(progress, local.progress)
    || !sameStatsMap(stats, local.stats) || !sameDungeon(dungeon, local.dungeon);

  // send: the parts that are not online yet, then the list
  const have = new Set(m.parts);
  const toSend = additions.map((a) => [partId(a), a] as const).filter(([p]) => !have.has(p));
  const sent = await Promise.all(toSend.map(([p, a]) => patch(c, partDoc(id, p), { data: JSON.stringify(a) }, fetchFn)));
  const parts = [...m.parts, ...toSend.filter((_, i) => sent[i]).map(([p]) => p)];
  let saved = sent.every(Boolean);
  if (parts.length !== m.parts.length || !sameOps(ops, m.ops) || !sameProgress(progress, m.progress)
    || !sameStatsMap(stats, m.stats) || !sameDungeon(dungeon, m.dungeon) || m.legacy.length) {
    const fields: Record<string, string> = { parts: JSON.stringify(parts), data: "[]", ops: JSON.stringify(ops), progress: JSON.stringify(progress), stats: JSON.stringify(stats) };
    if (dungeon) fields.dungeon = JSON.stringify(dungeon);
    saved = (await patch(c, id, fields, fetchFn)) && saved;
  }
  return { data: { additions, ops, progress, stats, dungeon }, changed, saved };
}
