// Friends: two phones with their own accounts. A asks B by name, B accepts, they see each other's card (level, hero, companion,
// language, last seen); a stranger sees nothing; block and remove work; "appear offline" hides the last seen time.
import { chromium, devices } from "playwright";
import { memoryFirestore } from "../fakefirestore.mjs";
import { serve } from "../../tools/serve.mjs";

const server = await serve(4213);
const browser = await chromium.launch();
const errors = [];
const ok = (c, msg) => { if (!c) { console.error("FAIL:", msg); process.exitCode = 1; } else console.log("ok  ", msg); };
const fs = memoryFirestore();
async function phone() {
  const ctx = await browser.newContext({ ...devices["Pixel 7"], serviceWorkers: "block" });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && !/404|403|400/.test(m.text()) && errors.push(m.text()));
  await page.route("**/firebase-config.json", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ projectId: "demo", apiKey: "KEY" }) }));
  await page.route("https://firestore.googleapis.com/**", fs.route);
  await page.route("https://identitytoolkit.googleapis.com/**", fs.route);
  await page.route("https://securetoken.googleapis.com/**", fs.route);
  return page;
}
async function player(email, name, deck = "Polish") {      // a new account with a name, English speaker
  const p = await phone();
  await p.goto("http://localhost:4213/"); await p.waitForSelector("input[type=email]");
  await p.fill("input[type=email]", email); await p.fill("input[type=password]", "secret1"); await (await p.check("#accept-terms"), p.tap(".btn:text-is('Create account')"));
  await p.waitForSelector(".welcome input[type=text]");
  await p.fill(".welcome input[type=text]", name); await p.tap(".welcome .btn.primary");
  await p.waitForSelector(".welcome .btn:text-is('English')"); await p.tap(".welcome .btn:text-is('English')");
  await p.tap(`.welcome .btn:has-text('${deck}')`); await p.tap(".welcome .btn:has-text('Skip')"); await p.tap(".welcome .aw-review ~ .btn.primary");
  await p.waitForSelector(".card");
  return p;
}
const openFriends = async (p) => { await p.tap(".tab:has-text('More')"); await p.tap(".row.link:has-text('Friends')"); await p.waitForSelector(".fr-page .fr-add"); await p.waitForFunction(() => !document.querySelector(".fr-page")?.textContent.includes("Loading")); };

const ann = await player("ann@x.y", "Ann");
const bob = await player("bob@x.y", "Bob");
const cy = await player("cy@x.y", "Cy");

// a rude name is refused at sign-up
const rude = await phone();
await rude.goto("http://localhost:4213/"); await rude.waitForSelector("input[type=email]");
await rude.fill("input[type=email]", "r@x.y"); await rude.fill("input[type=password]", "secret1"); await (await rude.check("#accept-terms"), rude.tap(".btn:text-is('Create account')"));
await rude.waitForSelector(".welcome input[type=text]");
await rude.fill(".welcome input[type=text]", "xX_putain_Xx"); await rude.tap(".welcome .btn.primary");
await rude.waitForSelector("text=This name is not allowed");
ok(!fs.docs.has("names/xx_putain_xx"), "a rude name is refused and not reserved");

// Ann dresses her hero and asks Bob
await ann.evaluate(() => { const g = window.__app.game; g.player.level = 7; });
await openFriends(ann);
ok(await ann.isVisible(".fr-page :text('No friends yet')"), "the page starts empty");
await ann.fill(".fr-page .fr-add input", "nobody"); await ann.tap(".fr-page .fr-add .btn.primary");
await ann.waitForSelector("text=No player has this name");
ok(true, "an unknown name is explained");
await ann.fill(".fr-page .fr-add input", "Bob"); await ann.tap(".fr-page .fr-add .btn.primary");
await ann.waitForSelector(".fr-page :text('Sent requests')");
ok((await ann.textContent(".fr-page")).includes("waiting for an answer"), "the request waits for Bob");

// Bob sees the request and accepts
await openFriends(bob);
ok((await bob.textContent(".fr-page")).includes("wants to be your friend") && (await bob.textContent(".fr-page")).includes("Ann"), "Bob sees Ann's request");
ok(!fs.docs.has(`social/${[...fs.accounts.values()][0].uid}__x`), "no card is shared yet");
await bob.tap(".fr-page .btn:text-is('Accept')");
await bob.waitForFunction(() => document.querySelector(".fr-page")?.textContent.includes("Level"));
const bobText = await bob.textContent(".fr-page");
ok(bobText.includes("Ann"), "Ann is in Bob's friends");
ok(bobText.includes("Level 7") && bobText.includes("Learning Polish"), "Bob sees Ann's level and the language she learns");
ok(bobText.includes("Online"), "and that she is online");
ok(await bob.locator(".fr-row .fr-hero").count() === 1, "and her hero's picture");
if (process.argv[2]) await bob.screenshot({ path: process.argv[2] + "/friends.png" });

// Ann sees Bob too, after a refresh
await ann.tap(".fr-page .btn:text-is('Close')");
await openFriends(ann);
ok((await ann.textContent(".fr-page")).includes("Bob") && !(await ann.textContent(".fr-page")).includes("Sent requests"), "Ann sees Bob as a friend");

// Cy is not a friend: nothing of Ann's card is readable
const annUid = await ann.evaluate(() => window.__app.session.uid);
const cyCan = await cy.evaluate(async (uid) => { const t = await window.__app.token(); const r = await fetch(`https://firestore.googleapis.com/v1/projects/demo/databases/(default)/documents/social/${uid}?key=KEY`, { headers: { authorization: `Bearer ${t}` } }); return r.status; }, annUid);
ok(cyCan === 403, "a player who is not a friend cannot read the card");

// appear offline hides the last seen time
await ann.tap(".fr-page .toggle .switch");
await ann.waitForTimeout(400);
await bob.tap(".fr-page .btn:text-is('Close')"); await openFriends(bob);
ok((await bob.textContent(".fr-page")).includes("Offline") && !(await bob.textContent(".fr-page")).includes("Online"), "'Appear offline' shows Offline to friends");

// remove: both lose the friendship
await bob.tap(".fr-row .btn[aria-label='Options']"); await bob.tap(".sheet.open .list-btn:text-is('Remove friend')");
await bob.tap(".sheet.open .btn-row .btn.danger");
await bob.waitForSelector(".fr-page :text('No friends yet')");
ok(true, "Bob removes Ann");
await ann.tap(".fr-page .btn:text-is('Close')"); await openFriends(ann);
ok(await ann.isVisible(".fr-page :text('No friends yet')"), "and Ann's list is empty too");

// Cy blocks Ann after a request; Ann cannot ask Cy again
await ann.fill(".fr-page .fr-add input", "Cy"); await ann.tap(".fr-page .fr-add .btn.primary");
await ann.waitForSelector(".fr-page :text('Sent requests')");
await openFriends(cy);
await cy.tap(".fr-row .btn:text-is('⋯')"); await cy.tap(".sheet.open .list-btn:text-is('Block')");
await cy.waitForSelector(".fr-page :text('Blocked players')");
ok(true, "Cy blocks Ann; she shows in the blocked list");
ok(![...fs.docs.keys()].some((k) => k.startsWith("friends/") && k.includes("__")), "blocking removed the request");
await ann.tap(".fr-page .btn:text-is('Close')"); await openFriends(ann);
await ann.fill(".fr-page .fr-add input", "Cy"); await ann.tap(".fr-page .fr-add .btn.primary");
await ann.waitForSelector("text=could not be sent");
ok(true, "Ann cannot ask Cy again");

ok(errors.length === 0, "no errors: " + errors.join("; "));
await browser.close(); server.close?.();
process.exit(process.exitCode ?? 0);
