// The terms: "Create account" needs the box; the acceptance is recorded online; an account without a record (a Google account, one from
// before) gets the one-time screen before the app opens; a new version asks again; "Sign out" is the way out.
import { chromium, devices } from "playwright";
import { memoryFirestore } from "../fakefirestore.mjs";
import { serve } from "../../tools/serve.mjs";

const server = await serve(4231);
const browser = await chromium.launch();
const errors = [];
const ok = (c, msg) => { if (!c) { console.error("FAIL:", msg); process.exitCode = 1; } else console.log("ok  ", msg); };
const fs = memoryFirestore();
const ctx = await browser.newContext({ ...devices["Pixel 7"], serviceWorkers: "block" });
const page = await ctx.newPage();
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => m.type() === "error" && !/404|403|400/.test(m.text()) && errors.push(m.text()));
await page.route("**/firebase-config.json", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ projectId: "demo", apiKey: "KEY" }) }));
for (const h of ["https://firestore.googleapis.com/**", "https://identitytoolkit.googleapis.com/**", "https://securetoken.googleapis.com/**"]) await page.route(h, fs.route);

await page.goto("http://localhost:4231/"); await page.waitForSelector("input[type=email]");
ok(await page.isVisible("#accept-terms"), "the sign-in form has the tick box");
await page.fill("input[type=email]", "ann@x.y"); await page.fill("input[type=password]", "secret1");
await page.tap(".btn:text-is('Create account')");
await page.waitForSelector("text=Tick the box");
ok(fs.accounts.size === 0, "without the box no account is made");
await page.check("#accept-terms"); await page.tap(".btn:text-is('Create account')");
await page.waitForSelector(".welcome input[type=text]");
const consents = () => [...fs.docs.entries()].filter(([k]) => k.startsWith("consents/"));
await page.waitForFunction(() => true); await page.waitForTimeout(400);
ok(consents().length === 1 && consents()[0][1].version === "2026-12-24" && !!consents()[0][1].at, "the accepted version and the time are stored online: " + JSON.stringify(consents()[0]?.[1]));

// a new phone signs in with an account that has no record online (a Google account, or one from before): the screen comes first
const key = consents()[0][0];
const newPhone = async () => {
  const c = await browser.newContext({ ...devices["Pixel 7"], serviceWorkers: "block" });
  const p = await c.newPage();
  p.on("pageerror", (e) => errors.push(e.message));
  await p.route("**/firebase-config.json", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ projectId: "demo", apiKey: "KEY" }) }));
  for (const h of ["https://firestore.googleapis.com/**", "https://identitytoolkit.googleapis.com/**", "https://securetoken.googleapis.com/**"]) await p.route(h, fs.route);
  await p.goto("http://localhost:4231/"); await p.waitForSelector("input[type=email]");
  await p.fill("input[type=email]", "ann@x.y"); await p.fill("input[type=password]", "secret1");
  await p.tap(".btn:text-is('Sign in')");
  return p;
};
const saved = fs.docs.get(key);
fs.docs.delete(key);
let p2 = await newPhone();
await p2.waitForSelector("#gate-accept");
ok((await p2.textContent(".welcome")).includes("accept them to continue") && !(await p2.textContent(".welcome")).includes("changed"), "an account with no record gets the screen before the app opens");
ok(await p2.isDisabled(".welcome .btn.primary"), "Continue waits for the box");
await p2.check("#gate-accept"); await p2.tap(".welcome .btn.primary");
await p2.waitForSelector(".card, .welcome input[type=text], .welcome .btn", { timeout: 8000 });
await p2.waitForTimeout(300);
ok(fs.docs.get(key)?.version === "2026-12-24", "accepting stores the record online");

// the texts changed since: asked again, with another sentence
fs.docs.set(key, { version: "2020-01-01", at: "2020-01-01T00:00:00Z" });
const p3 = await newPhone();
await p3.waitForSelector("#gate-accept");
ok((await p3.textContent(".welcome")).includes("changed"), "an older accepted version is asked again, saying the texts changed");
await p3.tap(".btn:text-is('Sign out')");
await p3.waitForSelector("input[type=email]");
ok(fs.docs.get(key).version === "2020-01-01", "'Sign out' accepts nothing");

// an account that accepted before is not asked again on a new phone
fs.docs.set(key, saved);
const p4 = await newPhone();
await p4.waitForSelector(".welcome input[type=text], .card, .welcome .btn");
ok(!(await p4.isVisible("#gate-accept")), "an accepted account is not asked again on another phone");

ok(errors.length === 0, "no errors " + errors.join(" | "));
await browser.close(); server.close();
