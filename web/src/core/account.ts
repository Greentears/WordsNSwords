// One name per account. `names/<slug>` says which account owns a name (created once, never changed); `profiles/<uid>` says which
// name an account has. An existing name (from before accounts) is claimed: its documents are stamped with the uid.
import { deleteFriendData } from "./friends";
import { deleteConsent } from "./terms";
import { claimDocs, deleteDoc, deleteNameDocs, getDoc, putDoc, type CloudConfig, type FetchFn } from "./cloud";

export interface Profile { slug: string; name: string }

/** The name this account has: null when it has none yet, "error" when it could not be reached. */
export async function getProfile(c: CloudConfig, uid: string, fetchFn: FetchFn = fetch): Promise<Profile | null | "error"> {
  const d = await getDoc(c, "profiles", uid, fetchFn);
  if (d === "error") return "error";
  return d && d.slug ? { slug: d.slug, name: d.name || d.slug } : null;
}

export type ClaimResult = "ok" | "taken" | "error";

/**
 * Make `name` this account's name: reserve it (fails with "taken" when another account has it), write the profile, then
 * stamp the documents the name already has online (`decks`: the languages to look for) so only this account can use them.
 */
export async function claimName(c: CloudConfig, uid: string, name: string, slug: string, decks: string[], fetchFn: FetchFn = fetch): Promise<ClaimResult> {
  const profile = await getProfile(c, uid, fetchFn);
  if (profile === "error") return "error";
  if (profile && profile.slug !== slug) return "taken";           // one name per account: look before reserving another one
  const owner = await getDoc(c, "names", slug, fetchFn);
  if (owner === "error") return "error";
  if (owner && owner.uid !== uid) return "taken";
  if (!owner && !(await putDoc(c, "names", slug, { uid, name }, fetchFn))) {
    return (await getDoc(c, "names", slug, fetchFn)) === "error" ? "error" : "taken";   // refused: somebody was faster
  }
  if (!profile && !(await putDoc(c, "profiles", uid, { slug, name }, fetchFn))) return "error";
  return (await claimDocs(c, slug, decks, fetchFn)) ? "ok" : "error";
}

/**
 * Erase everything an account has online: the words and progress of its name (for these decks), the reservation of the name
 * (so somebody else can take it) and the profile. Safe to repeat. false when something could not be erased.
 * The sign-in account itself is deleted afterwards (core/auth deleteAuthAccount).
 */
export async function deleteAccountData(c: CloudConfig, uid: string, profile: Profile | null, decks: string[], fetchFn: FetchFn = fetch): Promise<boolean> {
  const slug = profile?.slug ?? (await getProfile(c, uid, fetchFn));
  if (slug === "error") return false;
  await deleteFriendData(c, uid, fetchFn);
  const name = typeof slug === "string" ? slug : slug?.slug;
  if (name) {
    if (!(await deleteNameDocs(c, name, decks, fetchFn))) return false;
    const owner = await getDoc(c, "names", name, fetchFn);
    if (owner === "error") return false;
    if (owner && owner.uid === uid && !(await deleteDoc(c, "names", name, fetchFn))) return false;
  }
  await deleteConsent(c, uid, fetchFn);        // best effort: the record may not exist, or its rules may not be published yet
  return deleteDoc(c, "profiles", uid, fetchFn);
}
