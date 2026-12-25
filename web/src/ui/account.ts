// Accounts: the sign-in form (e-mail + password, Google), the screen new users start with, the sheet for a name that existed
// before accounts, and what a signed-in profile shows.
import { t } from "../i18n";
import { h, clear } from "./h";
import type { App } from "../state";
import type { Shell } from "./shell";
import { AuthError, googleButton, sendPasswordReset, type AuthErrorCode } from "../core/auth";
import { kvGet, kvSet } from "../store";
import { TERMS_DATE_TEXT } from "../core/terms";

const MESSAGES: Record<AuthErrorCode, string> = {
  "email-exists": "There is already an account with this e-mail. Sign in instead.",
  "bad-credentials": "Wrong e-mail or password.",
  "no-account": "There is no account with this e-mail.",
  "weak-password": "The password needs at least 6 characters.",
  "bad-email": "This e-mail does not look right.",
  "too-many": "Too many tries. Wait a little and try again.",
  "login-again": "For safety, sign in again and then try once more.",
  offline: "Could not reach the sign-in service. Check the connection.",
  other: "Could not sign in. Try again.",
};
const errorText = (e: unknown): string => t(MESSAGES[e instanceof AuthError ? e.code : "other"]);

/** The form: e-mail + password (sign in / create account / forgot password) and, when the project has a Google client, Google's button. */
export function signInForm(app: App, onDone: () => void): HTMLElement {
  const message = h("p", { class: "muted", role: "status" });
  const email = h("input", { class: "text-in", type: "email", placeholder: "E-mail", autocomplete: "username", autocapitalize: "off", spellcheck: false, "aria-label": "E-mail" }) as HTMLInputElement;
  const password = h("input", { class: "text-in", type: "password", placeholder: "Password", autocomplete: "current-password", "aria-label": "Password" }) as HTMLInputElement;
  const buttons: HTMLButtonElement[] = [];
  const busy = (on: boolean) => { for (const b of buttons) b.disabled = on; email.disabled = on; password.disabled = on; };
  const btn = (cls: string, label: string, run: () => Promise<void>) => {
    const b = h("button", { class: cls, type: "button", onclick: async () => {
      message.textContent = ""; busy(true);
      try { await run(); } catch (e) { message.textContent = errorText(e); } finally { busy(false); }
    } }, label) as HTMLButtonElement;
    buttons.push(b); return b;
  };
  const accept = h("input", { type: "checkbox", id: "accept-terms", style: { width: "20px", height: "20px", flex: "none", marginTop: "2px" } }) as HTMLInputElement;
  const tick = h("label", { class: "muted", for: "accept-terms", style: { display: "flex", gap: "10px", alignItems: "flex-start", fontSize: "14px", textAlign: "left" } },
    accept, h("span", null, "I am at least 13 years old and I accept the terms and the privacy policy.")) as HTMLElement;
  const check = () => { if (!email.value.trim() || !password.value) throw new AuthError(email.value.trim() ? "bad-credentials" : "bad-email"); };
  const finish = async () => { onDone(); };
  const signIn = btn("btn primary wide", "Sign in", async () => { check(); await app.signIn({ email: email.value, password: password.value }); await finish(); });
  const create = btn("btn wide", "Create account", async () => {
    check();
    if (!accept.checked) { message.textContent = t("Tick the box to create an account."); return; }
    await app.signIn({ email: email.value, password: password.value, create: true });
    await app.acceptTerms();                 // the box was ticked: this is the record
    await finish();
  });
  const forgot = btn("btn small ghost", "Forgot password?", async () => {
    if (!email.value.trim()) throw new AuthError("bad-email");
    await sendPasswordReset(app.cloud!, email.value);
    message.textContent = t("A message to choose a new password was sent to this e-mail.");
  });
  password.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); signIn.click(); } });
  const google = h("div", { class: "google-btn", style: { display: "flex", justifyContent: "center", minHeight: "0" } });
  const form = h("div", { class: "stack" }, email, password, tick, signIn, create, forgot, message, google);
  if (app.cloud?.googleClientId) {
    void googleButton(google, app.cloud.googleClientId, (token) => {
      message.textContent = ""; busy(true);
      app.signIn({ googleToken: token }).then(finish, (e) => { message.textContent = errorText(e); }).finally(() => busy(false));
    });
  }
  return form;
}

/** New users (and a phone that signed out) start here: no profile without an account. */
export function signInScreen(root: HTMLElement, app: App): Promise<void> {
  return new Promise((resolve) => {
    root.replaceChildren(h("div", { class: "welcome" },
      h("h1", null, "WordsNSwords"),
      h("p", { class: "muted" }, "Sign in to keep your words and progress safe online and use them on any device. Creating an account takes a minute."),
      signInForm(app, () => resolve()),
      h("p", { class: "muted", style: { fontSize: "13px" } }, "Please read them before you create an account:"),
      h("p", { style: { fontSize: "13px" } }, h("a", { href: "terms.html", target: "_blank", rel: "noopener" }, "Terms"), " · ", h("a", { href: "privacy.html", target: "_blank", rel: "noopener" }, "Privacy policy")),
      h("p", { class: "muted", style: { fontSize: "13px" } }, "Translations and example sentences are made with AI and can contain mistakes.")));
  });
}

/** A name from before accounts: after signing in, it becomes the account's name. */
export async function finishLegacySignIn(shell: Shell): Promise<"ok" | "taken" | "error"> {
  const { app } = shell;
  if (app.profile) return "ok";
  const r = await app.claimOwnName(app.settings.user, false) as "ok" | "taken" | "error";   // names from before accounts are not filtered
  if (r === "ok") { shell.toast(`${t("Signed in.")} ${t("Your words are now yours.")}`); void app.syncCloud(); }
  else if (r === "taken") { await app.signOut(); shell.toast(t(`The name "${app.settings.user}" already belongs to another account. Signed out.`)); }
  else shell.toast("Signed in, but the name could not be linked yet (no connection). It is tried again the next time the app opens.");
  return r;
}

/** Sign in from a sheet (Profile → Account, or the reminder for a name from before accounts). */
export function signInSheet(shell: Shell, opts: { title: string; text: string; later?: boolean; done?: () => void }): void {
  const { app } = shell;
  const body = h("div", { class: "sheet-body" });
  const close = shell.sheet(body);
  clear(body);
  body.append(h("h2", null, opts.title), h("p", { class: "muted" }, opts.text),
    signInForm(app, async () => { close(); if (app.settings.user && !app.profile) await finishLegacySignIn(shell); opts.done?.(); }));
  if (opts.later) body.append(h("button", { class: "btn wide", type: "button", onclick: () => { void kvSet("nudgeUntil", Date.now() + 6 * 3600_000); close(); } }, "Later"));
}

/** Once in a while, for a name that is not signed in yet. */
export async function legacyReminder(shell: Shell): Promise<void> {
  const { app } = shell;
  if (!app.cloud || app.session || !app.settings.user) return;
  if (((await kvGet<number>("nudgeUntil")) ?? 0) > Date.now()) return;
  signInSheet(shell, {
    title: "Protect your progress",
    text: t(`Sign in so that only you can use "${app.settings.user}" online. Your words and progress stay exactly as they are.`),
    later: true,
  });
}

/**
 * "Delete my account": a warning, then a new sign-in (Firebase only deletes an account that signed in a moment ago, and it
 * proves it is really the owner), then everything online is erased and the phone returns to the start screen.
 */
export async function deleteAccountFlow(shell: Shell): Promise<void> {
  const { app } = shell;
  const uid = app.session?.uid;
  if (!uid) return;
  const warning = app.profile ? t(`This erases the name "${app.profile.name}", your added words, your progress and your dungeon save from the online storage, and deletes your sign-in account. It cannot be undone.`)
    : t("This erases your online data and deletes your sign-in account. It cannot be undone.");
  if (!(await shell.confirm("Delete your account?", `${warning} ${t("What is already on this phone stays on this phone.")}`, "Continue", true))) return;
  const body = h("div", { class: "sheet-body" });
  const close = shell.sheet(body);
  const message = h("p", { role: "status" });
  const run = async () => {
    if (app.session?.uid !== uid) { close(); shell.toast(t("That is another account. You are signed in with it now.")); return; }
    message.textContent = t("Deleting…");
    const r = await app.deleteAccount();
    if (r === "ok") { shell.toast(t("Your account was deleted.")); await new Promise((res) => setTimeout(res, 900)); location.reload(); }
    else message.textContent = t(r === "login-again" ? "For safety, sign in again and then try deleting once more." : "Could not delete everything (no connection?). Nothing is lost: try again.");
  };
  body.append(h("h2", null, "Confirm it is you"), h("p", { class: "muted" }, "Sign in once more to delete the account."), signInForm(app, run), message);
}

/** Shown once to a signed-in player who has not accepted the current terms and privacy policy (a new Google account, an account from before
 *  this existed, or after the texts changed). Nothing else opens until the box is ticked; "Sign out" is the way out. */
export function termsGate(root: HTMLElement, app: App, status: "new" | "changed"): Promise<void> {
  return new Promise((resolve) => {
    const accept = h("input", { type: "checkbox", id: "gate-accept", style: { width: "20px", height: "20px", flex: "none", marginTop: "2px" } }) as HTMLInputElement;
    const go = h("button", { class: "btn primary wide", type: "button", disabled: true, onclick: async () => { go.disabled = true; await app.acceptTerms(); resolve(); } }, "Continue") as HTMLButtonElement;
    accept.addEventListener("change", () => { go.disabled = !accept.checked; });
    root.replaceChildren(h("div", { class: "welcome" },
      h("h1", null, "Terms and privacy policy"),
      h("p", { class: "muted" }, status === "changed"
        ? t("The terms or the privacy policy changed (last updated: {}). Please read them and accept them to continue.").replace("{}", TERMS_DATE_TEXT)
        : t("Please read the terms and the privacy policy (last updated: {}) and accept them to continue.").replace("{}", TERMS_DATE_TEXT)),
      h("p", { style: { fontSize: "14px" } }, h("a", { href: "terms.html", target: "_blank", rel: "noopener" }, "Terms"), " · ", h("a", { href: "privacy.html", target: "_blank", rel: "noopener" }, "Privacy policy")),
      h("label", { class: "muted", for: "gate-accept", style: { display: "flex", gap: "10px", alignItems: "flex-start", fontSize: "14px", textAlign: "left" } },
        accept, h("span", null, "I am at least 13 years old and I accept the terms and the privacy policy.")),
      go,
      h("button", { class: "btn small ghost", type: "button", onclick: async () => { await app.signOut(); location.reload(); } }, "Sign out")));
  });
}
