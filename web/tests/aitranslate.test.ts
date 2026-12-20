import { test } from "node:test";
import assert from "node:assert/strict";
import { TEXTS_PER_REQUEST, aiTranslateAvailable, checkTranslations, parseObject, translateMenus, translatePrompt } from "../src/core/aitranslate";
import type { AiProvider } from "../src/core/aidecks";
import { features } from "../src/features";
import { ensureDict, isUiLang, langOfDeck, registerGenerated, setDictCache, setUiLang, t, uiLangName, registerDict } from "../src/i18n";

test("switched off", () => { assert.equal(features.aiTranslate, false); assert.equal(aiTranslateAvailable(), false); });

test("parse an answer: fenced, with text around, or broken", () => {
  assert.deepEqual(parseObject('Here:\n```json\n{"a": "b"}\n```\nDone'), { a: "b" });
  assert.deepEqual(parseObject('{"a": "b"}'), { a: "b" });
  assert.equal(parseObject("sorry"), null); assert.equal(parseObject("[1]"), null); assert.equal(parseObject('{"a": '), null);
});

test("check: missing, empty and changed {} are refused, the rest is kept", () => {
  const texts = ["Add words", "Restored {} cards.", "Hello {} and {}", "Save"];
  const r = checkTranslations(texts, { "Add words": "Añadir palabras", "Restored {} cards.": "Restauradas tarjetas.", "Hello {} and {}": "Hola {} y {}", Save: "  " });
  assert.deepEqual(r.good, { "Add words": "Añadir palabras", "Hello {} and {}": "Hola {} y {}" });
  assert.equal(r.problems.length, 2);
  assert.equal(checkTranslations(texts, null).problems.length, 1);
});

test("the prompt names the language and lists the texts", () => {
  const p = translatePrompt("Spanish", ["Add words", "Restored {} cards."]);
  assert.match(p, /into Spanish/); assert.match(p, /"Restored \{\} cards\."/); assert.match(p, /EXACTLY as given/);
});

/** A fake AI that translates by prefixing "es:"; `breakOnce` returns garbage for one request, `dropOne` forgets a text. */
function fake(opts: { garbageAt?: number; dropFirst?: boolean } = {}) {
  let n = 0; const prompts: string[] = [];
  const provider: AiProvider = { name: "f", ready: () => true, async complete(prompt) {
    prompts.push(prompt); n++;
    if (opts.garbageAt === n) return "no idea";
    const texts: string[] = JSON.parse(prompt.slice(prompt.indexOf("TEXTS:\n") + 7));
    const out: Record<string, string> = {};
    texts.forEach((x, i) => { if (opts.dropFirst && n === 1 && i === 0) return; out[x] = "es:" + x; });
    return "```json\n" + JSON.stringify(out) + "\n```";
  } };
  return { provider, prompts };
}
const texts = Array.from({ length: 95 }, (_, i) => `Text number ${i} {}`);

test("translating: requests of 40, saved after each, progress reported", async () => {
  const f = fake(); const saved: number[] = []; const prog: string[] = [];
  const r = await translateMenus({ language: "es", provider: f.provider, texts, save: (d) => { saved.push(Object.keys(d).length); }, onProgress: (d, n) => prog.push(`${d}/${n}`) });
  assert.equal(TEXTS_PER_REQUEST, 40); assert.equal(f.prompts.length, 3);
  assert.equal(r.missing, 0); assert.equal(r.stopped, "done"); assert.deepEqual(saved, [40, 80, 95]); assert.equal(prog.at(-1), "3/3");
  assert.equal(r.dict["Text number 7 {}"], "es:Text number 7 {}");
});

test("a bad answer is asked again, a forgotten text is asked again alone, a hopeless request leaves English", async () => {
  const f = fake({ dropFirst: true });
  const r = await translateMenus({ language: "es", provider: f.provider, texts: texts.slice(0, 5) });
  assert.equal(r.missing, 0); assert.equal(f.prompts.length, 2);
  assert.match(f.prompts[1], /Text number 0 \{\}/); assert.doesNotMatch(f.prompts[1], /Text number 1 \{\}/);
  const bad = fake({ garbageAt: 1 }); let retries = 0;
  const r2 = await translateMenus({ language: "es", provider: bad.provider, texts: texts.slice(0, 5), onRetry: () => retries++ });
  assert.equal(r2.missing, 0); assert.equal(retries, 1);
  const hopeless: AiProvider = { name: "h", ready: () => true, async complete() { return "never"; } };
  const r3 = await translateMenus({ language: "es", provider: hopeless, texts: texts.slice(0, 5), retries: 1 });
  assert.equal(r3.missing, 5);
});

test("it resumes: texts kept from an earlier try are not asked again; a stop keeps what was written", async () => {
  const f = fake();
  const have = Object.fromEntries(texts.slice(0, 50).map((x) => [x, "kept"]));
  const r = await translateMenus({ language: "es", provider: f.provider, texts, have });
  assert.equal(f.prompts.length, 2); assert.equal(r.dict[texts[3]], "kept"); assert.equal(r.missing, 0);
  const ctl = new AbortController(); let calls = 0;
  const p: AiProvider = { name: "s", ready: () => true, async complete(prompt) { calls++; const out = JSON.parse(prompt.slice(prompt.indexOf("TEXTS:\n") + 7)).reduce((o: Record<string, string>, x: string) => ({ ...o, [x]: x }), {}); ctl.abort(); return JSON.stringify(out); } };
  const r2 = await translateMenus({ language: "es", provider: p, texts, signal: ctl.signal });
  assert.equal(r2.stopped, "cancelled"); assert.equal(calls, 1); assert.equal(r2.missing, 55);
});

test("a language the AI translated is a menu language: kept copies load, texts are translated, the deck suggests it", async () => {
  assert.equal(isUiLang("es"), false); assert.equal(langOfDeck("de-es"), "en");
  setDictCache({ load: async (l) => (l === "es" ? { dict: { "Add words": "Añadir palabras", "Restored {} cards.": "{} tarjetas restauradas." }, name: "Español" } : undefined) });
  assert.equal(await ensureDict("es"), true); assert.equal(await ensureDict("de"), false);
  assert.equal(isUiLang("es"), true); assert.equal(uiLangName("es"), "Español"); assert.equal(uiLangName("pl"), "Polski");
  assert.equal(langOfDeck("de-es"), "es");
  setUiLang("es");
  assert.equal(t("Add words"), "Añadir palabras"); assert.equal(t("Restored 3 cards."), "3 tarjetas restauradas."); assert.equal(t("Unknown text"), "Unknown text");
  setUiLang("en"); setDictCache(null);
  void registerGenerated; void registerDict;
});
