// Polish verb card: the past tense is shown for every person in a grid that fits the screen (nothing cut off).
import { chromium, devices } from "playwright";
import { serve } from "../../tools/serve.mjs";

const server = await serve(4198);
const browser = await chromium.launch();
const errors = [];
const ok = (c, msg) => { if (!c) { console.error("FAIL:", msg); process.exitCode = 1; } else console.log("ok  ", msg); };
const ctx = await browser.newContext({ ...devices["Pixel 7"], serviceWorkers: "block" });
const page = await ctx.newPage();
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => m.type() === "error" && !/404/.test(m.text()) && errors.push(m.text()));
await page.goto("http://localhost:4198/");
await page.waitForSelector(".welcome input");
await page.fill(".welcome input", "Devoriah");
await page.tap(".welcome .btn.primary");
await page.waitForSelector(".card");

async function show(word, shot) {
  await page.evaluate((w) => { const a = window.__app; const i = a.deck.words.findIndex((x) => x.word === w); a.deck.words.unshift(...a.deck.words.splice(i, 1)); a.deck.savedOrders = {}; a.deck.setMode("all"); a.emit(); }, word);
  await page.waitForSelector(".card");
  await page.tap(".card");
  await page.tap("details.fold summary:has-text('Verb forms')");
  await page.waitForSelector(".extras table");
  if (shot) await page.locator(".extras").screenshot({ path: shot });
  return page.textContent(".extras");
}
let t = await show("osiągnąć", process.argv[2] && `${process.argv[2]}/past.png`);
ok(t.includes("osiągnąłem") && t.includes("osiągnęłam") && t.includes("osiągnęłyśmy") && t.includes("osiągnęliście"), "past tense has first and second person, men and women");
const fits = await page.evaluate(() => [...document.querySelectorAll(".extras table")].every((el) => el.scrollWidth <= el.parentElement.clientWidth + 1 && el.getBoundingClientRect().right <= window.innerWidth + 1));
if (!fits) console.log(await page.evaluate(() => [...document.querySelectorAll(".extras table")].map((el) => [el.scrollWidth, el.parentElement.clientWidth, Math.round(el.getBoundingClientRect().right), window.innerWidth])));
ok(fits, "every table fits the width of the screen");
ok(["ja", "ty", "on / ona / ono", "my", "wy", "oni / one"].every((p) => t.includes(p)), "all six persons are labelled");
await browser.close(); server.close();
if (errors.length) { console.error("errors:", errors); process.exitCode = 1; }
