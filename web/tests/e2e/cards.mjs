// Edit / delete a card: menu on Study and Search, confirmation, undo, edit form; nothing comes back after a sync or "Update words";
// a second phone with the same name gets the deletions and edits from the online copy.
import { chromium, devices } from "playwright";
import { memoryFirestore } from "../fakefirestore.mjs";
import { serve } from "../../tools/serve.mjs";
import { begin } from "../e2e-helpers.mjs";

const server = await serve(4198);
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
  await page.goto("http://localhost:4198/");
  await begin(page, "Devoriah");
  await page.waitForSelector(".card");
  await page.waitForFunction(() => window.__app.cloudStatus !== "off");
  return page;
}

const a = await phone();
const words = () => a.evaluate(() => window.__app.deck.words.map((w) => w.word));
const start = await words();
const first = await a.evaluate(() => window.__app.deck.current.word);
const n0 = start.length;

// delete from Study, cancel first
await a.tap(".card .more-btn");
await a.tap(".sheet.open .list-btn:has-text('Delete card')");
await a.waitForSelector(".sheet.open .btn.danger");
ok((await a.textContent(".sheet.open")).includes("grammar tables and progress go with it"), "the confirmation names what goes with the card");
await a.tap(".sheet.open .btn:has-text('Cancel')");
await a.waitForTimeout(400);
ok((await words()).length === n0, "cancel keeps the card");

await a.tap(".card .more-btn");
await a.tap(".sheet.open .list-btn:has-text('Delete card')");
await a.tap(".sheet.open .btn.danger");
await a.waitForSelector(".toast .toast-act");
ok((await words()).length === n0 - 1 && !(await words()).includes(first), "the card is deleted");
await a.tap(".toast-act");
await a.waitForTimeout(300);
ok((await words()).length === n0 && (await words()).indexOf(first) === start.indexOf(first), "undo puts it back in the same place");

// delete for good, then edit another card
const gone = await a.evaluate(() => window.__app.deck.current.word);
await a.tap(".card .more-btn");
await a.tap(".sheet.open .list-btn:has-text('Delete card')");
await a.tap(".sheet.open .btn.danger");
await a.waitForSelector(".toast .toast-act");
await a.waitForFunction(() => window.__app.cloudStatus === "saved");
await a.tap(".card .more-btn");
await a.tap(".sheet.open .list-btn:has-text('Edit card')");
const areas = a.locator(".sheet.open textarea");
await areas.nth(0).fill("my own meaning");
await areas.nth(1).fill("My own sentence.");
await a.tap(".sheet.open .btn:has-text('Save')");
await a.waitForTimeout(300);
const edited = await a.evaluate(() => ({ w: window.__app.deck.current.word, t: window.__app.deck.current.translation, s: window.__app.deck.current.sentence }));
ok(edited.t === "my own meaning" && edited.s === "My own sentence.", "the edit is saved on the card");
// clear the failed mark of the card
await a.evaluate(() => { const d = window.__app.deck; d.recordFail(d.currentId); d.recordFail(d.currentId); });
await a.tap(".card .more-btn");
ok((await a.locator(".sheet.open").textContent()).includes("Clear failed mark (2×)"), "a failed card offers to clear its failed mark, with the counter");
await a.tap(".sheet.open .list-btn:has-text('Clear failed mark')");
await a.waitForSelector(".toast .toast-act");
ok((await a.evaluate(() => window.__app.deck.current.fails)) === 0, "the counter is back to 0");
await a.tap(".card .more-btn");
ok(!(await a.locator(".sheet.open").textContent()).includes("Clear failed mark"), "a card without failures has no such button");
await a.tap(".sheet.open .list-btn:has-text('Edit card')");
await a.tap(".sheet.open .btn:has-text('Cancel')").catch(() => {});

// delete from Search
await a.tap(".tab:has-text('Search')");
await a.fill("input[type=search]", "a");
await a.waitForSelector(".hit-row .more-btn");
const target = await a.locator(".hit-row").filter({ hasNotText: edited.w }).first().locator("b").textContent();
await a.locator(".hit-row").filter({ hasNotText: edited.w }).first().locator(".more-btn").tap();
await a.tap(".sheet.open .list-btn:has-text('Delete card')");
await a.tap(".sheet.open .btn.danger");
await a.waitForTimeout(400);
ok(!(await a.locator(".hit-row b").allTextContents()).includes(target) && !(await words()).includes(target), "a deleted search result disappears from the list");
await a.waitForFunction(() => window.__app.cloudStatus === "saved");
const remaining = await words();
ok(remaining.length === n0 - 2, "two cards are gone in total");

// reload and "Update words": nothing comes back, the edit stays
await a.reload(); await a.waitForSelector(".card");
ok((await words()).length === n0 - 2, "after a reload the deleted cards are still gone");
const upd = await a.evaluate(async () => { await window.__app.updateWords(); return window.__app.deck.words.map((w) => w.word); });
ok(upd.length === n0 - 2, "Update words does not bring deleted cards back");
ok(await a.evaluate((w) => window.__app.deck.words.find((x) => x.word === w).translation === "my own meaning", edited.w), "Update words keeps the edited meaning");

// the second phone gets all of it from the online copy
const b = await phone();
await b.waitForFunction((n) => window.__app.deck.words.length === n, n0 - 2, { timeout: 8000 });
ok(await b.evaluate((w) => window.__app.deck.words.find((x) => x.word === w).translation === "my own meaning", edited.w), "the other phone gets the edit");
ok(!(await b.evaluate(() => window.__app.deck.words.map((w) => w.word))).includes(gone), "and the deletion");

// adding a deleted word again brings it back for good (also after a sync)
const r = await a.evaluate(async (w) => {
  const res = await window.__app.addWords(JSON.stringify({ words: [{ word: w, translation: "again" }], verbs: [], nouns: [], adjectives: [], examples: {}, sentences: [] }));
  await window.__app.syncCloud();
  return { errors: res.errors, has: window.__app.deck.words.some((x) => x.word === w), restore: window.__app.ops.some((o) => o.op === "restore" && o.word === w) };
}, gone);
ok(r.errors.length === 0 && r.has && r.restore, "adding a deleted word again brings it back " + JSON.stringify(r.errors));
ok(errors.length === 0, "no page errors " + errors.join("|"));
await browser.close(); server.close();
