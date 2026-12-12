// Progress (levels and fails) follows the name to another phone; the newer change of a card wins.
import { chromium, devices } from "playwright";
import { memoryFirestore } from "../fakefirestore.mjs";
import { serve } from "../../tools/serve.mjs";
import { begin } from "../e2e-helpers.mjs";

const server = await serve(4200);
const browser = await chromium.launch();
const errors = [];
const ok = (c, msg) => { if (!c) { console.error("FAIL:", msg); process.exitCode = 1; } else console.log("ok  ", msg); };
const fs = memoryFirestore();
async function phone() {
  const ctx = await browser.newContext({ ...devices["Pixel 7"], serviceWorkers: "block" });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && !/404|400/.test(m.text()) && errors.push(m.text()));
  await page.route("**/firebase-config.json", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ projectId: "demo", apiKey: "KEY" }) }));
  await page.route("https://firestore.googleapis.com/**", fs.route);
  await page.route("https://identitytoolkit.googleapis.com/**", fs.route);
  await page.route("https://securetoken.googleapis.com/**", fs.route);
  await page.goto("http://localhost:4200/");
  await begin(page, "Devoriah");
  await page.waitForSelector(".card");
  await page.waitForFunction(() => window.__app.cloudStatus === "saved");
  return page;
}
const level = (p, i) => p.evaluate((n) => { const w = window.__app.deck.words[n]; return [w.word, w.level, w.fails]; }, i);

const a = await phone();
const word0 = await a.evaluate(() => window.__app.deck.words[0].word);
await a.evaluate(() => { const w = window.__app.deck.words[0]; w.level = 2; w.fails = 3; window.__app.saveWords(); });
await a.evaluate(() => window.__app.syncCloud());
const online = JSON.parse(fs.docs.get("devoriah__pl-en").progress);
ok(online[word0]?.[0] === 2 && online[word0]?.[1] === 3, "a changed card is sent online");
ok(Object.keys(online).length === 1, "cards nobody touched are not sent");

const b = await phone();
ok((await level(b, 0)).join() === [word0, 2, 3].join(), "the other phone gets the level and the fails");

// the newer change wins in both directions
await b.evaluate(() => { const w = window.__app.deck.words[0]; w.level = 3; w.fails = 0; window.__app.saveWords(); });
await b.evaluate(() => window.__app.syncCloud());
await a.evaluate(() => window.__app.syncCloud());
ok((await level(a, 0)).join() === [word0, 3, 0].join(), "the first phone takes the newer change");
await a.reload(); await a.waitForSelector(".card");
ok((await level(a, 0)).join() === [word0, 3, 0].join(), "and keeps it after a reload (no older copy comes back)");

// answering cards does not sync on every answer
const before = fs.stats.patches;
await a.evaluate(() => { for (let i = 1; i < 6; i++) { window.__app.deck.words[i].level = 1; window.__app.saveWords(); } });
await new Promise((r) => setTimeout(r, 500));
ok(fs.stats.patches === before, "changes are sent together a little later, not on every answer");
await a.evaluate(() => window.__app.syncCloud());
ok(fs.stats.patches > before && Object.keys(JSON.parse(fs.docs.get("devoriah__pl-en").progress)).length === 6, "then all of them go in one go");
ok(errors.length === 0, "no page errors " + errors.join("|"));
await browser.close(); server.close();
