// Audio sentences: offered only with a voice for the language; Listen (reveal by hand) and Autoplay (reads by itself).
import { chromium, devices } from "playwright";
import { serve } from "../../tools/serve.mjs";

const server = await serve(4212);
const browser = await chromium.launch();
const errors = [];
const ok = (c, msg) => { if (!c) { console.error("FAIL:", msg); process.exitCode = 1; } else console.log("ok  ", msg); };
// a phone with these voices: every utterance is recorded and "ends" a moment later
const phone = (langs) => `(() => {
  window.__spoken = [];
  window.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } };
  const synth = { getVoices: () => ${JSON.stringify(langs)}.map((lang) => ({ lang, name: lang })), addEventListener() {}, removeEventListener() {},
    cancel() { this.cur && this.cur.onerror && this.cur.onerror({ error: "interrupted" }); this.cur = null; },
    speak(u) { if (u.volume === 0) { window.__warm = (window.__warm || 0) + 1; } else window.__spoken.push({ text: u.text, lang: u.lang, rate: u.rate }); this.cur = u; setTimeout(() => { if (this.cur === u) { this.cur = null; u.onend && u.onend(); } }, 30); } };
  Object.defineProperty(window, "speechSynthesis", { value: synth });
})();`;
async function open(langs) {
  const ctx = await browser.newContext({ ...devices["Pixel 7"], serviceWorkers: "block" });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.addInitScript(phone(langs));
  await page.goto("http://localhost:4212/");
  await page.waitForSelector(".welcome input, .card");
  if (await page.isVisible(".welcome")) { await page.fill(".welcome input", "Devoriah"); await page.tap(".welcome .btn.primary"); }
  await page.waitForSelector(".card");
  await page.evaluate(() => { window.__app.deck.words.slice(0, 40).forEach((w, i) => (w.level = i % 3)); window.__app.settings.audioMode = "off"; });
  await page.tap(".tab:has-text('Review')");
  await page.tap(".seg-btn:text-is('Sentences')");
  await page.waitForSelector("text=Number of sentences");
  return page;
}

// a phone without a Polish voice: no audio row
let page = await open(["en-GB", "fr-FR"]);
await page.waitForTimeout(500);
ok((await page.locator("text=Audio sentences").count()) === 0, "no Polish voice: the audio option is not offered");
await page.context().close();

// a phone with Polish and English voices
page = await open(["pl-PL", "en-GB"]);
await page.waitForSelector("text=Audio sentences");
ok(true, "with a Polish voice the audio option is offered");
// the first touch on the study screen wakes the engine silently (for the 🔊 button)
await page.tap(".tab:has-text('Study')");
await page.tap(".study .card");
await page.waitForFunction(() => window.__warm >= 1);
ok((await page.evaluate(() => window.__spoken.length)) === 0, "touching a study card wakes the speech engine without saying anything");
await page.tap(".tab:has-text('Review')");
await page.waitForSelector("text=Audio sentences");
await page.fill('input[aria-label="Number of sentences"]', "2");
await page.tap(".seg-btn:text-is('Listen')");
ok(!(await page.isVisible(".seg-btn:has-text('→')")), "the direction choice is hidden while audio is on");
await page.tap("button.sticky:text-is('Start')");
await page.waitForSelector(".audio-btn");
await page.waitForFunction(() => window.__warm >= 1);
ok((await page.evaluate(() => window.__warm)) === 1, "the speech engine was woken once with a silent sentence");
await page.waitForFunction(() => window.__spoken.length >= 1);
const first = await page.evaluate(() => window.__spoken[0]);
ok(first.lang === "pl-PL" && first.text.length > 3, "the sentence is read aloud as the card appears, in Polish");
ok((await page.locator(".sentence-big").count()) === 0, "the sentence is hidden until you reveal it");
await page.tap(".audio-btn");
await page.waitForFunction(() => window.__spoken.length >= 2);
ok((await page.evaluate(() => window.__spoken[1].text)) === first.text, "the button reads the same sentence again");
await page.tap("button:has-text('Slow')");
await page.tap(".audio-btn");
await page.waitForFunction(() => window.__spoken.length >= 3);
ok((await page.evaluate(() => window.__spoken[2].rate)) < (await page.evaluate(() => window.__spoken[1].rate)), "the slow button reads it slower");
await page.tap(".btn.primary:has-text('Reveal')");
await page.waitForSelector(".revealed-block");
const shown = await page.textContent(".qcard");
ok(shown.includes(first.text.replace(/\s+/g, " ").slice(0, 8)) && (await page.locator(".revealed-block p b").count()) > 0, "Reveal shows the sentence, its translation and the words used");
await page.tap(".btn.primary:has-text('Next')");
await page.waitForFunction(() => window.__spoken.length >= 4);
ok((await page.textContent(".screen:not([hidden]) .counter")).includes("2 of 2"), "Next goes to the second sentence, which is read automatically");
await page.tap("button:has-text('Exit')");
await page.waitForSelector("text=Number of sentences");

// autoplay: sentence, then its translation in English, by itself; pause and resume
await page.evaluate(() => { window.__spoken.length = 0; });
await page.tap(".seg-btn:text-is('Autoplay')");
await page.fill('input[aria-label="Number of sentences"]', "2");
await page.tap("button.sticky:text-is('Start')");
await page.waitForFunction(() => window.__spoken.length >= 2, null, { timeout: 15000 });
const pair = await page.evaluate(() => window.__spoken.slice(0, 2));
ok(pair[0].lang === "pl-PL" && pair[1].lang === "en-GB", "autoplay reads the sentence, then its translation in English");
ok((await page.locator(".revealed-block").count()) === 1, "the sentence and the words are shown while the translation is read");
await page.tap("button:has-text('Pause')");
const n = await page.evaluate(() => window.__spoken.length);
await page.waitForTimeout(4500);
ok((await page.evaluate(() => window.__spoken.length)) === n, "pause stops it, nothing more is read");
await page.tap("button:has-text('Play')");
await page.waitForFunction((k) => window.__spoken.length > k, n, { timeout: 8000 });
ok(true, "play carries on");
await page.waitForFunction(() => window.__spoken.length >= 6, null, { timeout: 20000 });
await page.waitForSelector("text=Number of sentences", { timeout: 15000 });
ok(true, "after the last sentence it returns to the setup");
ok(errors.length === 0, "no errors " + errors.join(" | "));
await browser.close(); server.close();
