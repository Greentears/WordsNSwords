// Honour titles and the Streak Freeze on an emulated phone.
import { chromium, devices } from "playwright";
import { serve } from "../../tools/serve.mjs";

const shots = process.argv[2];
const server = await serve(4212);
const browser = await chromium.launch();
const ctx = await browser.newContext({ ...devices["Pixel 7"] });
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
const ok = (c, msg) => { if (!c) { console.error("FAIL:", msg); process.exitCode = 1; } else console.log("ok  ", msg); };
const ev = (f, a) => page.evaluate(f, a);
const scr = ".screen:not([hidden])";

await page.goto("http://localhost:4212/");
await page.waitForSelector(".welcome input, .card");
if (await page.isVisible(".welcome")) { await page.fill(".welcome input", "Devoriah"); await page.tap(".welcome .btn.primary"); }
await page.waitForSelector(".card");
await page.tap(".tab:has-text('Dungeon')");
await page.waitForSelector(`${scr} .hero-pick`);
await page.tap(`${scr} .hero-pick >> nth=0`);
await page.waitForSelector(`${scr} .hero-panel`);

// the title sits between the name and the health bar
const order = await ev(() => [...document.querySelectorAll(".dg:not([hidden]) .hero-info > *")].map((e) => e.className.split(" ")[0]));
ok(order[0] === "hero-name" && order[1] === "title-line" && order[2] === "bar", "title under the name, above the health: " + order.join(","));
ok((await page.textContent(`${scr} .hero-info .title-line`)).includes("Novice") && (await page.textContent(`${scr} .hero-info .title-line`)).includes("▾"), "a new hero is a Novice, and the title looks like a button (▾)");
ok((await page.$$(`${scr} .hero-info .title-line .ndot`)).length === 0, "no dot while there is nothing new to wear");

// the list of titles: locked ones show how to earn them, an earned one can be chosen
await ev(() => { const g = window.__app.game; g.player.level = 5; g.stats.monsters_defeated = 60; g.save(); });
await page.waitForTimeout(600);
await page.reload(); await page.waitForSelector(".card"); await page.tap(".tab:has-text('Dungeon')"); await page.waitForSelector(`${scr} .hero-panel`);
ok((await ev(() => window.__app.game.titles.earned.includes("squire"))), "Squire is earned and saved");
ok((await page.$$(`${scr} .hero-info .title-line .ndot`)).length === 1, "a dot on the title says there is a new title to look at");
await page.tap(`${scr} .hero-info .title-line`);
await page.waitForSelector(".sheet .title-row");
ok((await page.$$(".sheet .title-row .new-tag")).length >= 1, "the new titles are tagged New! in the list");
ok((await page.$$(`${scr} .hero-info .title-line .ndot`)).length === 0, "opening the list clears the dot");
const rows = await page.$$eval(".sheet .title-row", (r) => r.map((x) => ({ text: x.textContent, off: x.disabled })));
ok(rows.length >= 2 && rows.every((r) => !r.off) && !rows.some((r) => r.text.includes("Relentless")), "only earned titles are listed (" + rows.length + ")");
ok(rows.some((r) => r.text.includes("Squire")), "Squire can be chosen");
await page.tap(".sheet .title-row:has-text('Squire')");
await page.waitForSelector(`${scr} .hero-info .title-line:has-text('Squire')`);
ok(true, "choosing Squire changes the title under the name");
await page.waitForTimeout(600);
await page.reload(); await page.waitForSelector(".card"); await page.tap(".tab:has-text('Dungeon')"); await page.waitForSelector(`${scr} .hero-panel`);
console.log(await page.textContent(`${scr} .hero-info .title-line`), await ev(() => JSON.stringify(window.__app.game.titles)));
ok((await page.textContent(`${scr} .hero-info .title-line`)).includes("Squire"), "the choice is remembered");
ok((await page.$$(`${scr} .hero-info .title-line .ndot`)).length === 0, "and the dot stays away after a reload");

// next to the name and level on the stats and the gear screens
await ev(() => { window.__app.game.player.stat_points = 1; });
await page.tap(`${scr} .btn:has-text('Stats')`);
await page.waitForTimeout(300);
const onStats = await page.waitForSelector(`${scr} .name-line .title-line`, { timeout: 2000 }).then(() => true).catch(() => false);
ok(onStats && (await page.textContent(`${scr} .name-line`)).includes("Squire"), "stats screen: title next to the name and level");
await page.tap(`${scr} .btn:has-text('Map')`).catch(() => {});

// the achievements screen shows everything, locked ones hide their name
await page.tap(`${scr} .btn[aria-label='Achievements']`);
await page.waitForSelector(`${scr} .title-row`);
const aw = await page.$$eval(`${scr} .title-row`, (r) => r.map((x) => ({ text: x.textContent, off: x.disabled })));
ok(aw.length === 24 && aw.some((r) => r.off && r.text.includes("???") && r.text.includes("0 / 10")) && aw.some((r) => !r.off && r.text.includes("Squire")), "achievements: all 24, locked ones hidden behind ???");
await page.tap(`${scr} .title-row:has-text('Monster Hunter')`);
await page.waitForSelector(`${scr} .name-line .title-line:has-text('Monster Hunter')`);
ok(true, "wearing a title from the achievements screen");
// the bestiary: every monster kind, unknown ones hidden, a met one opens its page
await page.evaluate(() => { const g = window.__app.game; g.bestiary.wolf = 12; g.save(); });
await page.tap(`${scr} .btn:has-text('Bestiary')`);
await page.waitForSelector(`${scr} .bs-grid .bs-tile`);
const kinds = await page.evaluate(() => window.__app.game.bestiaryList().length);
if (process.argv[2]) await page.screenshot({ path: `${process.argv[2]}/bestiary.png` });
ok((await page.locator(`${scr} .bs-tile`).count()) === kinds && kinds >= 30, "the bestiary has a tile for every monster");
ok((await page.locator(`${scr} .bs-tile.unknown`).count()) === kinds - 1 && (await page.textContent(`${scr} .bs-tile:not(.unknown)`)).includes("★★☆"), "unmet monsters are hidden; the met one shows two stars for 12 wins");
ok((await page.textContent(`${scr} .panel`)).includes("Met: 1 of"), "the page counts the monsters met");
await page.tap(`${scr} .bs-tile:not(.unknown)`);
await page.waitForSelector(".sheet .bs-detail");
const detail = await page.textContent(".sheet .bs-detail");
ok(detail.includes("Defeated: 12") && detail.includes("Found in:"), "a met monster shows its record and where it lives");
await page.keyboard.press("Escape").catch(() => {});
await page.evaluate(() => document.querySelector(".sheet-backdrop")?.click());
await page.tap(`${scr} .btn:has-text('Back')`);
await page.waitForSelector(`${scr} .title-row`);
await page.tap(`${scr} .btn:has-text('Map')`);
await page.waitForSelector(`${scr} .hero-panel`);

// the Streak Freeze: in the shop, once a week, and it shows in the bag
await ev(() => { window.__app.game.player.coins = 2000; window.__app.game.save(); });
await page.tap(`${scr} .btn:has-text('Shop')`);
await page.waitForSelector(`${scr} .shop-item:has-text('Streak Freeze')`);
await page.tap(`${scr} .shop-item:has-text('Streak Freeze') .btn`);
await page.waitForTimeout(200);
ok((await ev(() => window.__app.game.inventory.count("streak_freeze"))) === 1, "bought one Streak Freeze");
ok((await page.textContent(`${scr} .shop-item:has-text('Streak Freeze') .btn`)).includes("Already bought this week"), "a second one is refused this week");
await page.waitForTimeout(150);
await page.reload(); await page.waitForSelector(".card");
ok((await ev(() => window.__app.game.inventory.count("streak_freeze"))) === 1 && (await ev(() => Object.keys(window.__app.game.limits).length)) === 1, "the purchase and the weekly limit survive a reload");

ok(errors.length === 0, "no errors " + errors.join(" | "));
await browser.close(); server.close();
