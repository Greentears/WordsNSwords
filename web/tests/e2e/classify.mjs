// After the last card of a category has been classified (the "Session complete" screen), you can still go back, flip and classify again.
import { chromium, devices } from "playwright";
import { serve } from "../../tools/serve.mjs";

const server = await serve(4232);
const browser = await chromium.launch();
const errors = [];
const ok = (c, msg) => { if (!c) { console.error("FAIL:", msg); process.exitCode = 1; } else console.log("ok  ", msg); };
const ctx = await browser.newContext({ ...devices["Pixel 7"], serviceWorkers: "block" });
const page = await ctx.newPage();
page.on("pageerror", (e) => errors.push(e.message));
await page.goto("http://localhost:4232/"); await page.waitForSelector(".welcome input");
await page.fill(".welcome input", "Devoriah"); await page.tap(".welcome .btn.primary"); await page.waitForSelector(".card");
// a small category: three Learning cards
await page.evaluate(() => { const a = window.__app, d = a.deck; for (let i = 0; i < 3; i++) d.words[i].level = 1; a.saveWords(); });
await page.waitForTimeout(800);                                  // let the save reach storage before reloading
await page.reload(); await page.waitForSelector(".card");
await page.tap(".chip:has-text('Learning')");
await page.waitForFunction(() => window.__app.deck.total === 3);
const levels = () => page.evaluate(() => window.__app.deck.order.map((i) => window.__app.deck.words[i].level));
const answers = page.locator(".answers button, .answer-row button, button.lvl");
const tapLevel = async (name) => page.tap(`button.lvl:has(.lvl-name:text-is("${name}"))`);
await page.tap(".card"); await tapLevel("Almost there");
await page.tap(".card"); await tapLevel("Almost there");
await page.tap(".card"); await tapLevel("Almost there");
await page.waitForSelector(".sheet.open");
ok((await page.textContent(".sheet.open")).includes("Session complete"), "the summary shows after the last card");
await page.tap(".sheet.open .btn.primary");                      // Done
await page.waitForSelector(".sheet.open", { state: "detached" });
// go back and classify again
await page.tap("button[aria-label='Previous card']");
await page.tap(".card"); await tapLevel("Known");
ok((await levels()).includes(3), "going back after the summary, a card can still be classified");
ok(!(await page.isVisible(".sheet.open")), "and the summary does not pop up again");
ok(errors.length === 0, "no errors " + errors.join(" | "));
await browser.close(); server.close();
