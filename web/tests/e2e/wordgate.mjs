// Each dungeon asks for more words: 20, 30, 40 ... and 50 for the Endless Tower.
import { chromium, devices } from "playwright";
import { serve } from "../../tools/serve.mjs";

const server = await serve(4210);
const browser = await chromium.launch();
const errors = [];
const ok = (c, msg) => { if (!c) { console.error("FAIL:", msg); process.exitCode = 1; } else console.log("ok  ", msg); };
const ctx = await browser.newContext({ ...devices["Pixel 7"], serviceWorkers: "block" });
const page = await ctx.newPage();
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => m.type() === "error" && !/404/.test(m.text()) && errors.push(m.text()));
const scr = ".screen:not([hidden])";
await page.goto("http://localhost:4210/");
await page.waitForSelector(".welcome input, .card");
if (await page.isVisible(".welcome")) { await page.fill(".welcome input", "Devoriah"); await page.tap(".welcome .btn.primary"); }
await page.waitForSelector(".card");
await page.evaluate(() => { const a = window.__app; a.deck.words.length = 35; a.deck.setMode("all"); });   // 35 words
await page.tap(".tab:has-text('Dungeon')");
await page.waitForSelector(`${scr} .hero-pick, ${scr} .chips`);
if (await page.$(`${scr} .hero-pick`)) { await page.tap(`${scr} .hero-pick >> nth=0`); await page.waitForSelector(`${scr} .hero-panel`); await page.waitForTimeout(300); }
await page.evaluate(() => { const g = window.__app.game; g.player.level = 40; g.player.coins = 99; for (const k of ["cellar", "forest", "library", "citadel", "cathedral"]) { g.progress[k].completed = true; } g.save(); });
await page.tap(".tab:has-text('Study')"); await page.tap(".tab:has-text('Dungeon')");
await page.waitForSelector(`${scr} .chips`);
const chip = (n) => page.locator(`${scr} .chip:has-text("${n}")`);
const locked = async (n) => (await chip(n).locator("img[src*='map_locked']").count()) > 0 || (await chip(n).textContent()).includes("🔒");
ok(!(await locked("Forest")), "30 words: the second dungeon is open with 35 words");
ok(await locked("Library"), "40 words needed for the third: locked with 35");
await chip("Library").tap();
ok((await page.textContent(`${scr} .panel:has(h2)`)).includes("Needs 40 words, you have 35."), "the dungeon page says how many words it needs");
await page.tap(`${scr} .dg-tabs .seg-btn:has-text("Challenges")`);
await page.locator(`${scr} .ch-card:has-text("Endless Tower")`).waitFor();
ok((await page.textContent(`${scr} .ch-card:has-text("Endless Tower")`)).includes("Needs 50 words, you have 35."), "the Endless Tower asks for 50");
await page.evaluate(() => { window.__app.deck.words.length = 35; window.__app.deck.setMode("all"); });
await browser.close(); server.close();
if (errors.length) { console.error("errors:", errors); process.exitCode = 1; }
