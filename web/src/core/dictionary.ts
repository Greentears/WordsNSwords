// The shared dictionary (groundwork). Idea: every word that the AI made for a language pair is kept once, online, so the next
// learner who needs it gets it for free (no AI cost) and a person can check or correct it once for everybody.
//
// Layout in the Firestore collection `dictionary`:
//   <pair>__<word key>     fields: data (the checked AI answer for this word, as JSON text), source ("ai" | "checked"), updated
// Apps only READ it (signed in); entries are written by the server side later (Cloud Functions / the owner), never by a phone.
// A phone asks its own cache first, then the online copy, and only if both have nothing is the AI needed (not built yet).
import { getDoc, type CloudConfig, type FetchFn } from "./cloud";
import type { Json } from "./newwords";

export type Source = "ai" | "checked";

/** "checked": a person looked at this word (the card says `"checked": true`, or the online entry says so). Everything else is AI-made. */
export const sourceOf = (extra: Record<string, unknown> | undefined): Source => (extra?.checked === true ? "checked" : "ai");

/** The lookup key of a word: lower case, single spaces, nothing that is special in a Firestore path. */
export const dictKey = (word: string): string => word.normalize("NFC").trim().toLowerCase().replace(/\s+/g, " ").replace(/[\/#?%\\]/g, "_").slice(0, 100);
/** `pl-en__kot`: the language pair (as the app names its decks) and the word. */
export const dictId = (pair: string, word: string): string => `${pair}__${dictKey(word)}`;

export interface DictEntry { id: string; source: Source; data: Json; updated: string }

export function cleanEntry(id: string, raw: Record<string, string> | null): DictEntry | null {
  if (!raw) return null;
  let data: unknown;
  try { data = JSON.parse(raw.data ?? ""); } catch { return null; }
  if (!data || typeof data !== "object" || Array.isArray(data)) return null;
  return { id, source: raw.source === "checked" ? "checked" : "ai", data: data as Json, updated: raw.updated ?? "" };
}

/** Where entries are remembered on the phone (the app uses its key-value store). */
export interface DictCache { get(id: string): Promise<DictEntry | undefined>; set(id: string, e: DictEntry): Promise<void> }

export interface Lookup { entry: DictEntry; from: "cache" | "online" }

/**
 * Cache first, then online. null: nobody has made this word yet (the AI would have to). "error": could not be reached.
 * `refresh`: skip the cache (to see whether an AI entry has been checked since).
 */
export async function lookupWord(c: CloudConfig | null, pair: string, word: string, cache: DictCache, fetchFn: FetchFn = fetch, refresh = false): Promise<Lookup | null | "error"> {
  const id = dictId(pair, word);
  if (!refresh) { const hit = await cache.get(id); if (hit) return { entry: hit, from: "cache" }; }
  if (!c) return "error";
  const raw = await getDoc(c, "dictionary", id, fetchFn);
  if (raw === "error") return "error";
  const entry = cleanEntry(id, raw);
  if (!entry) return null;
  await cache.set(id, entry);
  return { entry, from: "online" };
}
