// The first companion comes with a short explanation and a choice; later ones are bought at once.
import { chromium, devices } from "playwright";
import { serve } from "../../tools/serve.mjs";

const server = await serve(4219);
const browser = await chromium.launch();
const page = await (await browser.newContext({ ...devices["Pixel 7"], serviceWorkers: "block" })).newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const ok = (c, msg) => { if (!c) { console.error("FAIL:", msg); process.exitCode = 1; } else console.log("ok  ", msg); };
const ev = (f, a) => page.evaluate(f, a);
const scr = ".screen:not([hidden])";

await page.goto("http://localhost:4219/");
await page.waitForSelector(".welcome input");
await page.fill(".welcome input", "Devoriah"); await page.tap(".welcome .btn.primary");
await page.waitForSelector(".card");
await page.tap(".tab:has-text('Dungeon')");
await page.waitForSelector(`${scr} .hero-pick`);
await page.tap(`${scr} .hero-pick >> nth=0`);
await page.waitForSelector(`${scr} .hero-panel`);
await ev(() => { const g = window.__app.game; g.player.level = 9; g.player.coins = 6000; g.save(); });
await page.tap(".tab:has-text('Study')"); await page.tap(".tab:has-text('Dungeon')");
await page.waitForSelector(`${scr} .hero-panel`);
await page.tap(`${scr} .btn:has-text('Shop')`);
await page.waitForSelector(`${scr} .shop-item`);

const buyPixie = async () => { await page.locator(`${scr} .shop-item:has-text('Pixie') .btn.primary`).dispatchEvent("click"); };
await buyPixie();
await page.waitForSelector(".sheet.open");
if (process.env.SHOT) { await page.waitForTimeout(500); await page.screenshot({ path: process.env.SHOT }); }
const text = await page.textContent(".sheet.open");
ok(text.includes("Adopting a companion") && text.includes("Pet care") && text.includes("hungrier when you fight") && text.includes("moods"), "the first purchase explains how a companion works");
ok(await ev(() => !window.__app.game.inventory.owned.has("pixie")), "nothing is bought before the choice");
await page.tap(".sheet.open .btn:has-text('Not now')");
await page.waitForSelector(".sheet.open", { state: "detached" });
ok(await ev(() => !window.__app.game.inventory.owned.has("pixie") && window.__app.game.player.coins === 6000), "'Not now' keeps the coins and buys nothing");

await buyPixie();
await page.waitForSelector(".sheet.open");
await page.tap(".sheet.open .btn.primary:has-text('Adopt it')");
await page.waitForSelector(".sheet.open", { state: "detached" });
ok(await ev(() => window.__app.game.inventory.owned.has("pixie") && window.__app.game.player.coins === 5100), "'Adopt it' buys the companion for its price");

await page.locator(`${scr} .shop-item:has-text('Hawk') .btn.primary`).dispatchEvent("click");
await page.waitForTimeout(300);
ok((await page.locator(".sheet.open").count()) === 0 && await ev(() => window.__app.game.inventory.owned.has("hawk")), "the second companion is bought at once, without the explanation");
ok(errors.length === 0, "no page errors " + errors.join(" | "));
await browser.close(); server.close?.();
