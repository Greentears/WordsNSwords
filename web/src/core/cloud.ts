// Words added on a phone are kept online (Firebase Firestore, plain REST calls) so they follow the name to any device.
// Off until public/firebase-config.json has a projectId and an apiKey (the web API key of a Firebase project is
// not a secret; what protects the data are the Firestore rules, see README).
import type { Json } from "./newwords";

export interface CloudConfig { projectId: string; apiKey: string }
export type FetchFn = (url: string, init?: RequestInit) => Promise<Response>;

export function parseConfig(data: unknown): CloudConfig | null {
  if (!data || typeof data !== "object") return null;
  const { projectId, apiKey } = data as Record<string, unknown>;
  return typeof projectId === "string" && projectId.trim() && typeof apiKey === "string" && apiKey.trim()
    ? { projectId: projectId.trim(), apiKey: apiKey.trim() } : null;
}

export async function loadConfig(fetchFn: FetchFn = fetch): Promise<CloudConfig | null> {
  try { const res = await fetchFn("firebase-config.json", { cache: "no-cache" }); return res.ok ? parseConfig(await res.json()) : null; } catch { return null; }
}

/** One document per name and language: additions/<slug>__<deck>. */
export const docId = (slug: string, deck: string): string => `${slug}__${deck}`;
const url = (c: CloudConfig, id: string, extra = "") =>
  `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(c.projectId)}/databases/(default)/documents/additions/${encodeURIComponent(id)}?key=${encodeURIComponent(c.apiKey)}${extra}`;

/** The additions stored online (an empty list when there is none yet), or null when it could not be reached. */
export async function cloudLoad(c: CloudConfig, id: string, fetchFn: FetchFn = fetch): Promise<Json[] | null> {
  try {
    const res = await fetchFn(url(c, id));
    if (res.status === 404) return [];
    if (!res.ok) return null;
    const text = (await res.json())?.fields?.data?.stringValue;
    const list = typeof text === "string" ? JSON.parse(text) : [];
    return Array.isArray(list) ? (list.filter((x) => x && typeof x === "object") as Json[]) : [];
  } catch { return null; }
}

export async function cloudSave(c: CloudConfig, id: string, additions: Json[], fetchFn: FetchFn = fetch): Promise<boolean> {
  try {
    const res = await fetchFn(url(c, id, "&updateMask.fieldPaths=data&updateMask.fieldPaths=updated"), {
      method: "PATCH", headers: { "content-type": "application/json" },
      body: JSON.stringify({ fields: { data: { stringValue: JSON.stringify(additions) }, updated: { stringValue: new Date().toISOString() } } }),
    });
    return res.ok;
  } catch { return false; }
}

/** Both lists as one, without doubles; the online ones come first. Additions are only ever appended, so this loses nothing. */
export function unionAdditions(online: Json[], local: Json[]): Json[] {
  const seen = new Set<string>(), out: Json[] = [];
  for (const a of [...online, ...local]) { const k = JSON.stringify(a); if (!seen.has(k)) { seen.add(k); out.push(a); } }
  return out;
}
