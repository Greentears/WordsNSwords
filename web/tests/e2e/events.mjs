// Events between fights: a shrine, a merchant and a chest block the way until dealt with.
import { chromium, devices } from "playwright";
import { serve } from "../../tools/serve.mjs";

const server = await serve(4214);
const browser = await chromium.launch();
const page = await (await browser.newContext({ ...devices["Pixel 7"] })).newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
const ok = (c, msg) => { if (!c) { console.error("FAIL:", msg); process.exitCode = 1; } else console.log("ok  ", msg); };
const ev = (f, a) => page.evaluate(f, a);
const scr = ".screen:not([hidden])";
const toMap = async () => { await page.waitForTimeout(700); await page.reload(); await page.waitForSelector(".card"); await page.tap(".tab:has-text('Dungeon')"); await page.waitForSelector(`${scr} .hero-panel`); };

await page.goto("http://localhost:4214/");
await page.waitForSelector(".welcome input, .card");
if (await page.isVisible(".welcome")) { await page.fill(".welcome input", "Devoriah"); await page.tap(".welcome .btn.primary"); }
await page.waitForSelector(".card");
await page.tap(".tab:has-text('Dungeon')");
await page.waitForSelector(`${scr} .hero-pick`);
await page.tap(`${scr} .hero-pick >> nth=0`);
await page.waitForSelector(`${scr} .hero-panel`);
ok((await page.$$(`${scr} .event`)).length === 0, "no event on a fresh game");

await ev(() => { const g = window.__app.game; g.player.level = 15; g.player.max_hp = 100; g.player.hp = 100; g.player.coins = 500; g.event = { kind: "shrine", stock: [], word: -1, reverse: false }; g.save(); });
await toMap();
ok((await page.textContent(`${scr} .event`)).includes("Old Shrine"), "the shrine waits on the map after a reload");
ok((await ev(() => { try { window.__app.game.enter_room(); return false; } catch (e) { return /in the way/.test(e.message); } })), "the way on is blocked");
await page.tap(`${scr} .event .btn:has-text('Give blood')`);
await page.waitForFunction(() => !document.querySelector(".screen:not([hidden]) .event"));
ok((await ev(() => window.__app.game.player.hp < window.__app.game.player.max_hp && window.__app.game.event === null)), "blood given: HP lost, the way is free");

await ev(() => { const g = window.__app.game; g.event = { kind: "merchant", stock: [{ key: "small_potion", price: 15 }, { key: "big_potion", price: 60 }], word: -1, reverse: false }; g.player.coins = 100; g.save(); });
await toMap();
await page.tap(`${scr} .event .shop-item >> nth=0 >> .btn`);
await page.waitForSelector(`${scr} .event .shop-item`);
ok((await ev(() => window.__app.game.player.coins)) === 85, "bought from the merchant");
await page.tap(`${scr} .event .btn:has-text('Walk on')`);
await page.waitForFunction(() => !document.querySelector(".screen:not([hidden]) .event"));
ok(true, "walked on");

await ev(() => { const g = window.__app.game; g.event = { kind: "chest", stock: [], word: -1, reverse: false }; g.save(); });
await toMap();
await page.tap(`${scr} .event .btn:has-text('Try the lock')`);
await page.waitForSelector(`${scr} .event .text-in`);
ok((await page.textContent(`${scr} .event .prompt`)).length > 0, "the chest asks a word");
await page.fill(`${scr} .event .text-in`, "zzzz");
await page.tap(`${scr} .event .btn:has-text('Open')`);
await page.waitForFunction(() => !document.querySelector(".screen:not([hidden]) .event"));
ok((await ev(() => window.__app.game.player.hp)) >= 1, "a wrong answer springs a trap, and the way is free");
ok(errors.length === 0, "no errors " + errors.join(" | "));
await browser.close(); server.close();
