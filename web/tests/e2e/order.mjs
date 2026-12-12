// Categories can be moved (saved); opening shows the first one, shuffled unless that is switched off; a shuffle is kept.
import { chromium, devices } from "playwright";
import { serve } from "../../tools/serve.mjs";

const server = await serve(4200);
const browser = await chromium.launch();
const errors = [];
const ok = (c, msg) => { if (!c) { console.error("FAIL:", msg); process.exitCode = 1; } else console.log("ok  ", msg); };
const ctx = await browser.newContext({ ...devices["Pixel 7"], serviceWorkers: "block" });
const page = await ctx.newPage();
page.on("pageerror", (e) => errors.push(e.message));
const open = async () => { await page.goto("http://localhost:4200/"); await page.waitForSelector(".card"); };
await page.goto("http://localhost:4200/");
await page.waitForSelector(".welcome input");
await page.fill(".welcome input", "Devoriah"); await page.tap(".welcome .btn.primary");
await page.waitForSelector(".card");
const order = () => page.evaluate(() => window.__app.deck.order.map((i) => window.__app.deck.words[i].word));
const chips = () => page.$$eval(".chips .chip", (els) => els.map((e) => e.firstChild.textContent));
const mode = () => page.evaluate(() => window.__app.deck.mode);

// make a few cards "Learning" so that category has cards
await page.evaluate(() => { const d = window.__app.deck; for (let i = 0; i < 6; i++) d.words[i].level = 1; d.setMode("all"); window.__app.saveWords(); });
ok((await chips())[0] === "All", "default order starts with All");
await page.tap(".chip[aria-label='Change the order of the categories']");
for (let i = 0; i < 2; i++) await page.tap(".sheet.open [aria-label='Move Learning up']");
await page.tap(".sheet.open .btn:has-text('Done')");
ok((await chips())[0] === "Learning", "Learning moved to the front");
await page.reload(); await page.waitForSelector(".card");
ok((await chips())[0] === "Learning" && (await mode()) === "level1", "after a reload Learning is first and is what opens");

// shuffle on opening: the opening order differs between several openings (6 cards: 1/720 chance of equal ones by luck)
const seen = new Set();
for (let i = 0; i < 4; i++) { await page.reload(); await page.waitForSelector(".card"); seen.add((await order()).join()); }
ok(seen.size > 1, "the opening order changes between openings");

// switch it off: the order stays as it was
await page.tap(".tab:has-text('More')");
await page.tap("text=Shuffle when opening");
await page.waitForTimeout(300);
const fixed = await order();
await page.reload(); await page.waitForSelector(".card");
ok((await order()).join() === fixed.join(), "with the option off the order is the same at the next opening");

// the Shuffle button keeps its order when leaving and coming back
await page.tap(".tool:has-text('Shuffle')");
const s1 = await order();
await page.tap(".chips .chip >> nth=1"); await page.tap(".chips .chip >> nth=0");
ok((await order()).join() === s1.join(), "the shuffled list is the same after going to another category and back");
await page.reload(); await page.waitForSelector(".card");
ok((await order()).join() === s1.join(), "and after closing the app");
ok(errors.length === 0, "no errors " + errors.join(" | "));
await browser.close(); server.close();
