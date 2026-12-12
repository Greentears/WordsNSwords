// A name whose words are only online (not in the repository) starts from the starter deck and gets the rest.
import { chromium, devices } from "playwright";
import { memoryFirestore } from "../fakefirestore.mjs";
import { serve } from "../../tools/serve.mjs";
import { begin } from "../e2e-helpers.mjs";

const server = await serve(4200);
const browser = await chromium.launch();
const errors = [];
const ok = (c, msg) => { if (!c) { console.error("FAIL:", msg); process.exitCode = 1; } else console.log("ok  ", msg); };
const fs = memoryFirestore();
async function phone() {
  const ctx = await browser.newContext({ ...devices["Pixel 7"], serviceWorkers: "block" });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && !/404|400/.test(m.text()) && errors.push(m.text()));
  await page.route("**/firebase-config.json", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ projectId: "demo", apiKey: "KEY" }) }));
  await page.route("https://firestore.googleapis.com/**", fs.route);
  await page.route("https://identitytoolkit.googleapis.com/**", fs.route);
  await page.route("https://securetoken.googleapis.com/**", fs.route);
  await page.goto("http://localhost:4200/");
  await begin(page, "Zed");
  await page.waitForSelector(".welcome .btn.primary + p + .stack button, .welcome .stack button, .card");
  if (!(await page.$(".card"))) { await page.tap(".welcome .stack button:text-is(\"English\")"); await page.tap(".welcome .stack button:has-text(\"Polish\")"); await page.tap(".welcome .btn:has-text(\"Skip\")"); await page.tap(".welcome .aw-review ~ .btn.primary"); }
  await page.waitForSelector(".card");
  await page.waitForFunction(() => window.__app.cloudStatus === "saved");
  return page;
}
const level = (p, i) => p.evaluate((n) => { const w = window.__app.deck.words[n]; return [w.word, w.level, w.fails]; }, i);

const a = await phone();
await a.evaluate(() => { window.__app.adoptAdditions([{ words: [{ word: "zzzonline", translation: "only online" }] }]); });
await a.evaluate(() => window.__app.syncCloud());
ok(JSON.parse(fs.docs.get("zed__pl-en").parts).length === 1, "the words of a name that is not in the repository go online");
const b = await phone();
const has = await b.evaluate(() => window.__app.deck.words.some((w) => w.word === "zzzonline"));
ok(has, "another phone with that name starts from the starter deck and gets the online words");
const asked = await b.evaluate(() => window.__app.deck.words.length > 1);
ok(asked, "and has the starter cards too");
ok(errors.length === 0, "no page errors " + errors.join("|"));
await browser.close(); server.close();
