// The menu follows the language the person speaks (the meanings of the deck) and can be changed in More.
import { chromium, devices } from "playwright";
import { serve } from "../../tools/serve.mjs";

const server = await serve(4200);
const browser = await chromium.launch();
const errors = [];
const ok = (c, msg) => { if (!c) { console.error("FAIL:", msg); process.exitCode = 1; } else console.log("ok  ", msg); };
async function phone(locale = "en-US") {
  const ctx = await browser.newContext({ ...devices["Pixel 7"], locale, serviceWorkers: "block" });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("http://localhost:4200/");
  await page.waitForSelector(".welcome input");
  return page;
}
const setLang = async (p, v) => { await Promise.all([p.waitForNavigation(), p.evaluate((x) => window.__app.setUiLanguage(x), v).catch(() => {})]); await p.waitForSelector(".card"); };
const tabs = (p) => p.$$eval(".tab", (els) => els.map((e) => e.textContent.replace(/[^\p{L}]/gu, "")));

const a = await phone();
await a.fill(".welcome input", "Devoriah"); await a.tap(".welcome .btn.primary"); await a.waitForSelector(".card");
ok((await tabs(a)).includes("More"), "Polish->English deck (meanings in English): menu in English");
await a.tap(".tab >> nth=4");
await a.tap(".row.link:has-text('Profile')");
ok(await a.isVisible("text=Menu language: Automatic (English)"), "More shows 'Automatic (English)'");
await setLang(a, "pl");
const pl = await tabs(a);
ok(["Nauka", "Powtórki", "Loch", "Szukaj", "Więcej"].every((x, i) => pl[i] === x), "choosing Polski: tabs " + pl.join("/"));
await a.reload(); await a.waitForSelector(".card");
ok((await tabs(a))[0] === "Nauka", "the choice is remembered");
await setLang(a, "");
ok((await tabs(a)).includes("More"), "Automatic goes back to the deck's language");

const b = await phone();
await b.fill(".welcome input", "Newcomer"); await b.tap(".welcome .btn.primary");
await b.waitForSelector(".welcome .stack button");
await b.tap(".welcome .stack button:text-is(\"Polski\")");
await b.waitForFunction(() => document.querySelector(".welcome")?.textContent?.includes("Chcę się uczyć"), null, { timeout: 5000 }).catch(() => {});   // the translations are fetched first
ok((await b.textContent(".welcome")).includes("Chcę się uczyć"), "choosing Polski switches the start screen to Polish");
await b.tap(".welcome .stack button >> nth=0");
await b.tap(".welcome .btn:has-text(\"Skip\"), .welcome .btn:has-text(\"Pomiń\")"); await b.tap(".welcome .aw-review ~ .btn.primary");
await b.waitForSelector(".card");
ok((await tabs(b))[0] === "Nauka", "English->Polish deck (a Polish speaker): menu in Polish");

const c = await phone();
await c.fill(".welcome input", "Latvian"); await c.tap(".welcome .btn.primary");
await c.waitForSelector(".welcome .stack button");
await c.tap(".welcome .stack button:text-is(\"Lietuvių\")");
await c.tap(".welcome .stack button >> nth=0");
await c.tap(".welcome .btn:has-text(\"Skip\"), .welcome .btn:has-text(\"Praleisti\")"); await c.tap(".welcome .aw-review ~ .btn.primary");
await c.waitForSelector(".card");
ok((await tabs(c))[0] === "Mokymasis", "Latvian->Lithuanian deck (a Lithuanian speaker): menu in Lithuanian");

// the start screen speaks the phone's language (English when there is no translation for it) and offers that language first
for (const [locale, said, first] of [["pl-PL", "Mówię po", "Polski"], ["lt-LT", "Aš kalbu", "Lietuvių"], ["de-DE", "I speak", "English"]]) {
  const p = await phone(locale);
  await p.fill(".welcome input", "Someone " + locale); await p.tap(".welcome .btn.primary");
  await p.waitForSelector(".welcome .stack button");
  ok((await p.textContent(".welcome")).includes(said) && (await p.textContent(".welcome .stack button >> nth=0")) === first, `phone ${locale}: "${said}", ${first} first`);
}

ok(errors.length === 0, "no errors " + errors.join(" | "));
await browser.close(); server.close();
