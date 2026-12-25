// A tower duel between two friends, on two phones: Ann sees Bob's green dot, invites him with the standard hero, Bob accepts,
// both play the countdown and the floors, Ann clears floors and Bob gives up: Ann wins. Declining ends it. No rewards, real hero untouched.
import { chromium, devices } from "playwright";
import { memoryFirestore } from "../fakefirestore.mjs";
import { memoryRtdb } from "../fakertdb.mjs";
import { serve } from "../../tools/serve.mjs";

const server = await serve(4215);
const browser = await chromium.launch();
const errors = [];
const ok = (c, msg) => { if (!c) { console.error("FAIL:", msg); process.exitCode = 1; } else console.log("ok  ", msg); };
const fs = memoryFirestore();
const db = memoryRtdb();
const DB = "https://demo-default-rtdb.europe-west1.firebasedatabase.app";
async function phone() {
  const ctx = await browser.newContext({ ...devices["Pixel 7"], serviceWorkers: "block" });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && !/404|403|401|400|EventSource|net::/.test(m.text()) && errors.push(m.text()));
  await page.addInitScript(() => { window.__rtReconnectMs = 300; });
  await page.route("**/firebase-config.json", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ projectId: "demo", apiKey: "KEY", databaseURL: DB }) }));
  await page.route("https://firestore.googleapis.com/**", fs.route);
  await page.route("https://identitytoolkit.googleapis.com/**", fs.route);
  await page.route("https://securetoken.googleapis.com/**", fs.route);
  await page.route("https://*.firebasedatabase.app/**", db.route);
  return page;
}
async function player(email, name) {
  const p = await phone();
  await p.goto("http://localhost:4215/"); await p.waitForSelector("input[type=email]");
  await p.fill("input[type=email]", email); await p.fill("input[type=password]", "secret1"); await (await p.check("#accept-terms"), p.tap(".btn:text-is('Create account')"));
  await p.waitForSelector(".welcome input[type=text]");
  await p.fill(".welcome input[type=text]", name); await p.tap(".welcome .btn.primary");
  await p.waitForSelector(".welcome .btn:text-is('English')"); await p.tap(".welcome .btn:text-is('English')");
  await p.tap(".welcome .btn:has-text('Polish')"); await p.tap(".welcome .btn:has-text('Skip')"); await p.tap(".welcome .aw-review ~ .btn.primary");
  await p.waitForSelector(".card");
  return p;
}
const top = (p) => p.locator(".sheet.open").last();
const openFriends = async (p) => { await p.tap(".tab:has-text('More')"); await p.tap(".row.link:has-text('Friends')"); await p.waitForSelector(".fr-page .fr-add"); await p.waitForFunction(() => !document.querySelector(".fr-page")?.textContent.includes("Loading")); };

const ann = await player("ann@x.y", "Ann");
const bob = await player("bob@x.y", "Bob");
await openFriends(ann);
await ann.fill(".fr-page .fr-add input", "Bob"); await ann.tap(".fr-page .fr-add .btn.primary");
await ann.waitForSelector(".fr-page :text('Sent requests')");
await openFriends(bob);
await bob.tap(".fr-page .btn:text-is('Accept')");
await bob.waitForFunction(() => document.querySelector(".fr-page")?.textContent.includes("Level"));
await ann.tap(".fr-page .btn:text-is('Close')"); await openFriends(ann);
await ann.waitForFunction(() => document.querySelector(".fr-page")?.textContent.includes("Bob") && !document.querySelector(".fr-page")?.textContent.includes("Sent requests"));

// both phones have published who may see them: the green dot and the activity line appear
await bob.waitForFunction(() => !!window.__app.live);
await ann.waitForFunction(() => !!document.querySelector(".fr-row .fr-dot.name"), null, { timeout: 30000 }).catch(() => {});
const annSees = await ann.locator(".fr-row").first().textContent();
ok(db.get(["presence", [...Object.keys(db.tree.presence ?? {})][0]]) !== null, "presence is written to the database");
ok(Object.keys(db.tree.friends ?? {}).length >= 1, "a friends list is published to the database");

// make sure both lists are published, then Ann sees Bob online
await bob.tap(".fr-page .btn:text-is('Close')").catch(() => {}); await openFriends(bob);
await ann.tap(".fr-page .btn:text-is('Close')").catch(() => {}); await openFriends(ann);
await ann.waitForFunction(() => /Online/.test(document.querySelector(".fr-row")?.textContent ?? ""), null, { timeout: 40000 });
ok(await ann.locator(".fr-row .fr-dot.name").count() === 1, "Ann sees a green dot next to Bob");
ok((await ann.locator(".fr-row").first().textContent()).includes("Online"), "and the word Online with what he is doing");

// the invitation
await ann.tap(".fr-row .btn[aria-label='Options']");
await ann.tap(".sheet.open .list-btn:text-is('Tower duel')");
await ann.waitForSelector(".sheet.open :text('Tower duel with Bob')");
ok((await top(ann).textContent()).includes("Standard hero") && (await top(ann).textContent()).includes("My hero"), "both hero choices are offered");
await ann.tap(".sheet.open .btn:has-text('Invite Bob')");
await ann.waitForSelector(".sheet.open :text('Waiting for Bob')", { timeout: 8000 }).catch(async () => { console.error("TOAST:", await ann.locator(".toast").allTextContents(), "SHEETS:", (await ann.locator(".sheet.open").allTextContents()).map((x) => x.slice(0, 80)), "DB:", JSON.stringify(db.tree.duels), JSON.stringify(db.tree.friends), JSON.stringify(db.stats.refused.slice(-4))); throw new Error("no waiting sheet"); });
ok(Object.keys(db.tree.inbox?.[Object.keys(db.tree.inbox ?? {})[0]] ?? {}).length === 1 || Object.keys(db.tree.inbox ?? {}).length === 1, "the invitation is in Bob's inbox");

// Bob sees it, declines first: the duel ends and Ann is told
await bob.evaluate(() => window.__app.live.pollInbox());
await bob.waitForSelector(".sheet.open :text('invites you to a tower duel')");
await top(bob).locator(".btn:text-is('Decline')").tap();
await ann.waitForSelector(".toast:has-text('declined')", { timeout: 20000 });
ok(true, "a declined invitation tells Ann");
await sleepMs(400);

// again, and this time Bob accepts
await ann.tap(".fr-row .btn[aria-label='Options']");
await ann.tap(".sheet.open .list-btn:text-is('Tower duel')");
await ann.waitForSelector(".sheet.open :text('Tower duel with Bob')");
await ann.tap(".sheet.open .btn:has-text('Invite Bob')");
await ann.waitForSelector(".sheet.open :text('Waiting for Bob')", { timeout: 8000 }).catch(async () => { console.error("TOAST:", await ann.locator(".toast").allTextContents(), "SHEET:", (await ann.locator(".sheet.open").allTextContents()).join("|").slice(0, 300), "DB:", JSON.stringify(db.tree.duels), JSON.stringify(db.stats.refused.slice(-3))); throw new Error("no waiting sheet"); });
await bob.evaluate(() => { window.__app.live.forget?.({ id: "x", t: 0 }); return window.__app.live.pollInbox(); });
await bob.waitForSelector(".sheet.open :text('invites you to a tower duel')");
await top(bob).locator(".btn:text-is('Accept')").tap();

// both phones: the countdown, then the first floor
await ann.waitForSelector(".duel-screen", { timeout: 20000 });
await bob.waitForSelector(".duel-screen", { timeout: 20000 });
await ann.waitForSelector(".duel-screen .duel-hud .duel-clock", { timeout: 20000 });
await bob.waitForSelector(".duel-screen .duel-hud .duel-clock", { timeout: 20000 });
ok(true, "both phones are in the duel after the countdown");
const hp0 = await ann.evaluate(() => ({ level: window.__duelRun.hero.level, coins: window.__duelRun.hero.coins, floor: window.__duelRun.floor }));
ok(hp0.level === 20 && hp0.floor === 1, "the standard hero is level 20 on floor 1");
const realBefore = await ann.evaluate(() => JSON.stringify({ lvl: window.__app.dungeonSave?.player?.level, coins: window.__app.dungeonSave?.player?.coins, tower: window.__app.dungeonSave?.dungeons?.tower ?? null }));

// Ann answers correctly until two floors are cleared
for (let n = 0; n < 40; n++) {
  const floors = await ann.evaluate(() => window.__duelRun.floors);
  if (floors >= 2) break;
  const ans = await ann.evaluate(() => window.__duelRun.g.battle?.question?.answer ?? null);
  if (!ans) { await ann.waitForTimeout(200); continue; }
  await ann.fill(".answerbar input", ans); await ann.press(".answerbar input", "Enter");
  await ann.waitForTimeout(150);
}
ok((await ann.evaluate(() => window.__duelRun.floors)) >= 2, "Ann cleared two floors");
// Bob sees her floor climb in his HUD (floors are sent one at a time, at least 2.6 s apart)
await bob.waitForFunction(() => /Ann\s*·?\s*[12]|Ann[^0-9]*[12]/.test(document.querySelector(".duel-score")?.textContent ?? ""), null, { timeout: 30000 });
ok(true, "Bob sees Ann's floor in his score line");
const stored = Object.values(db.tree.duels ?? {})[0]?.p ?? {};
ok(Object.values(stored).some((v) => v.floor >= 1), "floors are in the database, one step at a time");

// Bob gives up with nothing cleared; Ann gives up too: Ann wins
await bob.tap(".duel-hud .btn:text-is('Give up')"); await bob.tap(".sheet.open .btn:text-is('Give up')");
await ann.waitForTimeout(800);
await ann.tap(".duel-hud .btn:text-is('Give up')"); await ann.tap(".sheet.open .btn:text-is('Give up')");
await ann.waitForSelector(".duel-center :text('You win')", { timeout: 20000 });
ok(true, "Ann wins with the higher floor");
await bob.waitForSelector(".duel-center :text('Ann wins')", { timeout: 20000 });
ok(true, "Bob sees that Ann wins");
await ann.tap(".duel-center .btn:text-is('Done')"); await bob.tap(".duel-center .btn:text-is('Done')");
await ann.waitForFunction(() => !document.querySelector(".duel-screen"));
const realAfter = await ann.evaluate(() => JSON.stringify({ lvl: window.__app.dungeonSave?.player?.level, coins: window.__app.dungeonSave?.player?.coins, tower: window.__app.dungeonSave?.dungeons?.tower ?? null }));
ok(realBefore === realAfter, "the real hero, coins and tower progress did not change");
await sleepMs(500);
ok(!Object.keys(db.tree.duels ?? {}).length, "the duel is removed from the database afterwards");

ok(errors.length === 0, "no page errors: " + errors.join(" | ").slice(0, 300));
await browser.close(); server.close?.();
function sleepMs(ms) { return new Promise((r) => setTimeout(r, ms)); }
process.exit(process.exitCode ?? 0);
