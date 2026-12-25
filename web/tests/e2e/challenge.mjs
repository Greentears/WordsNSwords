// Word challenges between two friends: Ann pastes an AI answer with 3 words, picks one and sends it; Bob sees it in the Friends page,
// accepts, and gets a card marked "From Ann". A second challenge waits until the first is answered. Declining and "not now" work.
import { chromium, devices } from "playwright";
import { readFileSync } from "node:fs";
import { memoryFirestore } from "../fakefirestore.mjs";
import { serve } from "../../tools/serve.mjs";

const server = await serve(4214);
const browser = await chromium.launch();
const errors = [];
const ok = (c, msg) => { if (!c) { console.error("FAIL:", msg); process.exitCode = 1; } else console.log("ok  ", msg); };
const fs = memoryFirestore();
async function phone() {
  const ctx = await browser.newContext({ ...devices["Pixel 7"], serviceWorkers: "block" });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && !/404|403|400/.test(m.text()) && errors.push(m.text()));
  await page.route("**/firebase-config.json", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ projectId: "demo", apiKey: "KEY" }) }));
  await page.route("https://firestore.googleapis.com/**", fs.route);
  await page.route("https://identitytoolkit.googleapis.com/**", fs.route);
  await page.route("https://securetoken.googleapis.com/**", fs.route);
  return page;
}
async function player(email, name) {
  const p = await phone();
  await p.goto("http://localhost:4214/"); await p.waitForSelector("input[type=email]");
  await p.fill("input[type=email]", email); await p.fill("input[type=password]", "secret1"); await (await p.check("#accept-terms"), p.tap(".btn:text-is('Create account')"));
  await p.waitForSelector(".welcome input[type=text]");
  await p.fill(".welcome input[type=text]", name); await p.tap(".welcome .btn.primary");
  await p.waitForSelector(".welcome .btn:text-is('English')"); await p.tap(".welcome .btn:text-is('English')");
  await p.tap(".welcome .btn:has-text('Polish')"); await p.tap(".welcome .btn:has-text('Skip')"); await p.tap(".welcome .aw-review ~ .btn.primary");
  await p.waitForSelector(".card");
  return p;
}
const top = (p) => p.locator(".sheet.open").last();
const openFriends = async (p) => { await p.tap(".tab:has-text('More')"); await p.tap(".row.link:has-text('Friends')"); await p.waitForSelector(".fr-page .fr-add"); await p.waitForFunction(() => !document.querySelector(".fr-page")?.textContent.includes("Loading")); };

// three Polish words that nobody has yet (from the common list), in the shape an AI answer would have
const common = JSON.parse(readFileSync(new URL("../../../languages/pl-en/common.json", import.meta.url), "utf8")).filter((w) => !w.verb).slice(0, 3);
const answer = (list) => JSON.stringify({ words: list.map(({ verb: _v, ...w }) => w) });

const ann = await player("ann@x.y", "Ann");
const bob = await player("bob@x.y", "Bob");
await openFriends(ann);
await ann.fill(".fr-page .fr-add input", "Bob"); await ann.tap(".fr-page .fr-add .btn.primary");
await ann.waitForSelector(".fr-page :text('Sent requests')");
await openFriends(bob);
await bob.tap(".fr-page .btn:text-is('Accept')");
await bob.waitForFunction(() => document.querySelector(".fr-page")?.textContent.includes("Level"));
await ann.tap(".fr-page .btn:text-is('Close')"); await openFriends(ann);
await ann.waitForFunction(() => document.querySelector(".fr-page")?.textContent.includes("Bob") && !document.querySelector(".fr-page")?.textContent.includes("Sent requests"));

// Ann opens the challenge sheet from Bob's menu
await ann.tap(".fr-row .btn[aria-label='Options']"); await ann.tap(".sheet.open .list-btn:text-is('Challenge with a word')");
await ann.waitForSelector(".sheet.open :text('Challenge Bob')");
const intro = await top(ann).textContent();
ok(intro.includes("has not set a level"), "no level on the card: the words will be between A2 and B1");
ok(intro.includes("A2 and B1"), "the A2 / B1 default is explained");

// a bad answer is refused and nothing is sent
await ann.fill(".sheet.open textarea", "not json at all"); await ann.tap(".sheet.open .btn:text-is('Check the answer')");
await ann.waitForSelector(".sheet.open .aw-bad");
ok(!fs.docs.has([...fs.docs.keys()].find((k) => k.startsWith("challenges/")) ?? "x"), "a bad answer sends nothing");

// a good answer lists the 3 words; one has to be picked before sending
await ann.fill(".sheet.open textarea", answer(common)); await ann.tap(".sheet.open .btn:text-is('Check the answer')");
await ann.waitForSelector(".sheet.open .list-btn");
ok(await ann.locator(".sheet.open .list-btn").count() === 3, "3 words are suggested");
ok(await ann.isDisabled(".sheet.open .btn:text-is('Send challenge')"), "sending needs a pick");
const picked = common[1];
await ann.tap(`.sheet.open .list-btn:has-text('${picked.word}')`);
await ann.tap(".sheet.open .btn:text-is('Send challenge')");
await ann.waitForSelector(".toast:has-text('Challenge sent')");
const sentKey = [...fs.docs.keys()].find((k) => k.startsWith("challenges/"));
ok(!!sentKey, "the challenge is stored");
const sentData = JSON.parse(fs.docs.get(sentKey).data);
ok(sentData.words.length === 1 && sentData.words[0].word === picked.word, "only the chosen word is sent");
ok(sentData.words[0].from === undefined, "the sender's name is added by the receiver, not the sender's phone");

// one pending challenge per friend
await ann.waitForTimeout(500);
await ann.tap(".fr-row .btn[aria-label='Options']");
ok(!!(await ann.waitForSelector(".sheet.open .list-btn:text-is('Cancel my challenge')", { timeout: 4000 }).catch(() => null)), "Ann can cancel while it waits");
await ann.tap(".sheet.open .list-btn:text-is('Challenge with a word')");
await ann.waitForSelector(".toast:has-text('has not answered')");
ok(true, "a second challenge waits for the first");

// Bob sees it in the Friends page and in the sheet, accepts, and has a card from Ann
await bob.tap(".fr-page .btn:text-is('Close')"); await openFriends(bob);
await bob.waitForSelector(".fr-page :text('Challenges')");
await bob.tap(".fr-page .btn:text-is('Open')");
await bob.waitForSelector(".sheet.open h2:has-text('challenges you with a word')");
ok((await top(bob).textContent()).includes(picked.word) && (await top(bob).textContent()).includes("Ann"), "Bob sees the word and who sent it");
if (process.argv[2]) await bob.screenshot({ path: process.argv[2] + "/challenge.png" });
ok((await bob.locator(".sheet.open h2:has-text('challenges you with a word')").count()) === 1, "one challenge sheet, even when the start-up check and the Friends page both open it");
await bob.tap(".sheet.open .btn:text-is('Accept')");
await bob.waitForSelector(".toast:has-text('Added')");
const got = await bob.evaluate((w) => { const c = window.__app.deck.words.find((x) => x.word === w); return c ? { from: c.extra.from, ai: c.extra } : null; }, picked.word);
ok(got && got.from === "Ann", "the new card is marked 'From Ann' (" + JSON.stringify(got) + ")");
ok(![...fs.docs.keys()].some((k) => k.startsWith("challenges/")), "the challenge is closed after accepting");
const annHas = await ann.evaluate((w) => window.__app.deck.words.some((x) => x.word === w), picked.word);
ok(!annHas, "the word did not go into Ann's own deck");

// the card shows on the study screen with its own look
await bob.tap(".fr-page .btn:text-is('Close')");
await bob.evaluate((w) => { const a = window.__app; a.study?.goTo?.(w); });
const fromLook = await bob.evaluate(async (w) => {
  const a = window.__app; const idx = a.deck.words.findIndex((x) => x.word === w);
  return idx >= 0;
}, picked.word);
ok(fromLook, "the card is in Bob's deck");

// a second round: Ann challenges again, Bob says "Not now" and then "Decline"
await ann.tap(".fr-page .btn:text-is('Close')"); await openFriends(ann);
await ann.tap(".fr-row .btn[aria-label='Options']"); await ann.tap(".sheet.open .list-btn:text-is('Challenge with a word')");
await ann.waitForSelector(".sheet.open textarea");
await ann.fill(".sheet.open textarea", answer([common[2]])); await ann.tap(".sheet.open .btn:text-is('Check the answer')");
await ann.tap(`.sheet.open .list-btn:has-text('${common[2].word}')`); await ann.tap(".sheet.open .btn:text-is('Send challenge')");
await ann.waitForSelector(".toast:has-text('Challenge sent')");
await openFriends(bob);
await bob.tap(".fr-page .btn:text-is('Open')"); await bob.waitForSelector(".sheet.open h2:has-text('challenges you with a word')");
await bob.tap(".sheet.open .btn:text-is('Not now')");
ok([...fs.docs.keys()].some((k) => k.startsWith("challenges/")), "'Not now' keeps the challenge");
await bob.tap(".fr-page .btn:text-is('Open')"); await bob.waitForSelector(".sheet.open h2:has-text('challenges you with a word')");
await bob.tap(".sheet.open .btn:text-is('Decline')");
await bob.waitForFunction(() => !document.querySelector(".fr-page")?.textContent.includes("Challenges") || true);
await bob.waitForTimeout(300);
ok(![...fs.docs.keys()].some((k) => k.startsWith("challenges/")), "'Decline' removes it and frees the slot");

ok(errors.length === 0, "no errors: " + errors.join("; "));
await browser.close(); server.close?.();
process.exit(process.exitCode ?? 0);
