// "Common words" tab: adds random useful words from the built-in list, never one that is already there, and keeps them after a reload.
import { chromium, devices } from "playwright";
import { serve } from "../../tools/serve.mjs";

const server = await serve(4200);
const browser = await chromium.launch();
const errors = [];
const ok = (c, msg) => { if (!c) { console.error("FAIL:", msg); process.exitCode = 1; } else console.log("ok  ", msg); };
const ctx = await browser.newContext({ ...devices["Pixel 7"], serviceWorkers: "block", permissions: ["clipboard-read", "clipboard-write"] });
const page = await ctx.newPage();
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => m.type() === "error" && !/404/.test(m.text()) && errors.push(m.text()));
await page.goto("http://localhost:4200/");
await page.waitForSelector(".welcome input");
await page.fill(".welcome input", "Devoriah"); await page.tap(".welcome .btn.primary");
await page.waitForSelector(".card");
const words = () => page.evaluate(() => window.__app.deck.words.map((w) => w.word));
const before = await words();
await page.tap(".tab:has-text('More')");
await page.tap(".btn:has-text('Add words')");
await page.tap(".sheet.open .seg-btn:has-text('Common words')");
await page.waitForSelector(".sheet.open .btn:has-text('Add random useful words')");
ok(!(await page.isVisible(".sheet.open .btn:has-text('Copy the prompt')")), "the prompt part is hidden on this tab");
await page.fill(".sheet.open input[type=number] >> nth=-1", "5").catch(() => {});
const numbers = page.locator(".sheet.open input[type=number]");
for (let i = 0; i < await numbers.count(); i++) if (await numbers.nth(i).isVisible()) await numbers.nth(i).fill("5");
await page.tap(".sheet.open .btn:has-text('Add random useful words')");
await page.waitForSelector(".sheet.open .aw-review-row");
ok((await page.locator(".sheet.open .aw-review-row").count()) === 5 && (await words()).length === before.length, "5 words are listed first and nothing is added yet");
const second = await page.locator(".sheet.open .aw-review-row strong").nth(1).textContent();
await page.tap(".sheet.open .aw-review-row >> nth=1 >> .btn");
ok(await page.isVisible(".sheet.open .btn.primary:has-text('Add 4 words')"), "taking one out changes the button to 'Add 4 words'");
await page.tap(".sheet.open .aw-review-row >> nth=1 >> .btn");
ok(await page.isVisible(".sheet.open .btn.primary:has-text('Add 5 words')"), "putting it back restores 5");
await page.tap(".sheet.open .aw-review-row >> nth=1 >> .btn");
await page.tap(".sheet.open .btn.primary:has-text('Add 4 words')");
await page.waitForSelector(".sheet.open .aw-ok");
const after = await words();
ok(after.length === before.length + 4 && new Set(after).size === after.length && !after.includes(second), "4 new words, no duplicates, the removed one is not added");
await page.tap(".sheet.open .btn:has-text('Add random useful words')");
await page.waitForSelector(".sheet.open .aw-review-row");
await page.tap(".sheet.open .btn.primary:text-matches('^Add [0-9]+ words$')");
await page.waitForFunction((n) => window.__app.deck.words.length >= n + 8, before.length);
const again = await words();
ok(new Set(again).size === again.length, "a second tap adds other words");
ok(await page.evaluate(() => window.__app.deck.words.slice(-8).every((w) => w.sentence)), "the new cards have an example sentence");
await page.reload(); await page.waitForSelector(".card");
ok((await words()).length >= before.length + 8, "the words are still there after a reload");

// use the list up: then the add button goes away and a prompt for more words from an AI appears
await page.tap(".tab:has-text('More')"); await page.tap(".btn:has-text('Add words')");
await page.tap(".sheet.open .seg-btn:has-text('Common words')");
for (let i = 0; i < 6 && await page.isVisible(".sheet.open .btn:has-text('Add random useful words')"); i++) {
  const n = (await words()).length;
  await page.tap(".sheet.open .btn:has-text('Add random useful words')");
  await page.tap(".sheet.open .btn.primary:text-matches('^Add [0-9]+ words$')");
  await page.waitForFunction((k) => window.__app.deck.words.length > k, n).catch(() => {});
  await page.waitForTimeout(200);
}
ok(!(await page.isVisible(".sheet.open .btn:has-text('Add random useful words')")), "when the list is used up the add button goes away");
ok(await page.isVisible(".sheet.open .btn:has-text('Copy the prompt')"), "and the prompt for more words appears");
await page.tap(".sheet.open .btn:has-text('Copy the prompt')");
await page.waitForTimeout(300);
const clip = await page.evaluate(() => navigator.clipboard.readText()).catch(() => "");
ok(/most useful and most frequently used/.test(clip) && clip.includes(await words().then((w) => w[0])) && !clip.includes("{WORDS}"), "the prompt asks for useful words and lists the ones already there");
// an AI answer pasted on this tab (also the theme tab) is listed first too; a removed card is not added
const n0 = (await words()).length;
await page.locator(".sheet.open textarea").last().fill(JSON.stringify({ words: [{ word: "zażółcić", translation: "to colour yellow" }, { word: "gęślarz", translation: "fiddler" }, { word: "źdźbło", translation: "blade of grass" }],
  verbs: [{ card: "zażółcić", verbs: [{ infinitive: "zażółcić", aspect: "perfective", forms: ["1", "2", "3", "4", "5", "6"] }] }] }));
await page.tap(".sheet.open .btn:has-text('Check and add')");
await page.waitForSelector(".sheet.open .aw-review-row");
ok((await words()).length === n0 && (await page.locator(".sheet.open .aw-review-row").count()) === 3, "a pasted answer is listed, not added yet");
await page.tap(".sheet.open .aw-review-row >> nth=0 >> .btn");
await page.tap(".sheet.open .btn.primary:has-text('Add 2 words')");
await page.waitForSelector(".sheet.open .aw-ok");
const w2 = await words();
ok(w2.length === n0 + 2 && !w2.includes("zażółcić") && w2.includes("gęślarz") && w2.includes("źdźbło"), "only the kept cards are added (the removed verb and its table are left out)");
ok(errors.length === 0, "no errors " + errors.join(" | "));
await browser.close(); server.close();
