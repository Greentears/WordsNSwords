// A new name picks the Latvian starter deck: the grammar tables show under a card and the grammar quiz works.
import { chromium, devices } from "playwright";
import { serve } from "../../tools/serve.mjs";

const server = await serve(4199);
const browser = await chromium.launch();
const errors = [];
const ok = (c, msg) => { if (!c) { console.error("FAIL:", msg); process.exitCode = 1; } else console.log("ok  ", msg); };
const ctx = await browser.newContext({ ...devices["Pixel 7"], serviceWorkers: "block" });
const page = await ctx.newPage();
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => m.type() === "error" && !/404/.test(m.text()) && errors.push(m.text()));
await page.goto("http://localhost:4199/");
await page.waitForSelector(".welcome input");
await page.fill(".welcome input", "Rasa");
await page.tap(".welcome .btn.primary");
await page.waitForSelector(".welcome .btn:text-is('Lietuvių')");
await page.tap(".welcome .btn:text-is('Lietuvių')");
await page.tap(".welcome .stack button >> nth=0");
await page.tap(".welcome .btn:has-text('Skip'), .welcome .btn:has-text('Praleisti')"); await page.tap(".welcome .aw-review ~ .btn.primary");
await page.waitForSelector(".card");
// the menu is Lithuanian here (the meanings are Lithuanian); the checks below read English
await Promise.all([page.waitForNavigation(), page.evaluate(() => window.__app.setUiLanguage("en")).catch(() => {})]);
await page.waitForSelector(".card");
ok(await page.evaluate(() => window.__app.deckId === "lv-lt" && window.__app.deck.words.length === 20), "Rasa opens lv-lt with 20 cards");
ok(await page.evaluate(() => Object.keys(window.__app.lvConj).length === 3 && Object.keys(window.__app.lvDecl).length === 8 && Object.keys(window.__app.lvAdj).length === 1), "Latvian tables are loaded");

const show = async (word, fold) => {
  await page.evaluate((w) => { const a = window.__app; const i = a.deck.words.findIndex((x) => x.word === w); a.deck.words.unshift(...a.deck.words.splice(i, 1)); a.deck.savedOrders = {}; a.deck.setMode("all"); a.emit(); }, word);
  await page.tap(".card");
  await page.tap(`details.fold summary:has-text('${fold}')`);
  return page.textContent(".extras");
};
let t = await show("mīlēt", "Verb forms");
ok(["3rd conjugation", "Present", "Past", "Future", "mīlēsiet", "viņš / viņa / viņi / viņas", "imperative", "mīliet"].every((x) => t.includes(x)), "verb tenses and group are shown");
await page.reload(); await page.waitForSelector(".card");
t = await show("ūdens", "Noun cases");
ok(["6. declension", "Ģenitīvs", "ūdenim", "ūdeņu", "Lokatīvs"].every((x) => t.includes(x)), "noun cases and declension number are shown");
await page.reload(); await page.waitForSelector(".card");
t = await show("labs", "Adjective forms");
ok(["indefinite", "definite", "labajam", "labais", "fem. plural"].every((x) => t.includes(x)), "adjective shows indefinite and definite forms");

// grammar quiz
await page.tap(".tab:has-text('More')");
const quiz = page.locator("text=/Grammar/i").first();
ok(await quiz.count() > 0, "More has the grammar quiz entry");
ok(errors.length === 0, "no page errors " + errors.join(" | "));
await browser.close(); server.close?.();
