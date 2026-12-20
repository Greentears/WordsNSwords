/**
 * What the built-in AI wrote once is kept for everybody (not open yet: features.ts), so a second person who needs the same
 * thing (menus in Spanish, the Spanish starter words) gets it from the database and no AI credit is spent.
 *
 * Three kinds of shared things, each a small JSON text:
 *   menu__<lang>              the menu texts in a language (key = the English text)
 *   pack__<lang>__<level>     the starter words of one language (core/packs.ts)
 *   pair__<learn>-<spoken>__<level>   corrections for one pair of languages (a card that was fixed by a person)
 *
 * Nobody can change or delete what is shared. A phone only READS `shared/<id>`; what it writes goes to `shared_pending/<uid>__<id>`
 * (create-only, nobody can read it from an app). The owner looks at a pending document in the Firebase console and copies it to
 * `shared/<id>` when it is good (see firestore.rules). `shared_reports/<uid>__<id>` is the "report a bad translation" button.
 */
import { cloudUid, getDoc, putDoc, type CloudConfig, type FetchFn } from "./cloud";

export type SharedKind = "menu" | "pack" | "pair";
export const sharedId = (kind: SharedKind, ...parts: string[]): string => [kind, ...parts].join("__");
/** The biggest shared text (Firestore stops at 1 MB; the rules cap it a bit lower). */
export const MAX_SHARED_BYTES = 600_000;

export interface SharedStore {
  /** The approved JSON text, null when nothing is shared (yet), or nothing could be read. */
  get(id: string): Promise<unknown | null>;
  /** Offer a new one for approval. false when it was refused, too big, or the phone is not signed in. */
  submit(id: string, data: unknown): Promise<boolean>;
  /** "This is bad": the owner looks at it. */
  report(id: string, note: string): Promise<boolean>;
}

let store: SharedStore | null = null;
export const setSharedStore = (s: SharedStore | null): void => { store = s; };
export const sharedStore = (): SharedStore | null => store;

const kindOf = (id: string): string => id.split("__")[0];

/** The store that talks to Firestore (the collections `shared`, `shared_pending`, `shared_reports`). */
export function cloudSharedStore(c: CloudConfig, fetchFn?: FetchFn): SharedStore {
  const f = fetchFn ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  return {
    async get(id) {
      const doc = await getDoc(c, "shared", id, f);
      if (!doc || doc === "error" || !doc.data) return null;
      try { return JSON.parse(doc.data); } catch { return null; }
    },
    async submit(id, data) {
      const uid = cloudUid(); if (!uid) return false;
      const text = JSON.stringify(data);
      if (text.length > MAX_SHARED_BYTES) return false;
      return putDoc(c, "shared_pending", `${uid}__${id}`, { uid, kind: kindOf(id), data: text, created: new Date().toISOString() }, f);
    },
    async report(id, note) {
      const uid = cloudUid(); if (!uid) return false;
      return putDoc(c, "shared_reports", `${uid}__${id}`, { uid, target: id, note: note.slice(0, 300), created: new Date().toISOString() }, f);
    },
  };
}
