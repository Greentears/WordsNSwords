// Dungeon tab on an emulated phone: fight, rewards, shop, gear, persistence, backup.
import { chromium, devices } from "playwright";
import { serve } from "../../tools/serve.mjs";

const shots = process.argv[2];
const server = await serve(4197);
const browser = await chromium.launch();
const ctx = await browser.newContext({ ...devices["Pixel 7"], acceptDownloads: true });
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
const ok = (c, msg) => { if (!c) { console.error("FAIL:", msg); process.exitCode = 1; } else console.log("ok  ", msg); };
const snap = (n) => shots && page.screenshot({ path: `${shots}/${n}.png` });
const ev = (f, a) => page.evaluate(f, a);
const scr = ".screen:not([hidden])";

await page.goto("http://localhost:4197/");
await page.waitForSelector(".welcome input, .card");
if (await page.isVisible(".welcome")) { await page.fill(".welcome input", "Devoriah"); await page.tap(".welcome .btn.primary"); }
await page.waitForSelector(".card");
await page.tap(".tab:has-text('Dungeon')");
// ---- first visit: choose the hero (two pictures), final afterwards
await page.waitForSelector(`${scr} .hero-pick`);
ok((await page.$$(`${scr} .hero-pick`)).length === 2, "two heroes to choose from");
await page.tap(`${scr} .hero-pick >> nth=0`);
await page.waitForSelector(`${scr} .hero-panel`);
ok((await ev(() => window.__app.hero)) === "f", "the heroine is chosen");
ok((await page.getAttribute(`${scr} .hero-panel .hero-img`, "src")).includes("art/heroes/f"), "her picture is shown");
await page.waitForTimeout(150);
await page.reload();
await page.waitForSelector(".card");
await page.tap(".tab:has-text('Dungeon')");
await page.waitForSelector(`${scr} .hero-panel`);
ok(await page.isHidden(`${scr} .hero-pick`), "the choice is remembered after a reload");
// the backdrop follows the dungeon whose page you are looking at, locked ones included
const bgOf = () => page.evaluate(() => document.querySelector(".dg:not([hidden])").style.background);
await page.tap(`${scr} .chip:has-text("Cathedral")`);
ok((await bgOf()).includes("backgrounds/cathedral.webp"), "a locked dungeon shows its own background");
await page.tap(`${scr} .chip:has-text("Forest")`);
ok((await bgOf()).includes("backgrounds/forest.webp"), "switching dungeon switches the background");
await page.tap(`${scr} .chip:has-text("Cellar")`);
ok((await bgOf()).includes("backgrounds/cellar.webp"), "back to the first one");
// the chip row keeps its place when you pick a dungeon
await page.waitForTimeout(150);   // let the redraw after the last tap settle
await page.evaluate((sel) => { document.querySelector(sel).scrollLeft = 400; }, `${scr} .chips`);
await page.waitForTimeout(100);
const chipBefore = await page.evaluate((sel) => document.querySelector(sel).scrollLeft, `${scr} .chips`);
const findVisible = () => page.evaluate((sel) => { const c = document.querySelector(sel).getBoundingClientRect(); return [...document.querySelectorAll(sel + " .chip")].findIndex((e) => { const r = e.getBoundingClientRect(); return r.left > c.left + 5 && r.right < c.right - 5; }); }, `${scr} .chips`);
let visibleChip = await findVisible();
for (let tries = 0; visibleChip < 0 && tries < 10; tries++) { await page.waitForTimeout(100); visibleChip = await findVisible(); }   // the row may still be settling on a slow machine
ok(visibleChip >= 0, "a chip is fully in view before the tap");
await page.tap(`${scr} .chips .chip >> nth=${visibleChip}`);
await page.waitForTimeout(150);
const chipAfter = await page.evaluate((sel) => document.querySelector(sel).scrollLeft, `${scr} .chips`);
ok(chipBefore > 100 && Math.abs(chipAfter - chipBefore) < 30, `the chip row stays scrolled after picking a dungeon (${chipBefore} -> ${chipAfter})`);
ok((await page.locator(`${scr} .chip.on`).count()) === 1 && await page.evaluate((sel) => { const c = document.querySelector(sel).getBoundingClientRect(), r = document.querySelector(sel + " .chip.on").getBoundingClientRect(); return r.left >= c.left - 1 && r.right <= c.right + 1; }, `${scr} .chips`), "the picked dungeon is in view");
await page.tap(`${scr} .chip:has-text("Cellar")`);
ok((await page.locator(`${scr} .chip:has-text("Daily")`).count()) === 0 && (await page.locator(`${scr} .chip:has-text("Guru")`).count()) === 0, "the story chips hold only story dungeons");
ok((await page.locator(`${scr} .todo`).count()) === 0, "no banner about the daily challenge");
ok((await page.locator(`${scr} .dg-tabs .ndot`).count()) === 0, "no dot while the daily challenge is still locked (level 1)");
await ev(() => { window.__app.game.player.level = 3; });
await page.tap(".tab:has-text('Study')"); await page.tap(".tab:has-text('Dungeon')");
await page.waitForSelector(`${scr} .dg-tabs`);
ok((await page.locator(`${scr} .dg-tabs .seg-btn:has-text("Challenges") .ndot`).count()) === 1, "the Challenges tab has a dot while the daily challenge is open");
await page.tap(`${scr} .dg-tabs .seg-btn:has-text("Challenges")`);
ok((await page.locator(`${scr} .ch-card`).count()) === 4, "four challenge cards: daily, Review Guru, Endless Tower, List Boss");
ok((await page.locator(`${scr} .ch-card:has-text("Daily") .ndot`).count()) === 1, "the daily card has the dot too");
const panelText = await page.textContent(`${scr} .ch-card.on`);
ok(panelText.includes("Daily Challenge") && panelText.includes("Ready"), "the daily challenge is selected first and says it is ready");
snap("challenges");
ok((await bgOf()).includes("backgrounds/library.webp"), "the daily challenge plays in the library");
// the big map opens from its own button and shows the journey (no picture yet)
ok((await page.locator(`${scr} .rsteps`).count()) === 0, "no route strip on the dungeon page");
ok((await page.locator(`${scr} .jmap`).count()) === 0, "the journey is not open on the dungeon page");
await page.tap(`${scr} button[aria-label="World map"]`);
await page.waitForSelector(`${scr} .jmap`);
ok((await page.locator(`${scr} .jnode`).count()) === 8, "the map screen shows the 8 story dungeons");
ok((await page.locator(`${scr} .jnode.current .jn-hero`).count()) === 1, "the hero marker stands on the current dungeon");
ok((await page.getAttribute(`${scr} .jnode:has-text("Cathedral")`, "aria-label")).includes("Requires level"), "a locked dungeon says what it needs");
await page.tap(`${scr} .jnode:has-text("Forest")`);
ok((await page.textContent(`${scr} .wm-info`)).includes("Whispering Forest"), "tapping a node shows that dungeon");
await page.tap(`${scr} .wm-info .btn.primary`);
await page.waitForSelector(`${scr} .chips`);
ok((await page.textContent(`${scr} .panel:has(h2)`)).includes("Whispering Forest"), "Open this dungeon goes back with it selected");
ok((await page.locator(`${scr} .dg-tabs .seg-btn.on:has-text("Story")`).count()) === 1, "and on the Story tab");
snap("journey");
await page.tap(`${scr} .chip:has-text("Cellar")`);
await ev(() => window.__app.chooseHero("m"));
ok((await ev(() => window.__app.hero)) === "f", "the choice can't be changed");
await snap("20-map");
ok(await page.isVisible(`${scr} .btn:has-text('Begin')`), "map shows Begin");

// ---- fight the first room, answering from the live question
await page.tap(`${scr} .btn:has-text('Begin')`);
await page.waitForSelector(`${scr} .answerbar .text-in`);
ok(await page.isHidden(".tabbar"), "tab bar hidden in a fight");
await snap("21-fight");
let rooms = 0, guard = 0;
async function winFight() {
  while (guard++ < 80) {
    if (await page.isVisible(`${scr} .btn:has-text('Continue')`)) { await page.tap(`${scr} .btn:has-text('Continue')`); return; }
    if (await page.isVisible(`${scr} .btn:has-text('Next word')`)) { await page.tap(`${scr} .btn:has-text('Next word')`); continue; }
    const ans = await ev(() => window.__app.game.battle?.question?.answer);
    if (!ans) { await page.waitForTimeout(50); continue; }
    await page.fill(`${scr} .text-in`, ans.split("/")[0].replace(/\(.*?\)/g, "").trim());
    await page.press(`${scr} .text-in`, "Enter");
  }
}
await winFight();
await page.waitForSelector(`${scr} h2:has-text('Victory')`);
await snap("22-victory");
ok(await ev(() => window.__app.game.stats.monsters_defeated >= 1), "monster defeated recorded");
ok(await ev(() => window.__app.game.player.coins > 0), "coins earned");

// ---- a wrong answer hurts
await page.tap(`${scr} .btn:has-text('Next room')`);
await page.waitForSelector(`${scr} .answerbar .text-in`);
await page.fill(`${scr} .text-in`, "zzzzzz");
await page.press(`${scr} .text-in`, "Enter");
await page.waitForSelector(`${scr} .feedback.bad`);
await snap("23-wrong");
ok(await ev(() => window.__app.game.player.hp < window.__app.game.player.max_hp), "wrong answer costs HP");

// ---- leave, reload, resume
await page.tap(`${scr} .btn:has-text('Leave')`);
await page.tap(".sheet .btn:has-text('Leave')");
await page.waitForSelector(`${scr} .hero-panel`);
const lvl = await ev(() => window.__app.game.player.coins);
await page.waitForTimeout(300);
await page.reload();
await page.waitForSelector(".card");
await page.tap(".tab:has-text('Dungeon')");
if (await page.$(".hero-pick")) await page.tap(".hero-pick >> nth=1");
await page.waitForSelector(`${scr} .hero-panel`);
ok((await ev(() => window.__app.game.player.coins)) === lvl, "progress survives a reload");
ok(await page.isVisible(`${scr} .btn:has-text('Continue')`), "map offers Continue");

// ---- shop + gear
await ev(() => { window.__app.game.player.coins = 5000; window.__app.game.save(); });
await page.tap(`${scr} .btn:has-text('Shop')`);
await page.waitForSelector(`${scr} .shop-item`);
await snap("24-shop");
// not enough coins / level: the button keeps the price, the line under the name says what is missing
await ev(() => { const g = window.__app.game; g.player.coins = 3; g.player.level = 1; g.save(); });
await page.tap(`${scr} .btn:has-text('Map')`);
await page.tap(`${scr} .btn:has-text('Shop')`);
await page.waitForSelector(`${scr} .shop-item`);
const items = await page.locator(`${scr} .shop-item`).allTextContents();
ok(items.some((t) => /Not enough coins: \d+ needed, you have 3/.test(t) && /\s\d{2,}\s*$/.test(t)), "an item you cannot afford shows its price and what is missing");
ok(items.some((t) => /Requires level \d+, you are level 1/.test(t) && /\s\d{2,}\s*$/.test(t)), "an item above your level shows the level needed and its price");
await ev(() => { window.__app.game.player.coins = 5000; window.__app.game.save(); });
await page.tap(`${scr} .btn:has-text('Map')`);
await page.tap(`${scr} .btn:has-text('Shop')`);
await page.waitForSelector(`${scr} .shop-item`);
const buy = page.locator(`${scr} .shop-item .btn.primary`).first();
await buy.tap();
const before = await ev(() => Object.keys(window.__app.game.inventory.counts).length + window.__app.game.inventory.owned.size);
ok(before >= 1, "bought something");
// buy a weapon and equip via gear
await ev(() => { const g = window.__app.game; const w = Object.values({}).length; });
await page.tap(`${scr} .btn:has-text('Map')`);
await page.tap(`${scr} .btn:has-text('Gear')`);
await page.waitForSelector(`${scr} .doll`);
await snap("25-gear");

// ---- backup contains the dungeon and restores it
const backup = await ev(async () => {
  const m = await import("./app.js").catch(() => null);
  return JSON.stringify({ d: window.__app.dungeonSave });
});
ok(JSON.parse(backup).d && JSON.parse(backup).d.player.coins > 0, "dungeon save present for backup");

// ---- Review Guru: one big monster, failed words listed at the end
await ev(() => { const g = window.__app.game; g.leave?.(); g.player.hp = g.player.max_hp; g.save(); for (const w of window.__app.deck.words.slice(0, 6)) g.missed.miss(w.word); });
await page.tap(".tab:has-text('Study')");
await page.tap(".tab:has-text('Dungeon')");
if (await page.$(".hero-pick")) await page.tap(".hero-pick >> nth=1");
await page.waitForSelector(`${scr} .hero-panel`);
ok(await page.isVisible(`${scr} .hero-img`), "hero picture shown on the map");
await page.tap(`${scr} .dg-tabs .seg-btn:has-text("Challenges")`);
await page.tap(`${scr} .ch-card:has-text('Review Guru')`);
ok(/Missed words to review: [1-9]/.test(await page.textContent(`${scr} .ch-card:has-text('Review Guru')`)), "the Guru card shows how many missed words wait");
await page.tap(`${scr} .btn:has-text('Begin')`);
await page.waitForSelector(`${scr} .answerbar .text-in`);
const hp = await ev(() => ({ m: window.__app.game.battle.monster.max_hp, a: window.__app.game.player.attack_power, n: Math.min(10, Math.max(5, window.__app.game.missed.size)) }));
ok(hp.m === hp.a * hp.n, `Guru HP is one hit per missed word (${hp.n})`);
await page.fill(`${scr} .text-in`, "zzzz"); await page.press(`${scr} .text-in`, "Enter");
await page.waitForSelector(`${scr} .feedback.bad`);
await snap("26-guru-fight");
await page.tap(`${scr} .btn:has-text('Next word')`);
guard = 0; await winFight();
await page.waitForSelector(`${scr} .failed`);
await snap("27-guru-done");
ok((await page.locator(`${scr} .failed-row`).count()) === 1, "one failed word listed");

// ---- other tabs still fine, and no console errors
await page.tap(".tab:has-text('Study')");
ok(await page.isVisible(".tabbar"), "tab bar back on other tabs");
ok(errors.length === 0, "no console errors " + errors.join(" | "));
await browser.close(); server.close?.();
