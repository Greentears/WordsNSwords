// Which version of the terms and the privacy policy a player accepted, and when. The version is the "Last updated" date of
// web/public/terms.html and privacy.html (a test checks both pages show it): change it when the texts change in a way that matters,
// and every player is asked to accept again. The record is kept on the phone and in Firestore (`consents/<uid>`), so it follows the account.
import { deleteDoc, getDoc, putDoc, type CloudConfig, type FetchFn } from "./cloud";

export const TERMS_VERSION = "2026-12-24";
/** The same date as written on the two pages. */
export const TERMS_DATE_TEXT = "24 December 2026";

export interface Consent { version: string; at: string }
export interface LocalConsent extends Consent { synced: boolean }

export const sameVersion = (c: { version?: string } | null | undefined): boolean => !!c && c.version === TERMS_VERSION;

export const saveConsent = (c: CloudConfig, uid: string, v: Consent, fetchFn: FetchFn = fetch): Promise<boolean> =>
  putDoc(c, "consents", uid, { version: v.version.slice(0, 20), at: v.at.slice(0, 40) }, fetchFn);

/** The record kept online: null = none, "error" = could not be reached. */
export async function loadConsent(c: CloudConfig, uid: string, fetchFn: FetchFn = fetch): Promise<Consent | null | "error"> {
  const d = await getDoc(c, "consents", uid, fetchFn);
  if (d === "error" || d === null) return d;
  return { version: d.version ?? "", at: d.at ?? "" };
}

export const deleteConsent = (c: CloudConfig, uid: string, fetchFn: FetchFn = fetch): Promise<boolean> => deleteDoc(c, "consents", uid, fetchFn);
