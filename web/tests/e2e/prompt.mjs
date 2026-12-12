// The level shapes the prompt; "Words by theme" asks the AI to choose the words.
import { chromium, devices } from "playwright";
import { serve } from "../../tools/serve.mjs";

const server = await serve(4201);
const browser = await chromium.launch();
const errors = [];
const ok = (c, msg) => { if (!c) { console.error("FAIL:", msg); process.exitCode = 1; } else console.log("ok  ", msg); };
const ctx = await browser.newContext({ ...devices["Pixel 7"], serviceWorkers: "block", permissions: ["clipboard-read", "clipboard-write"] });
const page = await ctx.newPage();
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => m.type() === "error" && !/404/.test(m.text()) && errors.push(m.text()));
await page.goto("http://localhost:4201/");
await page.waitForSelector(".welcome input");
await page.fill(".welcome input", "Devoriah"); await page.tap(".welcome .btn.primary");
await page.waitForSelector(".card");
const clip = async () => { await page.waitForTimeout(300); return page.evaluate(() => navigator.clipboard.readText()); };

await page.tap(".tab:has-text('More')");
await page.tap(".row.link:has-text('Profile')");
ok((await page.textContent("body")).includes("Level: not set"), "More shows that no level is set");
await page.tap(".row:has-text('Level') .btn");
ok((await page.textContent(".sheet.open")).includes("C2 · Proficient"), "the levels are listed with their meaning");
await page.tap(".sheet.open .list-btn:has-text('B2')");
ok((await page.evaluate(() => window.__app.level)) === "B2", "the level is set");

await page.tap(".top .btn:has-text('More')");   // back from Profile
await page.tap(".btn:has-text('Add words')");
await page.waitForSelector(".sheet.open textarea");
await page.locator(".sheet.open textarea").nth(0).fill("kot");
await page.tap(".sheet.open .btn:has-text('Copy the prompt')");
const mine = await clip();
ok(mine.includes("level B2") && !mine.includes("level A2-B1"), "my own words: the example sentences get my level");

await page.tap(".sheet.open .seg-btn:has-text('Words by theme')");
await page.tap(".sheet.open .btn:has-text('Copy the prompt')");
await page.fill(".sheet.open input[aria-label=Theme]", "at the doctor");
await page.fill(".sheet.open input[aria-label='How many words']", "12");
await page.tap(".sheet.open .btn:has-text('Copy the prompt')");
const theme = await clip();
ok(theme.includes('exactly 12 Polish words on the theme "at the doctor"') && theme.includes("level B2"), "the theme prompt asks for 12 words at my level");
ok(theme.includes("Do not choose any of the words I already have:") && !theme.includes("{WORDS}") && theme.includes("LONG LIST (12 words)"), "it excludes my words and asks for a file for a long list");
ok(errors.length === 0, "no page errors " + errors.join("|"));
await browser.close(); server.close();
