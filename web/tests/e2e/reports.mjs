// "Report a mistake" in the card menu: the AI / checked line, the report goes online with what the card said, a report made
// without a connection waits and is sent later, and a phone that is not signed in gets an e-mail instead.
import { chromium, devices } from "playwright";
import { memoryFirestore } from "../fakefirestore.mjs";
import { serve } from "../../tools/serve.mjs";
import { begin } from "../e2e-helpers.mjs";

const server = await serve(4210);
const browser = await chromium.launch();
const errors = [];
const ok = (c, msg) => { if (!c) { console.error("FAIL:", msg); process.exitCode = 1; } else console.log("ok  ", msg); };
const fs = memoryFirestore();
const ctx = await browser.newContext({ ...devices["Pixel 7"], serviceWorkers: "block" });
const a = await ctx.newPage();
a.on("pageerror", (e) => errors.push(e.message));
a.on("console", (m) => m.type() === "error" && !/404|403|400|ERR_INTERNET_DISCONNECTED|Failed to load/.test(m.text()) && errors.push(m.text()));
await a.route("**/firebase-config.json", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ projectId: "demo", apiKey: "KEY" }) }));
await a.route("https://firestore.googleapis.com/**", fs.route);
await a.route("https://identitytoolkit.googleapis.com/**", fs.route);
await a.route("https://securetoken.googleapis.com/**", fs.route);
await a.goto("http://localhost:4210/");
await begin(a, "Devoriah");
await a.waitForSelector(".card");
await a.waitForFunction(() => window.__app.cloudStatus !== "off");
const reports = () => [...fs.docs.keys()].filter((k) => k.startsWith("reports/"));

await a.tap(".card .more-btn");
ok((await a.textContent(".sheet.open")).includes("Made with AI, not checked by a person yet."), "the menu says the card is AI-made and unchecked");
await a.tap(".sheet.open .list-btn:has-text('Report a mistake')");
await a.waitForSelector(".sheet.open textarea");
await a.tap(".sheet.open .seg-btn:text-is('Sentence')");
await a.fill(".sheet.open textarea", "The verb is in the wrong tense");
const shown = await a.evaluate(() => window.__app.deck.current);
await a.tap(".sheet.open .btn:text-is('Send report')");
await a.waitForSelector(".toast:has-text('report was sent')");
ok(reports().length === 1, "the report is online");
const r1 = fs.docs.get(reports()[0]);
ok(r1.what === "sentence" && r1.note.includes("wrong tense") && r1.word === shown.word && r1.meaning === shown.translation && r1.deck === "pl-en", "it holds the card as the learner saw it, the kind and the note");

// no connection: the report waits
await a.unroute("https://firestore.googleapis.com/**");
await a.route("https://firestore.googleapis.com/**", (r) => r.abort());
await a.tap(".card .more-btn");
await a.tap(".sheet.open .list-btn:has-text('Report a mistake')");
await a.waitForSelector(".sheet.open textarea");
await a.tap(".sheet.open .btn:text-is('Send report')");
await a.waitForSelector(".toast:has-text('No connection')");
ok(reports().length === 1, "offline: nothing is sent yet");
await a.unroute("https://firestore.googleapis.com/**");
await a.route("https://firestore.googleapis.com/**", fs.route);
await a.evaluate(() => window.__app.flushReports());
ok(reports().length === 2, "back online: the waiting report is sent");
await a.evaluate(() => window.__app.flushReports());
ok(reports().length === 2, "and it is not sent twice");

// the dictionary lookup is cache first
fs.docs.set("dictionary/pl-en__kot", { data: '{"translation":"cat"}', source: "checked", updated: "2026-12-08" });
const l1 = await a.evaluate(() => window.__app.lookupInDictionary("kot"));
const l2 = await a.evaluate(() => window.__app.lookupInDictionary("Kot"));
ok(l1.from === "online" && l1.entry.source === "checked" && l2.from === "cache", "the dictionary answers online once, then from the phone");
ok(await a.evaluate(() => window.__app.lookupInDictionary("nieistniejace")) === null, "a word nobody made yet is null");
ok(errors.length === 0, "no errors " + errors.join(" | "));
await browser.close(); server.close();
