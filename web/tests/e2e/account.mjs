// Accounts: a name from before accounts is claimed after signing in; a new profile needs an account; one name per account;
// a name that belongs to somebody else is refused; a new phone signs in and gets its name; signing out.
import { chromium, devices } from "playwright";
import { memoryFirestore } from "../fakefirestore.mjs";
import { serve } from "../../tools/serve.mjs";

const server = await serve(4200);
const browser = await chromium.launch();
const errors = [];
const ok = (c, msg) => { if (!c) { console.error("FAIL:", msg); process.exitCode = 1; } else console.log("ok  ", msg); };
const fs = memoryFirestore();
let cloudOn = false;
async function phone() {
  const ctx = await browser.newContext({ ...devices["Pixel 7"], serviceWorkers: "block" });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && !/404|403|400/.test(m.text()) && errors.push(m.text()));
  await page.route("**/firebase-config.json", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify(cloudOn ? { projectId: "demo", apiKey: "KEY" } : { projectId: "", apiKey: "" }) }));
  await page.route("https://firestore.googleapis.com/**", fs.route);
  await page.route("https://identitytoolkit.googleapis.com/**", fs.route);
  await page.route("https://securetoken.googleapis.com/**", fs.route);
  return page;
}
const startNew = async (page, name) => {     // the usual start for a new name (English speaker, Polish, no level)
  await page.fill(".welcome input", name); await page.tap(".welcome .btn.primary");
  await page.waitForSelector(".welcome .btn:text-is('English')");
  await page.tap(".welcome .btn:text-is('English')");
  await page.tap(".welcome .btn:has-text('Polish')");
  await page.tap(".welcome .btn:has-text('Skip')"); await page.tap(".welcome .aw-review ~ .btn.primary");
  await page.waitForSelector(".card");
};
const signUp = async (page, email) => { await page.fill("input[type=email]", email); await page.fill("input[type=password]", "secret1"); await (await page.check("#accept-terms"), page.tap(".btn:text-is('Create account')")); };

// ---- before accounts: Zed has a phone with cards and a list online
let a = await phone();
await a.goto("http://localhost:4200/"); await a.waitForSelector(".welcome input");
await startNew(a, "Zed");
fs.docs.set("zed__pl-en", { parts: "[]", ops: "[]", progress: JSON.stringify({ kot: [1, 0, 5] }), stats: "{}" });
await a.evaluate(() => window.__app.pending);

// ---- the app with accounts: Zed is reminded, signs up, and the name becomes the account's
cloudOn = true;
await a.goto("http://localhost:4200/"); await a.waitForSelector(".card");
await a.waitForSelector(".sheet.open input[type=email]", { timeout: 5000 });
ok((await a.textContent(".sheet.open")).includes('"Zed"'), "a name from before accounts is asked to sign in (Study stays usable behind it)");
await a.tap(".sheet.open .btn:text-is('Later')");
ok(await a.evaluate(() => window.__app.session === null), "'Later' keeps working without an account");
await a.waitForTimeout(300);
await a.reload(); await a.waitForSelector(".card"); await a.waitForTimeout(2200);
ok(!(await a.isVisible(".sheet.open input[type=email]")), "and the reminder waits a few hours");
await a.tap(".tab:has-text('More')"); await a.tap(".row.link:has-text('Profile')");
await a.tap(".btn:text-is('Sign in')");
await a.fill(".sheet.open input[type=email]", "zed@x.y"); await a.fill(".sheet.open input[type=password]", "123");
await (await a.check("#accept-terms"), a.tap(".sheet.open .btn:text-is('Create account')"));
await a.waitForSelector("text=at least 6");
ok(true, "a short password is explained");
await a.fill(".sheet.open input[type=password]", "secret1");
await (await a.check("#accept-terms"), a.tap(".sheet.open .btn:text-is('Create account')"));
await a.waitForFunction(() => window.__app.profile?.slug === "zed");
ok(fs.docs.get("names/zed")?.uid === "uid1" && fs.docs.get("profiles/uid1")?.slug === "zed", "the name is reserved for the account");
ok(fs.docs.get("zed__pl-en")?.owner === "uid1", "the list that was already online now has its owner");
await a.waitForFunction(() => document.body.textContent.includes("Account: zed@x.y"));
ok(!(await a.isVisible(".btn:text-is('Change')") && (await a.textContent("body")).includes("Name: Zed") && await a.locator(".row:has-text('Name: Zed') .btn").count()), "the name can no longer be changed");
await a.evaluate(() => window.__app.syncCloud());
ok(fs.docs.get("zed__pl-en")?.owner === "uid1", "what the phone sends keeps the owner");

// ---- another person on another phone: needs an account first; Zed's name is refused; another name works
const b = await phone();
await b.goto("http://localhost:4200/"); await b.waitForSelector("input[type=email]");
ok(!(await b.isVisible(".welcome input[type=text]")), "a new profile starts with the sign-in screen");
await signUp(b, "other@x.y");
await b.waitForSelector(".welcome input[type=text]");
await b.fill(".welcome input[type=text]", "Zed"); await b.tap(".welcome .btn.primary");
await b.waitForSelector("text=already belongs to another account");
ok(!fs.docs.get("profiles/uid2"), "a taken name is refused and nothing is reserved");
await startNew(b, "Other");
await b.evaluate(() => window.__app.pending);
ok(fs.docs.get("names/other")?.uid === "uid2", "another name is reserved for the other account");
// wrong password / unknown account
const c0 = await phone();
await c0.goto("http://localhost:4200/"); await c0.waitForSelector("input[type=email]");
await c0.fill("input[type=email]", "zed@x.y"); await c0.fill("input[type=password]", "wrong"); await c0.tap(".btn:text-is('Sign in')");
await c0.waitForSelector("text=Wrong e-mail or password");
ok(true, "a wrong password is explained");

// ---- Zed's new phone: signs in and gets the name of the account
const c = await phone();
await c.goto("http://localhost:4200/"); await c.waitForSelector("input[type=email]");
await c.fill("input[type=email]", "zed@x.y"); await c.fill("input[type=password]", "secret1"); await c.tap(".btn:text-is('Sign in')");
await c.waitForSelector(".welcome input[type=text]");
ok((await c.inputValue(".welcome input[type=text]")) === "Zed" && await c.getAttribute(".welcome input[type=text]", "readonly") !== null, "the new phone offers the account's name, locked");
await c.tap(".welcome .btn.primary");
await c.waitForSelector(".welcome .btn:text-is('English')");
await c.tap(".welcome .btn:text-is('English')"); await c.tap(".welcome .btn:has-text('Polish')"); await c.tap(".welcome .btn:has-text('Skip')"); await c.tap(".welcome .aw-review ~ .btn.primary");
await c.waitForSelector(".card");
ok(await c.evaluate(() => window.__app.settings.user === "Zed" && window.__app.profile.slug === "zed"), "it opens as Zed");

// ---- sign out
await c.tap(".tab:has-text('More')"); await c.tap(".row.link:has-text('Profile')");
await c.tap(".btn:text-is('Sign out')");
await Promise.all([c.waitForNavigation(), c.tap(".sheet .btn.primary")]);
await c.waitForSelector(".card");
ok(await c.evaluate(() => window.__app.session === null), "signing out ends the session; the cards stay");

// ---- delete the account (Zed on his new phone): warning, sign in again, everything online goes, the phone starts over
await c.tap(".tab:has-text('More')"); await c.tap(".row.link:has-text('Profile')");
await c.waitForSelector(".btn:text-is('Sign in')");
await c.tap(".btn:text-is('Sign in')");
await c.fill(".sheet.open input[type=email]", "zed@x.y"); await c.fill(".sheet.open input[type=password]", "secret1");
await c.tap(".sheet.open .btn:text-is('Sign in')");
await c.waitForFunction(() => window.__app.session !== null);
await c.waitForTimeout(300);
await c.reload(); await c.waitForSelector(".card");
await c.tap(".tab:has-text('More')"); await c.tap(".row.link:has-text('Profile')");
ok(await c.locator(".row:has-text('Delete the account')").count() === 1, "a signed-in profile offers 'Delete account'");
await c.tap(".btn:text-is('Delete account')");
ok((await c.textContent(".sheet.open")).includes('"Zed"'), "the warning names what is erased");
await c.tap(".sheet.open .btn.danger");
await c.waitForSelector(".sheet.open input[type=email]");
await c.fill(".sheet.open input[type=email]", "zed@x.y"); await c.fill(".sheet.open input[type=password]", "wrong");
await c.tap(".sheet.open .btn:text-is('Sign in')");
await c.waitForSelector("text=Wrong e-mail or password");
ok(fs.docs.has("names/zed"), "a failed re-sign-in deletes nothing");
await c.fill(".sheet.open input[type=password]", "secret1");
await Promise.all([c.waitForNavigation({ timeout: 15000 }), c.tap(".sheet.open .btn:text-is('Sign in')")]);
ok(![...fs.docs.keys()].some((k) => k.startsWith("zed__") || k === "names/zed" || k === "profiles/uid1"), "the words, the name and the profile are erased online");
ok(![...fs.accounts.keys()].includes("zed@x.y"), "the sign-in account is deleted");
ok(fs.docs.has("names/other"), "other accounts are untouched");
await c.waitForSelector("input[type=email]");
ok(await c.isVisible(".welcome input[type=email]"), "the phone is back at the sign-in start screen");

ok(errors.length === 0, "no errors " + errors.join(" | "));
await browser.close(); server.close();
