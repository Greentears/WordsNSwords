// The word list: all words, filter by category and text, a tap opens the card.
import { chromium, devices } from "playwright";
import { serve } from "../../tools/serve.mjs";

const server = await serve(4200);
const browser = await chromium.launch();
const errors = [];
const ok = (c, msg) => { if (!c) { console.error("FAIL:", msg); process.exitCode = 1; } else console.log("ok  ", msg); };
const ctx = await browser.newContext({ ...devices["Pixel 7"], serviceWorkers: "block" });
const page = await ctx.newPage();
page.on("pageerror", (e) => errors.push(e.message));
await page.goto("http://localhost:4200/");
await page.waitForSelector(".welcome input");
await page.fill(".welcome input", "Devoriah"); await page.tap(".welcome .btn.primary");
await page.waitForSelector(".card");
const total = await page.evaluate(() => { const d = window.__app.deck; d.words[2].level = 1; d.words[3].level = 1; d.words[4].level = 4; window.__app.saveWords(); return d.words.length; });
await page.tap(".tool[aria-label='All words']");
await page.waitForSelector(".sheet.open .wl-row");
ok((await page.locator(".sheet.open .wl-row").count()) === total, "the list shows every word (archived included)");
await page.tap(".sheet.open .chip:has-text('Learning')");
ok((await page.locator(".sheet.open .wl-row").count()) === 2, "the Learning filter shows 2 words");
await page.tap(".sheet.open .chip:has-text('Archived')");
ok((await page.locator(".sheet.open .wl-row").count()) === 1, "the Archived filter shows 1 word");
await page.tap(".sheet.open .chip:has-text('All')");
const firstWord = await page.evaluate(() => window.__app.deck.words[0].word);
await page.fill(".sheet.open input[type=search]", firstWord.slice(0, 4));
const shown = await page.locator(".sheet.open .wl-row").count();
ok(shown >= 1 && shown < total, "typing filters the list (" + shown + " of " + total + ")");
await page.fill(".sheet.open input[type=search]", "");
// tap an archived word: its card opens (in the Archived category)
const archivedWord = await page.evaluate(() => window.__app.deck.words[4].word);
await page.tap(`.sheet.open .wl-row:has(b:text-is("${archivedWord}"))`);
await page.waitForSelector(".card");
ok(await page.evaluate((w) => window.__app.deck.current.word === w, archivedWord), "a tap on an archived word opens its card");
// from More, with the Learning filter, the second word of that category
await page.tap(".tab:has-text('More')");
await page.tap(".row:has-text('All words')");
await page.tap(".sheet.open .chip:has-text('Learning')");
const second = await page.evaluate(() => window.__app.deck.words[3].word);
await page.tap(`.sheet.open .wl-row:has(b:text-is("${second}"))`);
await page.waitForSelector(".card");
ok(await page.evaluate((w) => window.__app.deck.current.word === w && window.__app.deck.mode === "level1", second), "from More the card opens inside the chosen category");
ok(errors.length === 0, "no errors " + errors.join(" | "));
await browser.close(); server.close();
