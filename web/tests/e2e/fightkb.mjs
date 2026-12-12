// A fight with the on-screen keyboard open: the layout shrinks so both fighters and both health bars stay in view.
import { chromium, devices } from "playwright";
import { serve } from "../../tools/serve.mjs";

const shots = process.argv[2];
const server = await serve(4208);
const browser = await chromium.launch();
const errors = [];
const ok = (c, msg) => { if (!c) { console.error("FAIL:", msg); process.exitCode = 1; } else console.log("ok  ", msg); };
const ctx = await browser.newContext({ ...devices["Pixel 7"], deviceScaleFactor: 2, serviceWorkers: "block" });
const page = await ctx.newPage();
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => m.type() === "error" && !/404/.test(m.text()) && errors.push(m.text()));
const scr = ".screen:not([hidden])";
await page.goto("http://localhost:4208/");
await page.waitForSelector(".welcome input, .card");
if (await page.isVisible(".welcome")) { await page.fill(".welcome input", "Devoriah"); await page.tap(".welcome .btn.primary"); }
await page.waitForSelector(".card");
await page.tap(".tab:has-text('Dungeon')");
await page.waitForSelector(`${scr} .hero-pick`);
await page.tap(`${scr} .hero-pick >> nth=0`);
await page.waitForSelector(`${scr} .hero-panel`);
await page.waitForTimeout(300);
await page.evaluate(() => { const g = window.__app.game; g.player.level = 6; g.save(); });
await page.tap(".tab:has-text('Study')"); await page.tap(".tab:has-text('Dungeon')");
await page.waitForSelector(`${scr} .chips`);
await page.tap(`${scr} .btn:has-text('Begin')`);
await page.waitForSelector(`${scr} .answerbar .text-in`);
await page.evaluate(() => document.querySelectorAll(".toast").forEach((e) => e.remove()));

const kb = () => page.evaluate(() => document.documentElement.classList.contains("kb"));
const box = (sel) => page.evaluate((s) => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, h: r.height }; }, sel);
ok(!(await kb()), "full-size layout with no keyboard");
ok((await page.textContent(`${scr} .actions .btn:not(.primary)`)).includes("Skip"), "Skip and Attack have their words");

// what is left above a Pixel 7 keyboard: about 520 px
await page.setViewportSize({ width: 412, height: 520 });
await page.waitForTimeout(300);
ok(await kb(), "a short window (keyboard open) switches to the compact layout");
if (shots) await page.screenshot({ path: `${shots}/fight-keyboard.png` });
const bar = await box(`${scr} .answerbar`);
const hp = await box(`${scr} .arena .bar.hp`), mhp = await box(`${scr} .arena .bar.mhp`);
ok(hp && mhp && hp.bottom <= bar.top + 1 && mhp.bottom <= bar.top + 1, "both health bars are above the answer area");
const hero = await box(`${scr} .arena .hero-img`), mon = await box(`${scr} .arena .sprite-img.monster`);
ok(hero && mon && hero.top >= 0 && mon.top >= 0 && hero.bottom <= bar.top && mon.bottom <= bar.top, "both fighters are fully visible");
ok(bar.h < 160, `the answer area is compact (${Math.round(bar.h)} px)`);
const input = await box(`${scr} .answerbar .text-in`), attack = await box(`${scr} .actions .btn.primary`);
ok(Math.abs(input.top - attack.top) < 12, "the input and the Attack button share a row");
ok((await page.locator(`${scr} .abil`).isHidden()), "the ability line is hidden while the keyboard is open");
// still usable: type and attack
await page.fill(`${scr} .answerbar .text-in`, "zzz");
await page.tap(`${scr} .actions .btn.primary`);
await page.waitForSelector(`${scr} .feedback`, { timeout: 3000 });
ok(true, "the Attack button still answers");

// keyboard closed again: back to normal
await page.setViewportSize({ width: 412, height: 915 });
await page.waitForTimeout(300);
ok(!(await kb()), "the full layout returns when the keyboard closes");
await browser.close(); server.close();
if (errors.length) { console.error("errors:", errors); process.exitCode = 1; }
