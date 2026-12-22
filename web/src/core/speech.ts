// Reading a word aloud with the device's built-in voice (the browser's speech synthesis).
// Nothing is downloaded or sent anywhere; which languages work depends on the voices installed on the phone.

const LANGUAGE_TAGS: Record<string, string> = { pl: "pl-PL", fr: "fr-FR", en: "en-GB", de: "de-DE", es: "es-ES", it: "it-IT", nl: "nl-NL", lv: "lv-LV", ja: "ja-JP", ko: "ko-KR", lt: "lt-LT" };

/** BCP-47 tag for a deck id like "pl-en": the language being learned (the first part). */
export const languageTag = (deckId: string): string => LANGUAGE_TAGS[deckId.split("-")[0]] ?? deckId.split("-")[0];

/** The language being translated into, for a deck id like "pl-en" ("en" -> "en-GB"). */
export const translationTag = (deckId: string): string => { const code = deckId.split("-")[1] ?? "en"; return LANGUAGE_TAGS[code] ?? code; };

/** A voice for the tag: the exact language first ("pl-PL"), otherwise any voice of that language ("pl"). */
export function findVoice<V extends { lang: string }>(list: V[], tag: string): V | undefined {
  const lang = tag.toLowerCase(), prefix = lang.split("-")[0];
  return list.find((v) => v.lang.toLowerCase().replace("_", "-") === lang) ?? list.find((v) => v.lang.toLowerCase().replace("_", "-").split("-")[0] === prefix);
}

/** What to say for a card's word: parentheses are dropped ("pochodzić (z)" -> "pochodzić z"). */
export const spokenText = (word: string): string => (/[\u3040-\u30ff]/.test(word) ? word.replace(/\s*[(（][^)）]*[)）]/g, "").split(" / ")[0] : word).replace(/[()]/g, " ").replace(/\s+/g, " ").trim();

export const speechSupported = (): boolean => typeof window !== "undefined" && "speechSynthesis" in window && "SpeechSynthesisUtterance" in window;

function voices(): Promise<SpeechSynthesisVoice[]> {
  const synth = window.speechSynthesis;
  const now = synth.getVoices();
  if (now.length) return Promise.resolve(now);
  return new Promise((resolve) => {   // some browsers load the voice list a moment later
    const done = () => { synth.removeEventListener("voiceschanged", done); resolve(synth.getVoices()); };
    synth.addEventListener("voiceschanged", done);
    setTimeout(done, 700);
  });
}

/** Say the word. Returns a short message when it can't be spoken, otherwise null. */
export async function speak(word: string, deckId: string): Promise<string | null> {
  if (!speechSupported()) return "This browser can't read aloud.";
  const text = spokenText(word);
  if (!text) return null;
  const lang = languageTag(deckId);
  const list = await voices();
  const voice = findVoice(list, lang);
  if (list.length && !voice) return `No ${lang} voice on this device. Add one in the phone's text-to-speech settings.`;
  const synth = window.speechSynthesis;
  synth.cancel();
  const say = new SpeechSynthesisUtterance(text);
  say.lang = lang;
  if (voice) say.voice = voice;
  say.rate = 0.85;                    // a little slower, easier to catch while learning
  synth.speak(say);
  return null;
}

let warmedFor = "";
/** Wake the phone's speech engine with a silent sentence, so the first real one starts without the usual first-use delay.
 *  Best effort and once per language: it needs a voice for the language, and it never interrupts anything being said. */
export async function warmUpSpeech(tag: string): Promise<void> {
  if (!speechSupported() || warmedFor === tag) return;
  try {
    const voice = findVoice(await voices(), tag);
    const synth = window.speechSynthesis;
    if (!voice || synth.speaking || synth.pending) return;
    warmedFor = tag;
    const quiet = new SpeechSynthesisUtterance(".");
    quiet.lang = tag; quiet.voice = voice; quiet.volume = 0; quiet.rate = 2;
    synth.speak(quiet);
  } catch { warmedFor = ""; }
}

/** True when the phone lists a voice for this language (the sentence audio is offered only then). */
export async function hasVoice(tag: string): Promise<boolean> {
  if (!speechSupported()) return false;
  try { return !!findVoice(await voices(), tag); } catch { return false; }
}

export type SpeakResult = "ok" | "unsupported" | "no-voice" | "error" | "cancelled";
export const SPEECH_RATE = 0.85, SLOW_RATE = 0.6;

/** Say a sentence and wait until it has been said. Never rejects: the result says what happened. */
export async function sayAndWait(text: string, tag: string, rate = SPEECH_RATE): Promise<SpeakResult> {
  if (!speechSupported()) return "unsupported";
  const clean = spokenText(text);
  if (!clean) return "ok";
  const list = await voices();
  const voice = findVoice(list, tag);
  if (!voice) return "no-voice";
  const synth = window.speechSynthesis;
  synth.cancel();
  return new Promise<SpeakResult>((resolve) => {
    const say = new SpeechSynthesisUtterance(clean);
    say.lang = tag; say.voice = voice; say.rate = rate;
    let done = false;
    const finish = (r: SpeakResult) => { if (done) return; done = true; clearTimeout(guard); resolve(r); };
    // some engines never report the end: do not wait forever
    const guard = setTimeout(() => finish("ok"), Math.max(5000, (clean.length * 180) / rate) + 3000);
    say.onend = () => finish("ok");
    say.onerror = (e) => finish(/interrupted|canceled|cancelled/i.test((e as SpeechSynthesisErrorEvent).error ?? "") ? "cancelled" : "error");
    synth.speak(say);
  });
}

/** Stop whatever is being said. */
export function stopSpeaking(): void { if (speechSupported()) window.speechSynthesis.cancel(); }
