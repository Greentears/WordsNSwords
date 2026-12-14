// Names: unknown name -> starter deck, hero name, update words keeps progress, old installs keep their data.
import { chromium, devices } from "playwright";
import { readFileSync } from "node:fs";
import { serve } from "../../tools/serve.mjs";

const server = await serve(4196);
const browser = await chromium.launch();
const repoWords = JSON.parse(readFileSync(new URL("../../../users/devoriah/pl-en/words.json", import.meta.url), "utf8")).length;
const errors = [];
const ok = (c, msg) => { if (!c) { console.error("FAIL:", msg); process.exitCode = 1; } else console.log("ok  ", msg); };
async function fresh() {
  const ctx = await browser.newContext({ ...devices["Pixel 7"], serviceWorkers: "block" });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && !/404/.test(m.text()) && errors.push(m.text()));
  await page.goto("http://localhost:4196/");
  await page.waitForSelector(".welcome input");
  return page;
}
const ev = (page, f, a) => page.evaluate(f, a);
const sign = async (page, name) => { await page.fill(".welcome input", name); await page.tap(".welcome .btn.primary"); };

// ---- a name that is not in the repo
let page = await fresh();
await sign(page, "Zed Quux");
await page.waitForSelector(".welcome .btn:text-is('English')");
ok((await page.textContent(".welcome")).includes("I speak"), "an unknown name is first asked which language it speaks");
await page.tap(".welcome .btn:text-is('English')");
await page.waitForSelector(".welcome .btn:has-text('French')");
ok((await page.textContent(".welcome")).includes("I want to learn"), "then which language to learn");
ok(await page.isVisible(".welcome .btn:has-text('Polish')"), "Polish and French are offered");
ok(!(await page.isVisible(".card")), "no deck is loaded behind it");
await page.tap(".welcome .btn:has-text('French')");
await page.waitForSelector(".welcome .btn:has-text('Skip')");
ok((await page.textContent(".welcome")).includes("A1 · Beginner"), "a new name is asked its level, with what the levels mean");
await page.tap(".welcome .btn:has-text('B1')");
await page.waitForSelector(".welcome .aw-review-row");
ok((await page.locator(".welcome .aw-review-row").count()) === 20 && !(await page.isVisible(".card")), "the 20 starter words are listed first");
const dropped = [await page.locator(".welcome .aw-review-row strong").nth(1).textContent(), await page.locator(".welcome .aw-review-row strong").nth(2).textContent()];
await page.tap(".welcome .aw-review-row >> nth=1 >> .btn"); await page.tap(".welcome .aw-review-row >> nth=2 >> .btn");
ok(await page.isVisible(".welcome .btn.primary:has-text('Start with 18 words')"), "taking two out gives 'Start with 18 words'");
await page.tap(".welcome .btn.primary:has-text('Start with 18 words')");
await page.waitForSelector(".card");
ok((await ev(page, () => window.__app.deckId)) === "fr-en", "the French starter deck is opened");
ok((await ev(page, () => window.__app.deck.words.length)) === 18, "the starter deck has the 18 cards that were kept");
ok(await ev(page, (d) => d.every((w) => !window.__app.deck.words.some((x) => x.word === w)), dropped), "the removed words are not in the deck");
ok((await ev(page, () => window.__app.level)) === "B1", "the chosen level is kept");
ok((await ev(page, () => window.__app.deck.words[0].word)) === "s'apercevoir", "it is the French list Pacixii has");
// a second newcomer picks Polish
await ev(page, () => window.__app.pending);
const polish = await fresh();
await sign(polish, "Zed Polish");
await polish.waitForSelector(".welcome .btn:text-is('English')");
ok(await polish.isVisible(".welcome .btn:text-is('Polski')") && await polish.isVisible(".welcome .btn:text-is('Lietuvių')"), "the speakers of English, Polish and Lithuanian are offered");
await polish.tap(".welcome .btn:text-is('English')");
await polish.tap(".welcome .btn:has-text('Polish')");
await polish.tap(".welcome .btn:has-text('Skip')"); await polish.tap(".welcome .aw-review ~ .btn.primary");
await polish.waitForSelector(".card");
const starter = JSON.parse(readFileSync(new URL("../../../users/_template/pl-en/words.json", import.meta.url), "utf8")).length;
ok((await ev(polish, () => window.__app.deck.words.length)) === starter, "the Polish starter deck has all its cards");
ok((await ev(polish, () => window.__app.deck.words[0].word)) === "cześć", "it holds known words of the Polish list");
// French speaker learning Dutch
const dutch = await fresh();
await sign(dutch, "Zed Dutch");
await dutch.waitForSelector(".welcome .btn:text-is('Français')");
await dutch.tap(".welcome .btn:text-is('Français')");
await dutch.tap(".welcome .btn:has-text('Néerlandais')");
await dutch.tap(".welcome .btn:has-text('Passer')");
await dutch.waitForSelector(".welcome .aw-review-row");
ok(((await dutch.textContent(".welcome")) ?? "").includes("Commencer avec"), "choosing French puts the welcome screen in French");
const dutchStarter = JSON.parse(readFileSync(new URL("../../../users/_template/nl-fr/words.json", import.meta.url), "utf8")).length;
ok((await dutch.locator(".welcome .aw-review-row").count()) === dutchStarter, "the Dutch starter words are listed first");
await dutch.tap(".welcome .aw-review ~ .btn.primary");
await dutch.waitForSelector(".card");
ok((await ev(dutch, () => window.__app.deckId)) === "nl-fr" && (await ev(dutch, () => window.__app.deck.words[0].word)) === "hallo", "the Dutch → French deck opens with its first card");
ok((await ev(dutch, () => window.__app.deck.words.length)) === dutchStarter && dutchStarter >= 20, "all the Dutch cards are there, enough to open the dungeon");
ok(Object.keys(await ev(dutch, () => window.__app.frConj)).includes("zijn") && Object.keys(await ev(dutch, () => window.__app.frDecl)).includes("het huis"), "the Dutch starter comes with verb and noun tables");
// French speaker learning English
const learnEn = await fresh();
await sign(learnEn, "Zed English");
await learnEn.waitForSelector(".welcome .btn:text-is('Français')");
await learnEn.tap(".welcome .btn:text-is('Français')");
await learnEn.tap(".welcome .btn:has-text('Anglais')");
await learnEn.tap(".welcome .btn:has-text('Passer')");
await learnEn.waitForSelector(".welcome .aw-review-row");
const learnEnStarter = JSON.parse(readFileSync(new URL("../../../users/_template/en-fr/words.json", import.meta.url), "utf8")).length;
ok((await learnEn.locator(".welcome .aw-review-row").count()) === learnEnStarter, "the English starter words are listed first (French speaker)");
await learnEn.tap(".welcome .aw-review ~ .btn.primary");
await learnEn.waitForSelector(".card");
ok((await ev(learnEn, () => window.__app.deckId)) === "en-fr" && (await ev(learnEn, () => window.__app.deck.words[0].word)) === "need", "the English → French deck opens with its first card");
ok((await ev(learnEn, () => window.__app.deck.words.length)) === learnEnStarter && learnEnStarter >= 20, "all the English cards are there, enough to open the dungeon");
// the same, but choosing level A2: the A2 starter list
const dutchA2 = await fresh();
await sign(dutchA2, "Zed Dutch Two");
await dutchA2.waitForSelector(".welcome .btn:text-is('Français')");
await dutchA2.tap(".welcome .btn:text-is('Français')");
await dutchA2.tap(".welcome .btn:has-text('Néerlandais')");
await dutchA2.tap(".welcome .btn:has-text('A2')");
await dutchA2.waitForSelector(".welcome .aw-review-row");
const a2Count = JSON.parse(readFileSync(new URL("../../../users/_template/nl-fr/a2/words.json", import.meta.url), "utf8")).length;
ok((await dutchA2.locator(".welcome .aw-review-row").count()) === a2Count, "level A2 lists the A2 starter words");
await dutchA2.tap(".welcome .aw-review ~ .btn.primary");
await dutchA2.waitForSelector(".card");
ok((await ev(dutchA2, () => window.__app.level)) === "A2" && (await ev(dutchA2, () => window.__app.deck.words[0].word)) === "beginnen", "the A2 deck opens with its first card and the chosen level");
ok(Object.keys(await ev(dutchA2, () => window.__app.frAdj)).includes("belangrijk"), "and its adjective tables");
// French speaker learning English at A2 and at B1: the list that fits the level
for (const [lvl, dir, first] of [["A2", "a2", "borrow"], ["B1", "b1", "agree"]]) {
  const p = await fresh();
  await sign(p, "Zed English " + lvl);
  await p.waitForSelector(".welcome .btn:text-is('Français')");
  await p.tap(".welcome .btn:text-is('Français')");
  await p.tap(".welcome .btn:has-text('Anglais')");
  await p.tap(`.welcome .btn:has-text('${lvl}')`);
  await p.waitForSelector(".welcome .aw-review-row");
  const n = JSON.parse(readFileSync(new URL(`../../../users/_template/en-fr/${dir}/words.json`, import.meta.url), "utf8")).length;
  ok((await p.locator(".welcome .aw-review-row").count()) === n, `level ${lvl} lists the ${lvl} English starter words`);
  await p.tap(".welcome .aw-review ~ .btn.primary");
  await p.waitForSelector(".card");
  ok((await ev(p, () => window.__app.level)) === lvl && (await ev(p, () => window.__app.deck.words[0].word)) === first, `the ${lvl} English deck opens with "${first}" and the chosen level`);
}
// English -> Polish: cards only, no grammar tables
const english = await fresh();
await sign(english, "Zed English");
await english.tap(".welcome .btn:text-is('Polski')");
await english.tap(".welcome .stack button >> nth=0");   // English (named in Polish now)
await english.tap(".welcome .btn:has-text('A1')"); await english.tap(".welcome .aw-review ~ .btn.primary");
await english.waitForSelector(".card");
ok((await ev(english, () => window.__app.deck.words[0].word)) === "hello" && (await ev(english, () => window.__app.level)) === "A1", "the English list, with the chosen level");
ok((await ev(english, () => window.__app.deckId)) === "en-pl", "its deck is en-pl");
ok((await ev(page, () => window.__app.game.player.name)) === "Zed Quux", "hero carries the name");
await page.tap(".tab:has-text('Dungeon')");
ok(await page.isVisible(".dg-locked") && (await page.textContent(".dg-locked")).includes("Words: 18 / 20"), "with 18 words the dungeon stays closed and says how many are missing");
ok(await page.isVisible(".dg-locked .btn:has-text('Add words')"), "and offers to add words");
await page.evaluate(() => window.__app.addWords(JSON.stringify({ words: [{ word: "le chat", translation: "the cat" }, { word: "le chien", translation: "the dog" }] })));
await page.tap(".tab:has-text('Study')"); await page.tap(".tab:has-text('Dungeon')");
ok(!(await page.isVisible(".dg-locked")), "with 20 words it opens");
if (await page.$(".hero-pick")) await page.tap(".hero-pick >> nth=1");
await page.tap(".screen:not([hidden]) .btn:has-text('Gear')");
await page.waitForSelector(".doll");
ok((await page.textContent(".dg")).includes("Zed Quux"), "inventory shows the hero's name");
await ev(page, () => { window.__app.deck.words[0].level = 2; window.__app.saveWords(); return window.__app.pending; });
await page.reload();
await page.waitForSelector(".card");
ok(!(await page.isVisible(".welcome")), "reload goes straight into the app");
ok((await ev(page, () => window.__app.deck.words[0].level)) === 2, "progress is stored under the name");

// ---- Update words keeps progress, adds new cards (the repo list is faked with one extra card)
await page.route("**/users/zed-quux/pl-en/words.json", (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([
  ...[...Array(15).keys()].map((i) => ({ word: `w${i}`, translation: `t${i}` })), { word: "pies", translation: "dog" }]) }));
await page.tap(".tab:has-text('More')");
await page.tap(".row.link:has-text('Profile')");
ok(!(await page.isVisible(".btn:has-text('Update words')")), "a name that began with a starter deck has no update button");
await ev(page, () => window.__app.updateWords());
await page.waitForTimeout(400);
ok((await ev(page, () => window.__app.deck.words.length)) >= 16, "update adds the new cards");
ok((await ev(page, () => window.__app.deck.words[0].level)) === 2, "update keeps the progress of existing cards");
await page.close();

// ---- the repo has a folder for this name: cards load without levels, per-name storage
page = await fresh();
await sign(page, "DEVORIAH");
await page.waitForSelector(".card");
ok((await ev(page, () => window.__app.deck.words.length)) === repoWords, "name matches the folder whatever the case");
ok((await ev(page, () => window.__app.deck.words.every((w) => w.level === null))), "repo cards carry no progress");
ok((await ev(page, () => Object.keys(window.__app.conj).length)) > 0, "tables are loaded from the same folder");
await page.close();

// ---- changing the name and coming back finds the same data
page = await fresh();
await sign(page, "Devoriah");
await page.waitForSelector(".card");
await ev(page, () => { window.__app.deck.words[0].level = 3; window.__app.saveWords(); return window.__app.pending; });
await page.tap(".tab:has-text('More')");
await page.tap(".row.link:has-text('Profile')");
await page.tap(".btn:has-text('Change')");
await page.tap(".sheet .btn:has-text('Change')");
await page.waitForSelector(".welcome input");
await sign(page, "Devoriah");
await page.waitForSelector(".card");
ok((await ev(page, () => window.__app.deck.words[0].level)) === 3, "changing the name and back finds the same data");
await page.close();

ok(errors.length === 0, "no console errors " + errors.join(" | "));
await browser.close(); server.close?.();
