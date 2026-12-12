// Sign-in with Firebase Authentication, plain REST calls (no SDK): e-mail + password, and Google (an ID token from Google's
// sign-in button, exchanged here). The session is kept on the phone; the id token lasts an hour and is renewed with the
// refresh token.
import type { CloudConfig, FetchFn } from "./cloud";

export interface Session { uid: string; email: string; idToken: string; refreshToken: string; /** ms since 1970 */ expires: number }

export type AuthErrorCode = "email-exists" | "bad-credentials" | "no-account" | "weak-password" | "bad-email" | "too-many" | "login-again" | "offline" | "other";
export class AuthError extends Error {
  constructor(public code: AuthErrorCode, detail = "") { super(`${code}${detail ? `: ${detail}` : ""}`); }
}

/** Firebase's error text ("EMAIL_EXISTS", "WEAK_PASSWORD : Password should be at least 6 characters", …) as a code. */
export function authErrorCode(message: unknown): AuthErrorCode {
  const m = String(message ?? "").toUpperCase();
  if (m.startsWith("EMAIL_EXISTS")) return "email-exists";
  if (m.startsWith("EMAIL_NOT_FOUND")) return "no-account";
  if (m.startsWith("INVALID_PASSWORD") || m.startsWith("INVALID_LOGIN_CREDENTIALS") || m.startsWith("INVALID_IDP_RESPONSE") || m.startsWith("MISSING_PASSWORD")) return "bad-credentials";
  if (m.startsWith("WEAK_PASSWORD")) return "weak-password";
  if (m.startsWith("INVALID_EMAIL") || m.startsWith("MISSING_EMAIL")) return "bad-email";
  if (m.startsWith("TOO_MANY_ATTEMPTS")) return "too-many";
  if (m.startsWith("CREDENTIAL_TOO_OLD")) return "login-again";
  return "other";
}

const ID = "https://identitytoolkit.googleapis.com/v1/accounts";
const post = async (fetchFn: FetchFn, u: string, body: unknown, form = false): Promise<Record<string, unknown>> => {
  let res: Response;
  try {
    res = await fetchFn(u, { method: "POST", headers: { "content-type": form ? "application/x-www-form-urlencoded" : "application/json" }, body: form ? String(body) : JSON.stringify(body) });
  } catch { throw new AuthError("offline"); }
  let data: Record<string, unknown> = {};
  try { data = await res.json(); } catch { /* not JSON */ }
  if (!res.ok) throw new AuthError(authErrorCode((data.error as { message?: string } | undefined)?.message), res.status === 400 ? "" : String(res.status));
  return data;
};

const toSession = (d: Record<string, unknown>, now: number): Session => {
  const uid = String(d.localId ?? d.user_id ?? ""), idToken = String(d.idToken ?? d.id_token ?? ""), refreshToken = String(d.refreshToken ?? d.refresh_token ?? "");
  if (!uid || !idToken || !refreshToken) throw new AuthError("other", "incomplete answer");
  return { uid, email: String(d.email ?? ""), idToken, refreshToken, expires: now + (Number(d.expiresIn ?? d.expires_in) || 3600) * 1000 };
};

const key = (c: CloudConfig) => `?key=${encodeURIComponent(c.apiKey)}`;

export const signUpEmail = async (c: CloudConfig, email: string, password: string, fetchFn: FetchFn = fetch, now = Date.now()): Promise<Session> =>
  toSession(await post(fetchFn, `${ID}:signUp${key(c)}`, { email: email.trim(), password, returnSecureToken: true }), now);

export const signInEmail = async (c: CloudConfig, email: string, password: string, fetchFn: FetchFn = fetch, now = Date.now()): Promise<Session> =>
  toSession(await post(fetchFn, `${ID}:signInWithPassword${key(c)}`, { email: email.trim(), password, returnSecureToken: true }), now);

/** `idToken`: the credential Google's sign-in button gives. */
export const signInGoogle = async (c: CloudConfig, idToken: string, origin: string, fetchFn: FetchFn = fetch, now = Date.now()): Promise<Session> =>
  toSession(await post(fetchFn, `${ID}:signInWithIdp${key(c)}`, { postBody: `id_token=${encodeURIComponent(idToken)}&providerId=google.com`, requestUri: origin, returnIdpCredential: true, returnSecureToken: true }), now);

/** Firebase mails a link to choose a new password. */
export async function sendPasswordReset(c: CloudConfig, email: string, fetchFn: FetchFn = fetch): Promise<void> {
  await post(fetchFn, `${ID}:sendOobCode${key(c)}`, { requestType: "PASSWORD_RESET", email: email.trim() });
}

/** Delete the sign-in account itself (needs a sign-in from the last few minutes, else AuthError("login-again")). */
export async function deleteAuthAccount(c: CloudConfig, idToken: string, fetchFn: FetchFn = fetch): Promise<void> {
  await post(fetchFn, `${ID}:delete${key(c)}`, { idToken });
}

/** A new id token. Throws AuthError("offline") when it could not be reached, "bad-credentials" when the session is no longer valid. */
export async function refreshSession(c: CloudConfig, s: Session, fetchFn: FetchFn = fetch, now = Date.now()): Promise<Session> {
  const d = await post(fetchFn, `https://securetoken.googleapis.com/v1/token${key(c)}`, `grant_type=refresh_token&refresh_token=${encodeURIComponent(s.refreshToken)}`, true);
  return { ...toSession(d, now), email: s.email };
}

/** Still good for at least a minute. */
export const isFresh = (s: Session, now = Date.now()): boolean => s.expires - now > 60_000;

export function cleanSession(v: unknown): Session | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  return typeof o.uid === "string" && o.uid && typeof o.idToken === "string" && typeof o.refreshToken === "string" && o.refreshToken && typeof o.expires === "number"
    ? { uid: o.uid, email: typeof o.email === "string" ? o.email : "", idToken: o.idToken, refreshToken: o.refreshToken, expires: o.expires } : null;
}

/** Google's sign-in button inside `into`; `onCredential` gets the id token. Resolves false when Google's script could not be loaded. */
export async function googleButton(into: HTMLElement, clientId: string, onCredential: (idToken: string) => void): Promise<boolean> {
  const w = window as unknown as { google?: { accounts: { id: { initialize(o: unknown): void; renderButton(el: HTMLElement, o: unknown): void } } } };
  if (!w.google) {
    const ok = await new Promise<boolean>((resolve) => {
      const s = document.createElement("script");
      s.src = "https://accounts.google.com/gsi/client"; s.async = true;
      s.onload = () => resolve(true); s.onerror = () => resolve(false);
      document.head.append(s);
    });
    if (!ok || !w.google) return false;
  }
  w.google.accounts.id.initialize({ client_id: clientId, callback: (r: { credential?: string }) => { if (r.credential) onCredential(r.credential); } });
  w.google.accounts.id.renderButton(into, { type: "standard", theme: "outline", size: "large", text: "continue_with", width: Math.min(300, into.clientWidth || 300) });
  return true;
}
