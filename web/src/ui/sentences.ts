import { romajiNote } from "./romaji";
// Sentence practice: tap to reveal the translation and the cards that were used (port of sentences.py).
import { pic } from "./icons";
import { languageInfo } from "../core/languages";
import { h, clear } from "./h";
import { levelName } from "../core/deck";
import { pickSentences, sentencesWithWords } from "../core/sentences";
import { allLists, askableOfList } from "../core/wordlists";
import { listPickerRow } from "./lists";
import type { SentenceItem } from "../core/tables";
import type { Shell } from "./shell";
import { runAutoplay } from "../core/autoplay";
import { hasVoice, languageTag, sayAndWait, stopSpeaking, translationTag, warmUpSpeech, SLOW_RATE, SPEECH_RATE, type SpeakResult } from "../core/speech";
import { t } from "../i18n";
import { REVIEW_TABS, seg, type ReviewHost, type ReviewMode } from "./shell";

type AudioMode = "off" | "listen" | "auto";
const voiceCache = new Map<string, boolean>();
const voiceFor = async (tag: string): Promise<boolean> => { if (!voiceCache.has(tag)) voiceCache.set(tag, await hasVoice(tag)); return voiceCache.get(tag)!; };
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const WHY: Record<string, string> = { "no-voice": "This phone has no voice for this language. Add one in its text-to-speech settings.", unsupported: "This browser can't read aloud.", error: "The phone could not play the sentence." };

export function sentencesScreen(shell: Shell, host: ReviewHost): HTMLElement {
  const { app } = shell;
  const root = h("section", { class: "screen" });
  let count = 10;
  let list = "";                       // practise just the words of this word list

  function setup() {
    shell.fullscreen(false);
    clear(root);
    if (list && !allLists(app.deck.words).some((l) => l.name === list)) list = "";   // deleted or renamed
    const only = list ? new Set(askableOfList(app.deck.words, list).map((i) => app.deck.words[i].word)) : undefined;
    const available = only ? sentencesWithWords(app.sentences, only).length : app.sentences.length;
    let english = app.settings.englishFirst;
    const countIn = h("input", { class: "num", type: "number", inputMode: "numeric", min: "1", max: "9999", value: String(count), "aria-label": "Number of sentences" }) as HTMLInputElement;
    countIn.addEventListener("input", () => { count = Math.max(1, parseInt(countIn.value, 10) || 10); });
    const audioSlot = h("div", null);
    const dirSeg = seg<"en" | "pl">([["en", `${languageInfo(app.deckId).translation} → ${languageInfo(app.deckId).name}`], ["pl", `${languageInfo(app.deckId).name} → ${languageInfo(app.deckId).translation}`]], english ? "en" : "pl", (v) => { english = v === "en"; });
    const showAudio = () => { dirSeg.hidden = app.settings.audioMode !== "off"; };
    // the audio exercises are offered only when the phone has a voice for the language being learned
    voiceFor(languageTag(app.deckId)).then((ok) => {
      if (!ok) { if (app.settings.audioMode !== "off") { app.settings.audioMode = "off"; app.saveSettings(); } return; }
      audioSlot.append(h("div", { class: "group" }, h("div", { class: "stack-in" },
        h("span", { class: "row-title" }, "Audio sentences"),
        seg<AudioMode>([["off", "Off"], ["listen", "Listen"], ["auto", "Autoplay"]], app.settings.audioMode, (v) => { app.settings.audioMode = v; app.saveSettings(); showAudio(); if (v !== "off") void warmUpSpeech(languageTag(app.deckId)); }),
        h("p", { class: "muted small-note" }, "Listen: you hear the sentence, then reveal it. Autoplay: each sentence and its translation are read to you, one after another."))));
      showAudio();
      if (app.settings.audioMode !== "off") void warmUpSpeech(languageTag(app.deckId));   // wake the speech engine now, so the first sentence starts at once
    });
    root.append(h("div", { class: "scroll-body stack" },
      h("header", { class: "top" }, h("h1", null, "Review")),
      seg<ReviewMode>(REVIEW_TABS, "sentences", (v) => { if (v !== "sentences") host.setMode(v); }),
      h("p", { class: "muted" }, only ? t(`Sentences that use the words of this list: ${available}.`) : t(`Practise with new sentences built from your words: mostly Almost there, plus Learning and To verify. ${app.sentences.length} sentences available.`)),
      listPickerRow(shell, list, (n) => { list = n; setup(); }, list ? t(`${available} sentences use its words`) : undefined),
      h("div", { class: "group" }, h("div", { class: "row" }, h("span", { class: "row-text" }, h("span", { class: "row-title" }, "Number of sentences")), countIn)),
      dirSeg, audioSlot,
      h("button", { class: "btn primary wide sticky", disabled: !available, onclick: () => {
        const items = pickSentences(app.deck, app.sentences, count, Math.random, only);
        if (!items.length) { shell.toast("No sentences available."); return; }
        if (app.settings.audioMode !== "off" && voiceCache.get(languageTag(app.deckId))) runAudio(items, app.settings.audioMode); else run(items, english);
      } }, "Start")));
  }

  function run(items: SentenceItem[], english: boolean) {
    shell.fullscreen(true);
    let pos = 0, revealed = false;
    const byWord = new Map(app.deck.words.map((w) => [w.word, w]));

    function render() {
      clear(root);
      const it = items[pos];
      const [prompt, answer] = english ? [it.en, it.pl] : [it.pl, it.en];
      const last = pos === items.length - 1;
      const used = (it.words ?? []).map((t) => byWord.get(t)).filter((c) => !!c);
      const reveal = () => { revealed = true; render(); };
      const advance = () => { if (!revealed) { reveal(); return; } if (last) { setup(); return; } pos++; revealed = false; render(); };
      const card = h("div", { class: "qcard", style: { alignItems: "stretch", textAlign: "left", cursor: revealed ? "default" : "pointer" } },
        h("span", { class: "pill" }, english ? languageInfo(app.deckId).translation : languageInfo(app.deckId).name),
        h("p", { class: "sentence-big" }, prompt, !english && romajiNote(prompt)),
        revealed ? h("div", { class: "revealed-block", style: { boxShadow: "none", padding: "12px 0 0", borderTop: "1px solid var(--line)", borderRadius: 0 } },
          h("p", { class: "sentence-big", style: { color: "var(--accent)" } }, answer, english && romajiNote(answer)),
          used.length ? h("div", { class: "muted" }, used.map((c) => h("p", null, h("b", null, c!.word), ` – ${c!.translation} `, h("i", null, `(${levelName(c!.level)})`)))) : null)
          : h("p", { class: "tap-hint", style: { textAlign: "center" } }, "Tap to reveal"));
      if (!revealed) card.addEventListener("click", reveal);
      root.append(
        h("header", { class: "top" },
          h("div", { class: "top-row" }, h("button", { class: "btn small", onclick: setup }, "✕ Exit"), h("span", { class: "counter" }, `${pos + 1} of ${items.length}`)),
          h("div", { class: "pbar" }, h("div", { style: { width: `${((pos + 1) / items.length) * 100}%` } }))),
        h("div", { class: "run" }, h("div", { class: "run-body" }, card),
          h("div", { class: "answerbar" }, h("div", { class: "actions" },
            h("button", { class: "btn", disabled: pos === 0, onclick: () => { pos--; revealed = false; render(); } }, "‹ Previous"),
            h("button", { class: "btn primary", style: { flex: "2" }, onclick: advance }, !revealed ? "Reveal" : last ? "Finish" : "Next  →")))));
    }
    render();
  }


  /** Listen (a card at a time, you reveal it) and Autoplay (it reads each sentence and its translation by itself). */
  function runAudio(items: SentenceItem[], mode: AudioMode) {
    shell.fullscreen(true);
    const byWord = new Map(app.deck.words.map((w) => [w.word, w]));
    const tag = languageTag(app.deckId), trTag = translationTag(app.deckId);
    const rate = () => (app.settings.slowSpeech ? SLOW_RATE : SPEECH_RATE);
    let pos = 0, revealed = false, paused = mode === "listen", token = 0, played = -1;
    let lock: { release(): Promise<void> } | null = null;
    const hide = () => { if (document.hidden && mode === "auto") pause(); };
    document.addEventListener("visibilitychange", hide);
    const failed = (why: SpeakResult) => { shell.toast(t(WHY[why] ?? WHY.error)); };

    const exit = () => {
      token++; stopSpeaking(); document.removeEventListener("visibilitychange", hide);
      void lock?.release().catch(() => {}); lock = null; setup();
    };
    const pause = () => { token++; stopSpeaking(); paused = true; render(); };
    // Listen: the sentence once when a card appears, again on the button
    const playOne = async () => {
      const my = ++token;
      const r = await sayAndWait(items[pos].pl, tag, rate());
      if (my !== token || r === "ok" || r === "cancelled") return;
      failed(r); revealed = true; render();     // no sound: show the text so the exercise still works
    };
    const start = (from: number) => {
      const my = ++token;
      paused = false; pos = from;
      void runAutoplay({
        count: items.length, start: from, cancelled: () => my !== token, sleep,
        speakSentence: (i) => sayAndWait(items[i].pl, tag, rate()),
        speakTranslation: voiceCache.get(trTag) ? (i) => sayAndWait(items[i].en, trTag, rate()) : null,
        phase: (i, ph) => { if (my !== token) return; pos = i; revealed = ph === "reveal"; render(); },
      }).then((end) => {
        if (my !== token) return;
        if (end.state === "done") { shell.toast("All sentences played."); exit(); }
        else if (end.state === "failed") { failed(end.why); pause(); }
      });
    };
    const go = (to: number) => { token++; stopSpeaking(); pos = to; revealed = false; played = -1; if (mode === "auto" && !paused) start(pos); else render(); };

    function render() {
      clear(root);
      const it = items[pos];
      const last = pos === items.length - 1;
      const used = (it.words ?? []).map((w) => byWord.get(w)).filter((c) => !!c);
      if (mode === "listen" && !revealed && played !== pos) { played = pos; void playOne(); }
      const listenBtn = h("button", { class: "audio-btn" + (mode === "auto" && !revealed && !paused ? " playing" : ""), type: "button", "aria-label": t("Listen again"),
        onclick: () => { if (mode === "listen") { played = pos; void playOne(); } else go(pos); } }, pic("listen", "🔊"));
      const slow = h("button", { class: "btn small", type: "button", "aria-pressed": String(app.settings.slowSpeech),
        onclick: () => { app.settings.slowSpeech = !app.settings.slowSpeech; app.saveSettings(); render(); } }, pic("slow", "🐢"), " Slow");
      const card = h("div", { class: "qcard", style: { alignItems: "stretch", textAlign: "left" } },
        h("div", { class: "audio-top" }, h("span", { class: "pill" }, languageInfo(app.deckId).name), slow),
        revealed ? h("p", { class: "sentence-big" }, it.pl, romajiNote(it.pl)) : h("div", { class: "audio-center" }, listenBtn,
          h("p", { class: "tap-hint" }, mode === "auto" ? (paused ? "Paused" : "Listening…") : "Listen, then reveal the sentence")),
        revealed ? h("div", { class: "revealed-block", style: { boxShadow: "none", padding: "12px 0 0", borderTop: "1px solid var(--line)", borderRadius: 0 } },
          h("p", { class: "sentence-big", style: { color: "var(--accent)" } }, it.en),
          used.length ? h("div", { class: "muted" }, used.map((c) => h("p", null, h("b", null, c!.word), ` – ${c!.translation} `, h("i", null, `(${levelName(c!.level)})`)))) : null) : null);
      const controls = mode === "listen"
        ? [h("button", { class: "btn", disabled: pos === 0, onclick: () => go(pos - 1) }, "‹ Previous"),
           h("button", { class: "btn primary", style: { flex: "2" }, onclick: () => { if (!revealed) { token++; stopSpeaking(); revealed = true; render(); } else if (last) exit(); else go(pos + 1); } }, !revealed ? "Reveal" : last ? "Finish" : "Next  →")]
        : [h("button", { class: "btn", disabled: pos === 0, "aria-label": t("Previous"), onclick: () => go(pos - 1) }, "‹"),
           h("button", { class: "btn primary", style: { flex: "2" }, onclick: () => { if (paused) start(pos); else pause(); } }, paused ? [pic("todo_play", "▶"), " Play"] : [pic("pause", "⏸"), " Pause"]),
           h("button", { class: "btn", disabled: last, "aria-label": t("Next"), onclick: () => go(pos + 1) }, "›")];
      root.append(
        h("header", { class: "top" },
          h("div", { class: "top-row" }, h("button", { class: "btn small", onclick: exit }, "✕ Exit"), h("span", { class: "counter" }, `${pos + 1} of ${items.length}`)),
          h("div", { class: "pbar" }, h("div", { style: { width: `${((pos + 1) / items.length) * 100}%` } }))),
        h("div", { class: "run" }, h("div", { class: "run-body" }, card), h("div", { class: "answerbar" }, h("div", { class: "actions" }, controls))));
    }
    if (mode === "auto") {
      // keep the screen on while it plays by itself (not every phone allows it)
      void (async () => { try { lock = await (navigator as unknown as { wakeLock?: { request(t: string): Promise<{ release(): Promise<void> }> } }).wakeLock?.request("screen") ?? null; } catch { lock = null; } })();
      voiceFor(trTag).then(() => start(0));
    } else render();
  }

  setup();
  (root as any).reset = setup;
  return root;
}
