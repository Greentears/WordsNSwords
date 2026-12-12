// The short introduction on a new phone (once), and the "How to learn" page in More → Help. Plain text, nothing looks at progress.
import { chromium, devices } from "playwright";
import { serve } from "../../tools/serve.mjs";

const server = await serve(4198, { intro: true });
const browser = await chromium.launch();
const errors = [];
const ok = (c, msg) => { if (!c) { console.error("FAIL:", msg); process.exitCode = 1; } else console.log("ok  ", msg); };
const ctx = await browser.newContext({ ...devices["Pixel 7"], serviceWorkers: "block" });
const page = await ctx.newPage();
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => m.type() === "error" && !/404/.test(m.text()) && errors.push(m.text()));
await page.goto("http://localhost:4198/");
await page.waitForSelector(".welcome input");
await page.fill(".welcome input", "Newcomer");
await page.tap(".welcome .btn.primary");
await page.waitForSelector(".welcome .btn:text-is('English')");
await page.tap(".welcome .btn:text-is('English')");
await page.tap(".welcome .btn:has-text('French')");
await page.tap(".welcome .btn:has-text('Skip')");
await page.waitForSelector(".welcome .aw-review-row");
await page.tap(".welcome .btn.primary:has-text('Start with')");

await page.waitForSelector(".sheet .intro, .sheet.open .intro");
let text = await page.textContent(".sheet");
ok(text.includes("Welcome to WordsNSwords"), "a new phone is greeted with the introduction");
ok(text.includes("Add your words") && text.includes("More, then Add words"), "it says how to add words");
ok(text.includes("The dungeon") && /opens when you have 20 words/.test(text), "it says what the dungeon is and when it opens");
ok(text.includes("Advice"), "it points to the advice");
ok((await page.locator(".sheet .guide-block").count()) === 3, "it has three short blocks");
const shot = (n) => process.argv[2] && page.screenshot({ path: `${process.argv[2]}/${n}.png` });
await page.waitForTimeout(400); await shot("intro");

// the link opens the advice page
await page.tap(".sheet .link-btn");
await page.waitForSelector(".sheet h2:text-is('How to learn with this app')");
ok((await page.locator(".sheet .guide-block").count()) === 8, "the advice page has its tips");
await page.waitForTimeout(400); await shot("tips");
ok(!(await page.textContent(".sheet")).includes("Welcome to WordsNSwords"), "the introduction closed when the link was used");
await page.keyboard.press("Escape");
await page.mouse.click(10, 10);
await page.waitForTimeout(400);

// once only
await page.reload();
await page.waitForSelector(".card");
await page.waitForTimeout(600);
ok(!(await page.isVisible(".sheet")), "it does not come back after a restart");

// More → Help lists both, nothing else asks for attention on the study screen
await page.tap(".tab:has-text('More')");
await page.waitForSelector(".section-title:text-is('Help')");
await page.tap(".row.link:has-text('How to learn with this app')");
await page.waitForSelector(".sheet h2:text-is('How to learn with this app')");
ok(true, "More → Help → How to learn with this app opens the advice");
await page.mouse.click(10, 10); await page.waitForTimeout(400);
await page.tap(".row.link:has-text('Introduction')");
await page.waitForSelector(".sheet .intro");
ok(true, "More → Help → Introduction shows the introduction again");
await page.tap(".sheet .btn.primary:text-is('Got it')");
await page.waitForTimeout(400);
ok(!(await page.isVisible(".sheet .intro")), "'Got it' closes it");

// a name that was already there before the introduction existed is not shown it
await page.evaluate(() => { window.__app.settings.introSeen = false; window.__app.saveSettings(); });
await page.reload();
await page.waitForSelector(".card");
await page.waitForTimeout(600);
ok(!(await page.isVisible(".sheet")), "a returning name (opened without the welcome screen) is not shown it");
ok(await page.evaluate(() => window.__app.settings.introSeen === true), "…and it is marked as seen");

// nothing in the study flow shows tips
await page.tap(".tab:has-text('Review')");
ok(!(await page.textContent("body")).includes("Short tips"), "no tips appear outside the advice page");
await browser.close(); server.close();
if (errors.length) { console.error("errors:", errors); process.exitCode = 1; }
