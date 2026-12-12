// Hazard dungeons: the page explains the danger, the door asks before you go in unprotected, the shop sells the potion.
import { chromium, devices } from "playwright";
import { serve } from "../../tools/serve.mjs";

const shots = process.argv[2];
const server = await serve(4209);
const browser = await chromium.launch();
const errors = [];
const ok = (c, msg) => { if (!c) { console.error("FAIL:", msg); process.exitCode = 1; } else console.log("ok  ", msg); };
const ctx = await browser.newContext({ ...devices["Pixel 7"], deviceScaleFactor: 2, serviceWorkers: "block" });
const page = await ctx.newPage();
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => m.type() === "error" && !/404/.test(m.text()) && errors.push(m.text()));
const scr = ".screen:not([hidden])";
await page.goto("http://localhost:4209/");
await page.waitForSelector(".welcome input, .card");
if (await page.isVisible(".welcome")) { await page.fill(".welcome input", "Devoriah"); await page.tap(".welcome .btn.primary"); }
await page.waitForSelector(".card");
await page.tap(".tab:has-text('Dungeon')");
await page.waitForSelector(`${scr} .hero-pick`);
await page.tap(`${scr} .hero-pick >> nth=0`);
await page.waitForSelector(`${scr} .hero-panel`);
await page.waitForTimeout(300);
await page.evaluate(() => { const g = window.__app.game; g.player.level = 14; g.player.coins = 500; g.progress.citadel.completed = true; g.save(); });
const reopen = async () => { await page.tap(".tab:has-text('Study')"); await page.tap(".tab:has-text('Dungeon')"); await page.waitForSelector(`${scr} .chips`); };
await reopen();

await page.tap(`${scr} .chip:has-text("Cathedral")`);
const panel = await page.textContent(`${scr} .panel:has(.hazard)`);
ok(panel.includes("Flooded halls") && panel.includes("3% of your health after every question"), "the Cathedral page explains the water");
ok(panel.includes("You have no Breathing Potion") && panel.includes("80 coins"), "and says what the potion costs");
if (shots) await page.screenshot({ path: `${shots}/hazard-panel.png` });
await page.tap(`${scr} .btn:has-text("Begin")`);
await page.waitForSelector(".sheet");
const sheet = await page.textContent(".sheet");
ok(sheet.includes("Enter without protection?") && sheet.includes("Breathing Potion"), "starting without the potion asks first");
await page.waitForTimeout(600);
if (shots) await page.screenshot({ path: `${shots}/hazard-door.png` });
await page.tap(".sheet .btn:has-text('Open the shop')");
await page.waitForSelector(`${scr} .shop-item`);
const shopText = (await page.locator(`${scr} .shop-item`).allTextContents()).join(" | ");
ok(shopText.includes("Breathing Potion") && shopText.includes("80"), "the shop sells the Breathing Potion for 80 coins");
await page.evaluate(() => { const g = window.__app.game; g.buy("breathing_potion"); g.save(); });
await page.tap(`${scr} .btn:has-text('Map')`);
await page.waitForSelector(`${scr} .chips`);
await page.tap(`${scr} .chip:has-text("Cathedral")`);
ok((await page.textContent(`${scr} .panel:has(.hazard)`)).includes("You carry 1"), "after buying, the page says you carry one");
await page.tap(`${scr} .btn:has-text("Begin")`);
await page.waitForSelector(`${scr} .answerbar .text-in`);
ok((await page.locator(".sheet").count()) === 0, "with the potion there is no question at the door");
ok((await page.evaluate(() => window.__app.game.inventory.count("breathing_potion"))) === 0, "the potion was used at the door");
ok(await page.evaluate(() => window.__app.game.battle.hazard === null), "the fight has no water");
await page.waitForSelector(".toast");
ok((await page.textContent(".toast")).includes("You are protected"), "a message says you are protected");
await page.tap(`${scr} .btn:has-text("Leave")`);
await browser.close(); server.close();
if (errors.length) { console.error("errors:", errors); process.exitCode = 1; }
