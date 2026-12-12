// More has a Profile row; the profile page holds the name, language, level, statistics, backup and resets.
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
await page.tap(".tab:has-text('More')");
const main = await page.textContent("body");
ok(main.includes("Devoriah · Polish → English"), "the Profile row shows the name and the language");
ok(main.includes("Add words") && main.includes("All words") && !main.includes("Export backup") && !main.includes("Erase all data"), "More keeps the daily things; backup and resets are not there");
await page.tap(".row.link:has-text('Profile')");
const prof = await page.textContent("body");
ok(["Name: Devoriah", "Language:", "Level:", "Menu language:", "Statistics", "Export backup", "Reset progress", "Erase all data"].every((x) => prof.includes(x)), "the profile page has them all");
await page.tap(".row.link:has-text('Statistics')");
ok((await page.textContent(".sheet.open")).includes("cards reviewed"), "Statistics opens from the profile");
await page.locator(".sheet-backdrop.open").click({ position: { x: 5, y: 5 } });
await page.tap(".top .btn:has-text('More')");
ok((await page.textContent("body")).includes("Add words"), "the back button returns to More");
ok(errors.length === 0, "no errors " + errors.join(" | "));
await browser.close(); server.close();
