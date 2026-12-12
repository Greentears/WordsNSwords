import { test } from "node:test";
import assert from "node:assert/strict";
import { findVoice, hasVoice, languageTag, sayAndWait, translationTag, SLOW_RATE, SPEECH_RATE, stopSpeaking } from "../src/core/speech";
import { PAUSE_BEFORE_TRANSLATION, PAUSE_BETWEEN, runAutoplay, type AutoplayEnv } from "../src/core/autoplay";

/** A phone with these voices; each utterance ends (or fails) as `behaviour` says. */
function fakePhone(langs: string[], behaviour: "end" | "error" | "interrupt" = "end") {
  const spoken: { text: string; lang: string; rate: number }[] = [];
  const g = globalThis as Record<string, unknown>;
  g.window = globalThis;
  g.SpeechSynthesisUtterance = class { text: string; lang = ""; voice: unknown; rate = 1; onend: (() => void) | null = null; onerror: ((e: { error: string }) => void) | null = null; constructor(t: string) { this.text = t; } };
  g.speechSynthesis = {
    getVoices: () => langs.map((lang) => ({ lang, name: lang })), addEventListener() {}, removeEventListener() {}, cancel() {},
    speak(u: { text: string; lang: string; rate: number; onend: () => void; onerror: (e: { error: string }) => void }) {
      spoken.push({ text: u.text, lang: u.lang, rate: u.rate });
      setTimeout(() => (behaviour === "end" ? u.onend() : u.onerror({ error: behaviour === "interrupt" ? "interrupted" : "synthesis-failed" })), 1);
    },
  };
  return spoken;
}
const noPhone = () => { const g = globalThis as Record<string, unknown>; delete g.window; delete g.speechSynthesis; delete g.SpeechSynthesisUtterance; };

test("a voice is found by exact language first, then by language alone", () => {
  const list = [{ lang: "pl_PL" }, { lang: "fr-CA" }, { lang: "fr-FR" }, { lang: "en-US" }];
  assert.equal(findVoice(list, "fr-FR")?.lang, "fr-FR", "the exact one wins over fr-CA");
  assert.equal(findVoice(list, "pl-PL")?.lang, "pl_PL", "Android writes pl_PL");
  assert.equal(findVoice(list, "en-GB")?.lang, "en-US", "any English voice will do");
  assert.equal(findVoice(list, "lv-LV"), undefined);
  assert.equal(translationTag("pl-en"), "en-GB");
  assert.equal(translationTag("nl-fr"), "fr-FR");
  assert.equal(languageTag("nl-fr"), "nl-NL");
});

test("the audio exercise is offered only when the phone has a voice", async () => {
  noPhone();
  assert.equal(await hasVoice("pl-PL"), false, "no speech support at all");
  fakePhone(["fr-FR", "en-GB"]);
  assert.equal(await hasVoice("fr-FR"), true);
  assert.equal(await hasVoice("lv-LV"), false, "no Latvian voice installed");
  noPhone();
});

test("saying a sentence waits for its end and reports what happened", async () => {
  const spoken = fakePhone(["pl-PL"]);
  assert.equal(await sayAndWait("Ona (idzie) do domu.", "pl-PL"), "ok");
  assert.deepEqual(spoken[0], { text: "Ona idzie do domu.", lang: "pl-PL", rate: SPEECH_RATE }, "brackets are not read out");
  assert.equal(await sayAndWait("Wolniej", "pl-PL", SLOW_RATE), "ok");
  assert.equal(spoken[1].rate, SLOW_RATE);
  assert.equal(await sayAndWait("Bonjour", "fr-FR"), "no-voice");
  fakePhone(["pl-PL"], "error");
  assert.equal(await sayAndWait("Cześć", "pl-PL"), "error");
  fakePhone(["pl-PL"], "interrupt");
  assert.equal(await sayAndWait("Cześć", "pl-PL"), "cancelled", "stopping the voice is not an error");
  stopSpeaking();
  noPhone();
  assert.equal(await sayAndWait("x", "pl-PL"), "unsupported");
});

function env(over: Partial<AutoplayEnv> & { count: number }) {
  const log: string[] = [];
  let cancelAfter = Infinity;
  const e: AutoplayEnv = {
    start: 0, cancelled: () => log.length >= cancelAfter,
    sleep: async (ms) => { log.push(`wait ${ms}`); },
    speakSentence: async (i) => { log.push(`say ${i}`); return "ok"; },
    speakTranslation: async (i) => { log.push(`translate ${i}`); return "ok"; },
    phase: (i, p) => { log.push(`${p} ${i}`); },
    ...over,
  };
  return { e, log, cancelAfter: (n: number) => { cancelAfter = n; } };
}

test("autoplay: sentence, a pause, its translation, a longer pause, then the next one", async () => {
  const { e, log } = env({ count: 2 });
  assert.deepEqual(await runAutoplay(e), { state: "done" });
  assert.deepEqual(log, [
    "listen 0", "say 0", `wait ${PAUSE_BEFORE_TRANSLATION}`, "reveal 0", "translate 0", `wait ${PAUSE_BETWEEN}`,
    "listen 1", "say 1", `wait ${PAUSE_BEFORE_TRANSLATION}`, "reveal 1", "translate 1", `wait ${PAUSE_BETWEEN}`,
  ]);
});

test("autoplay can start in the middle, skip the spoken translation, stop on request and report a broken voice", async () => {
  const mid = env({ count: 3, start: 2, speakTranslation: null });
  assert.deepEqual(await runAutoplay(mid.e), { state: "done" });
  assert.deepEqual(mid.log, ["listen 2", "say 2", `wait ${PAUSE_BEFORE_TRANSLATION}`, "reveal 2", `wait ${PAUSE_BETWEEN}`, `wait ${PAUSE_BETWEEN}`], "with no translation voice there is more time to read it");
  const stop = env({ count: 5 });
  stop.cancelAfter(4);      // stopped while the first translation is being read
  assert.deepEqual(await runAutoplay(stop.e), { state: "cancelled", at: 0 });
  assert.ok(!stop.log.includes("listen 1"), "nothing plays after the stop");
  const broken = env({ count: 3, speakSentence: async () => "no-voice" });
  assert.deepEqual(await runAutoplay(broken.e), { state: "failed", at: 0, why: "no-voice" });
  const interrupted = env({ count: 3, speakSentence: async () => "cancelled" });
  assert.deepEqual(await runAutoplay(interrupted.e), { state: "cancelled", at: 0 });
});

import { warmUpSpeech } from "../src/core/speech";
test("the speech warm-up says one silent sentence, once per language, and only with a voice", async () => {
  const spoken: { text: string; volume: number }[] = [];
  const voice = { lang: "pl-PL", name: "Polish", localService: true, default: false, voiceURI: "pl" };
  const g = globalThis as Record<string, unknown>;
  g.SpeechSynthesisUtterance = class { text: string; volume = 1; lang = ""; voice: unknown; rate = 1; constructor(t: string) { this.text = t; } };
  g.window = { speechSynthesis: { getVoices: () => [voice], speaking: false, pending: false, speak: (u: { text: string; volume: number }) => spoken.push(u), cancel() {}, addEventListener() {}, removeEventListener() {} }, SpeechSynthesisUtterance: g.SpeechSynthesisUtterance };
  g.speechSynthesis = (g.window as { speechSynthesis: unknown }).speechSynthesis;
  await warmUpSpeech("fr-FR");
  assert.equal(spoken.length, 0, "no French voice: nothing said");
  await warmUpSpeech("pl-PL");
  await warmUpSpeech("pl-PL");
  assert.equal(spoken.length, 1, "once for Polish");
  assert.equal(spoken[0].volume, 0, "silent");
  delete g.window; delete g.SpeechSynthesisUtterance; delete g.speechSynthesis;
});
