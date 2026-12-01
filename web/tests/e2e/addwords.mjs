// Add words: prompt is built from the list, bad answers are explained, a good answer adds cards + tables and survives a reload.
import { chromium, devices } from "playwright";
import { serve } from "../../tools/serve.mjs";

const server = await serve(4197);
const browser = await chromium.launch();
const errors = [];
const ok = (c, msg) => { if (!c) { console.error("FAIL:", msg); process.exitCode = 1; } else console.log("ok  ", msg); };
const ctx = await browser.newContext({ ...devices["Pixel 7"], serviceWorkers: "block", permissions: ["clipboard-read", "clipboard-write"] });
const page = await ctx.newPage();
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => m.type() === "error" && !/404/.test(m.text()) && errors.push(m.text()));
await page.goto("http://localhost:4197/");
await page.waitForSelector(".welcome input");
await page.fill(".welcome input", "Devoriah"); await page.tap(".welcome .btn.primary");
await page.waitForSelector(".card");
const before = await page.evaluate(() => window.__app.deck.words.length);
await page.tap(".tab:has-text('More')");
await page.tap(".btn:has-text('Add words')");
await page.waitForSelector(".sheet.open textarea");
const areas = page.locator(".sheet.open textarea");
await areas.nth(0).fill("1. kot\n- pić\n\n  zielony");
await page.tap(".sheet.open .btn:has-text('Copy the prompt')");
await page.waitForTimeout(300);
const clip = await page.evaluate(() => navigator.clipboard.readText()).catch(() => "");
ok(clip.includes("WORDS:\n- kot\n- pić\n- zielony") && !clip.includes("{WORDS}"), "prompt copied with the words inserted");

await areas.nth(1).fill("not json at all");
await page.tap(".sheet.open .btn:has-text('Check and add')");
await page.waitForSelector(".aw-bad");
ok((await page.textContent(".aw-bad")).includes("Nothing was added"), "invalid JSON is refused");
ok((await page.evaluate(() => window.__app.deck.words.length)) === before, "nothing was added");

const Q7 = ["a", "b", "c", "d", "e", "f", "g"];
const good = { words: [{ word: "kot", translation: "cat" }, { word: "pić", translation: "to drink" }],
  verbs: [{ card: "pić", verbs: [{ infinitive: "pić", aspect: "imperfective", forms: ["1", "2", "3", "4", "5", "6"] }] }],
  nouns: [{ card: "kot", nouns: [{ lemma: "kot", gender: "m", singular: Q7, plural: Q7 }] }],
  sentences: [{ pl: "Kot pije.", en: "The cat drinks.", words: ["kot", "pić"] }] };
await areas.nth(1).fill(JSON.stringify({ ...good, verbs: [{ card: "nope", verbs: [] }] }));
await page.tap(".sheet.open .btn:has-text('Check and add')");
await page.waitForSelector(".aw-bad");
ok((await page.textContent(".aw-result")).includes("Copy the problems"), "problems come with a copy button");

// a long list (over 8 words) asks the AI for a text file
await areas.nth(0).fill("a1\na2\na3\na4\na5\na6\na7\na8\na9");
await page.tap(".sheet.open .btn:has-text('Copy the prompt')");
await page.waitForTimeout(300);
const longClip = await page.evaluate(() => navigator.clipboard.readText()).catch(() => "");
ok(longClip.includes("LONG LIST (9 words)") && longClip.includes("new_words.txt"), "over 8 words the prompt asks for a text file");
await areas.nth(0).fill("kot\npić");
await page.tap(".sheet.open .btn:has-text('Copy the prompt')");
await page.waitForTimeout(300);
ok(!(await page.evaluate(() => navigator.clipboard.readText()).catch(() => "")).includes("LONG LIST"), "a short list keeps the chat answer");

// the answer arrives as a text file (with a BOM, like some editors save it): loaded and checked at once
await page.setInputFiles(".sheet.open input[type=file]", { name: "new_words.txt", mimeType: "text/plain", buffer: Buffer.from("\uFEFF" + JSON.stringify(good)) });
await page.waitForSelector(".aw-ok");
const added = await page.evaluate(() => ({ n: window.__app.deck.words.length, has: window.__app.deck.words.some((w) => w.word === "kot"), conj: !!window.__app.conj["pić"], decl: !!window.__app.decl["kot"] }));
ok(added.n === before + 2, "the two new cards are appended");
ok(added.has && added.conj && added.decl, "cards and tables are available");
await page.evaluate(() => window.__app.pending);
await page.reload();
await page.waitForSelector(".card");
ok(await page.evaluate(() => !!window.__app.decl["kot"] && window.__app.deck.words.some((w) => w.word === "kot")), "survives a reload");

// ---- online copy (Firestore is a fake served by the test; the config is served too)
const store = new Map();
const calls = [];
await page.route("**/firebase-config.json", (route) => route.fulfill({ contentType: "application/json", body: JSON.stringify({ projectId: "demo", apiKey: "KEY" }) }));
await page.route("https://firestore.googleapis.com/**", async (route) => {
  const req = route.request(); const u = new URL(req.url());
  const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
  if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
  const id = decodeURIComponent(u.pathname.split("/").pop());
  calls.push(`${req.method()} ${id} ${u.searchParams.get("key")}`);
  if (req.method() === "PATCH") { store.set(id, JSON.parse(req.postData()).fields.data.stringValue); return route.fulfill({ status: 200, headers: cors, contentType: "application/json", body: "{}" }); }
  if (!store.has(id)) return route.fulfill({ status: 404, headers: cors, contentType: "application/json", body: "{}" });
  return route.fulfill({ status: 200, headers: cors, contentType: "application/json", body: JSON.stringify({ fields: { data: { stringValue: store.get(id) } } }) });
});
await page.reload();
await page.waitForSelector(".card");
await page.waitForFunction(() => window.__app.cloudStatus === "saved");
ok(calls.some((c) => c === "PATCH devoriah__pl-en KEY"), "the words added before are sent online when the app starts");
ok(JSON.parse(store.get("devoriah__pl-en")).length === 1, "the online copy holds the addition");
ok(!(await page.evaluate(() => document.body.innerHTML)).toLowerCase().includes("token"), "no mention of a token");
await page.tap(".tab:has-text('More')");
await page.tap(".btn:has-text('Add words')");
await page.waitForSelector(".aw-cloud");
ok((await page.textContent(".aw-send")).includes("saved online"), "the sheet says the words are saved online");
ok((await page.textContent(".sheet.open")).indexOf("Send for review") < 0, "there is no send button");

// another device (a fresh browser profile): same name, the online additions arrive on their own
const ctx2 = await browser.newContext({ ...devices["Pixel 7"], serviceWorkers: "block" });
const second = await ctx2.newPage();
for (const route of [["**/firebase-config.json", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ projectId: "demo", apiKey: "KEY" }) })],
  ["https://firestore.googleapis.com/**", (r) => {
    const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
    if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors });
    const id = decodeURIComponent(new URL(r.request().url()).pathname.split("/").pop());
    return r.fulfill({ status: 200, headers: cors, contentType: "application/json", body: JSON.stringify({ fields: { data: { stringValue: store.get(id) } } }) });
  }]]) await second.route(route[0], route[1]);
await second.goto("http://localhost:4197/");
await second.waitForSelector(".welcome input");
await second.fill(".welcome input", "Devoriah"); await second.tap(".welcome .btn.primary");
await second.waitForSelector(".card");
await second.waitForFunction(() => window.__app.deck.words.some((w) => w.word === "kot"), null, { timeout: 8000 });
ok(await second.evaluate(() => !!window.__app.decl["kot"] && window.__app.sentences.length > 0), "on the other device the words and tables arrive from the online copy");

// offline: Firestore unreachable -> the words stay on the phone and are announced as waiting
const ctx3 = await browser.newContext({ ...devices["Pixel 7"], serviceWorkers: "block" });
const third = await ctx3.newPage();
await third.route("**/firebase-config.json", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ projectId: "demo", apiKey: "KEY" }) }));
await third.route("https://firestore.googleapis.com/**", (r) => r.abort());
await third.goto("http://localhost:4197/");
await third.waitForSelector(".welcome input");
await third.fill(".welcome input", "Devoriah"); await third.tap(".welcome .btn.primary");
await third.waitForSelector(".card");
await third.waitForFunction(() => window.__app.cloudStatus === "waiting");
ok(await third.evaluate(() => window.__app.deck.words.length > 0), "offline: the app still works and says it is waiting");
ok(errors.length === 0, "no page errors " + errors.join("|"));
await browser.close(); server.close();
