// Word lists: add from the card menu, browse, study, test, and the List Boss.
import { chromium, devices } from "playwright";
import { serve } from "../../tools/serve.mjs";

const server = await serve(4216);
const browser = await chromium.launch();
const errors = [];
const ok = (c, msg) => { if (!c) { console.error("FAIL:", msg); process.exitCode = 1; } else console.log("ok  ", msg); };
const ctx = await browser.newContext({ ...devices["Pixel 7"], serviceWorkers: "block" });
const page = await ctx.newPage();
page.on("pageerror", (e) => errors.push(e.message));
await page.goto("http://localhost:4216/");
await page.waitForSelector(".welcome input");
await page.fill(".welcome input", "Devoriah"); await page.tap(".welcome .btn.primary");
await page.waitForSelector(".card");

// seed: 5 cards in the list "Test A" through the app API
await page.evaluate(() => {
  const a = window.__app;
  for (let i = 0; i < 5; i++) { const w = a.deck.words[i]; w.extra = { ...(w.extra ?? {}), lists: ["Test A"] }; }
  a.saveWords();
});
const names = await page.evaluate(() => window.__app.deck.words.slice(0, 5).map((w) => w.word));

// More -> Word lists shows the list with its count
await page.tap(".tab:has-text('More')");
await page.tap(".row:has-text('Word lists')");
await page.waitForSelector(".sheet.open");
ok(/Test A/.test(await page.textContent(".sheet.open")), "the Word lists sheet shows the list");
ok(/5/.test(await page.textContent(".sheet.open .list-btn:has-text('Test A')")), "the list shows 5 cards");
await page.tap(".sheet.open .list-btn:has-text('Test A')");
await page.waitForSelector(".sheet.open .wl-row");
ok((await page.locator(".sheet.open .wl-row").count()) === 5, "the list sheet shows its 5 cards");
await page.tap(".sheet.open .btn:has-text('Close')");
await page.waitForSelector(".sheet.open", { state: "detached" });

// Study: the "My lists" chip restricts the study to the list
await page.tap(".tab:has-text('Study')");
await page.waitForSelector(".card");
await page.locator(".chip:has-text('My lists')").dispatchEvent("click");
await page.waitForSelector(".sheet.open");
await page.tap(".sheet.open .list-btn:has-text('Test A')");
await page.waitForSelector(".card");
ok(await page.evaluate((n) => n.includes(window.__app.deck.current.word), names), "studying the list shows only its cards");

// List Boss on the Challenges tab
const scr = ".screen:not([hidden])";
await page.tap(".tab:has-text('Dungeon')");
await page.waitForSelector(`${scr} .hero-pick`);
await page.tap(`${scr} .hero-pick >> nth=0`);
await page.waitForSelector(`${scr} .hero-panel`);
await page.evaluate(() => { window.__app.game.player.level = 3; });
await page.tap(".tab:has-text('Study')"); await page.tap(".tab:has-text('Dungeon')");
await page.waitForSelector(`${scr} .dg-tabs`);
await page.tap(`${scr} .dg-tabs .seg-btn:has-text('Challenges')`);
ok((await page.locator(`${scr} .ch-card:has-text('List Boss')`).count()) === 1, "the List Boss card is on the Challenges tab");
await page.tap(`${scr} .ch-card:has-text('List Boss')`);
await page.tap(`${scr} .btn:has-text('Choose a list')`);
await page.waitForSelector(".sheet.open .list-btn");
await page.tap(".sheet.open .list-btn:has-text('Test A')");
await page.waitForSelector(`${scr} .answerbar .text-in`);
const boss = await page.evaluate(() => ({ hp: window.__app.game.battle.monster.max_hp, ap: window.__app.game.player.attack_power, coins: window.__app.game.player.coins }));
ok(boss.hp >= boss.ap * 5, `the boss holds one hit per list word (HP ${boss.hp}, attack ${boss.ap})`);
await page.fill(`${scr} .text-in`, "zzzz"); await page.press(`${scr} .text-in`, "Enter");
await page.waitForSelector(`${scr} .feedback.bad`);
ok(await page.evaluate((c) => window.__app.game.player.coins === c, boss.coins), "a List Boss fight pays no coins");
const errs = errors.filter((e) => !/ResizeObserver/.test(e));
ok(errs.length === 0, "no page errors" + (errs.length ? ": " + errs.join("; ") : ""));
await browser.close(); server.close();
