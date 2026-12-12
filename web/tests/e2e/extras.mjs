// Statistics add up over phones; the newer dungeon save (and the hero) follows the name.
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
await a.evaluate(() => { window.__app.recordSession(10, 6, 4); window.__app.chooseHero("f"); window.__app.resetGame({ marker: 1 }); });
await a.evaluate(() => window.__app.syncCloud());
const doc = fs.docs.get("devoriah__pl-en");
ok(Object.keys(JSON.parse(doc.stats)).length === 1 && Object.values(JSON.parse(doc.stats))[0].cards_reviewed === 10, "this phone's counters go online under its own name");
ok(JSON.parse(doc.dungeon).save.marker === 1 && JSON.parse(doc.dungeon).hero === "f", "the dungeon save and the hero go online");

const b = await phone();
const sb = await b.evaluate(() => ({ ...window.__app.stats, save: window.__app.dungeonSave, hero: window.__app.hero }));
ok(sb.cards_reviewed === 10 && sb.sessions === 1 && sb.save?.marker === 1 && sb.hero === "f", "the other phone gets the statistics, the save and the hero");

await b.evaluate(() => { window.__app.recordSession(5, 5, 0); });
await b.evaluate(() => window.__app.syncCloud());
await a.evaluate(() => window.__app.syncCloud());
const sa = await a.evaluate(() => window.__app.stats);
ok(sa.cards_reviewed === 15 && sa.sessions === 2, "counters of both phones add up");
await a.evaluate(() => window.__app.syncCloud()); await b.evaluate(() => window.__app.syncCloud());
ok((await b.evaluate(() => window.__app.stats.cards_reviewed)) === 15 && (await a.evaluate(() => window.__app.stats.cards_reviewed)) === 15, "and nothing is counted twice");

await new Promise((r) => setTimeout(r, 20));
await b.evaluate(() => window.__app.resetGame({ marker: 2 }));
await b.evaluate(() => window.__app.syncCloud());
await a.evaluate(() => window.__app.syncCloud());
ok((await a.evaluate(() => window.__app.dungeonSave))?.marker === 2, "the newer dungeon save wins");
await a.reload(); await a.waitForSelector(".card");
ok((await a.evaluate(() => window.__app.dungeonSave))?.marker === 2 && (await a.evaluate(() => window.__app.stats.cards_reviewed)) === 15, "and is kept after a reload");
ok(errors.length === 0, "no page errors " + errors.join("|"));
await browser.close(); server.close();
