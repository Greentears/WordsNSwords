// A backup carries the added words (with their tables) and the deletions; restoring it on a phone without online copy brings them back.
import { chromium, devices } from "playwright";
import { serve } from "../../tools/serve.mjs";
import { readFileSync } from "node:fs";

const server = await serve(4199);
const browser = await chromium.launch();
const errors = [];
const ok = (c, msg) => { if (!c) { console.error("FAIL:", msg); process.exitCode = 1; } else console.log("ok  ", msg); };
async function phone() {
  const ctx = await browser.newContext({ ...devices["Pixel 7"], serviceWorkers: "block", acceptDownloads: true });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && !/404/.test(m.text()) && errors.push(m.text()));
  await page.goto("http://localhost:4199/");
  await page.waitForSelector(".welcome input");
  await page.fill(".welcome input", "Devoriah"); await page.tap(".welcome .btn.primary");
  await page.waitForSelector(".card");
  return page;
}
const Q7 = ["a", "b", "c", "d", "e", "f", "g"];
const answer = { words: [{ word: "kot", translation: "cat" }], nouns: [{ card: "kot", nouns: [{ lemma: "kot", gender: "m", singular: Q7, plural: Q7 }] }] };

const a = await phone();
const r = await a.evaluate(async (ans) => {
  const app = window.__app;
  const res = await app.addWords(JSON.stringify(ans));
  const victim = app.deck.words.find((w) => w.word !== "kot").word;
  app.deleteCard(app.deck.words.findIndex((w) => w.word === victim));
  return { errors: res.errors, victim };
}, answer);
ok(r.errors.length === 0, "words added on the first phone");
await a.tap(".tab:has-text('More')");
await a.tap(".row.link:has-text('Profile')");
const [dl] = await Promise.all([a.waitForEvent("download"), a.tap(".btn:has-text('Export backup')")]);
const file = await dl.path();
const backup = JSON.parse(readFileSync(file, "utf8"));
ok(backup.deck === "pl-en" && backup.additions?.length === 1 && backup.ops?.some((o) => o.op === "del" && o.word === r.victim), "the backup holds the added words and the deletions");

const b = await phone();
ok(await b.evaluate((v) => window.__app.deck.words.some((w) => w.word === v) && !window.__app.decl["kot"], r.victim), "a fresh phone starts without them");
await b.tap(".tab:has-text('More')");
await b.tap(".row.link:has-text('Profile')");
await b.setInputFiles("input[type=file]", file);
await b.tap(".sheet.open .list-btn:has-text('Replace everything')");
await b.waitForTimeout(500);
const after = await b.evaluate((v) => ({ table: !!window.__app.decl["kot"], card: window.__app.deck.words.some((w) => w.word === "kot"), gone: !window.__app.deck.words.some((w) => w.word === v), ops: window.__app.ops.length }), r.victim);
ok(after.table && after.card, "the added word and its table are back after restoring");
ok(after.gone && after.ops === 1, "the deleted card stays deleted");

// merge mode on another fresh phone
const c = await phone();
await c.tap(".tab:has-text('More')");
await c.tap(".row.link:has-text('Profile')");
await c.setInputFiles("input[type=file]", file);
await c.tap(".sheet.open .list-btn:has-text('Merge, keep the higher progress')");
await c.waitForTimeout(500);
ok(await c.evaluate((v) => !!window.__app.decl["kot"] && !window.__app.deck.words.some((w) => w.word === v), r.victim), "merging a backup also brings the added words and the deletions");
ok(errors.length === 0, "no page errors " + errors.join("|"));
await browser.close(); server.close();
