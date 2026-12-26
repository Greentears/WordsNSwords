import { pic } from "./icons";
import { languageTag, speak, speechSupported, warmUpSpeech } from "../core/speech";
import { t } from "../i18n";
import { h, clear } from "./h";
import { ARCHIVED, LEVELS, orderedCategories, TOP_LEVEL, levelIcon, levelName, type Mode } from "../core/deck";
import type { Shell } from "./shell";
import { extras } from "./tables";
import { moreButton, openCardMenu } from "./cardmenu";
import { wordListSheet } from "./wordlist";
import { kanaSheet } from "./kana";
import { hangulSheet } from "./hangul";
import { romajiNote } from "./romaji";
import { pickListSheet } from "./lists";
import { addWordsSheet } from "./addwords";
import { allLists } from "../core/wordlists";

type Chip = { mode: Mode; label: string; count: (d: Shell["app"]["deck"]) => number };
const CHIPS: Chip[] = [
  { mode: "all", label: "All", count: (d) => d.activeCount },
  { mode: "level0", label: "To verify", count: (d) => d.levelCount(0) },
  { mode: "level1", label: "Learning", count: (d) => d.levelCount(1) },
  { mode: "level2", label: "Almost there", count: (d) => d.levelCount(2) },
  { mode: "level3", label: "Known", count: (d) => d.levelCount(3) },
  { mode: "new", label: "New", count: (d) => d.newCount },
  { mode: "level4", label: "Archived", count: (d) => d.levelCount(ARCHIVED) },
  { mode: "failed", label: "Failed", count: (d) => d.words.filter((w) => w.fails > 0 && w.level !== ARCHIVED).length },
];

const fontClass = (t: string) => (t.length <= 24 ? "f-l" : t.length <= 45 ? "f-m" : "f-s");

export function studyScreen(shell: Shell): HTMLElement {
  const { app } = shell;
  const deck = app.deck;
  const root = h("section", { class: "screen study" });
  // the first touch on this screen wakes the phone's speech engine (silently), so the first 🔊 does not lag
  if (speechSupported()) root.addEventListener("pointerdown", () => void warmUpSpeech(languageTag(app.deckId)), { once: true, passive: true });
  let revealed = false;
  let finished = false;
  let label = ""; // shown for searches

  const resetCard = () => { revealed = false; };

  function setMode(mode: Mode) { deck.setMode(mode); finished = false; label = ""; resetCard(); render(); }

  function finish() {
    finished = true;
    const known = deck.sessionKnown, unknown = deck.sessionUnknown, total = known + unknown;
    app.recordSession(total, known, unknown);
    const pct = total ? Math.round((known / total) * 100) : 0;
    const body = h("div", { class: "sheet-body" },
      h("h2", null, "Session complete!"),
      h("ul", { class: "plain" }, LEVELS.map((l) => h("li", null, `${l.icon} ${l.name}: ${[...deck.results.values()].filter((r) => r === l.level).length}`))),
      h("p", { class: "big-note" }, `Known: ${pct}%`),
      h("div", { class: "btn-row" },
        h("button", { class: "btn", onclick: () => { close(); restart(); } }, "Go again"),
        h("button", { class: "btn primary", onclick: () => close() }, "Done")));
    const close = shell.sheet(body);
    render();
  }

  function answer(level: number) {
    if (!deck.total) return;
    if (level === ARCHIVED && deck.current.level !== TOP_LEVEL) return;
    deck.mark(level);
    if (deck.isLast) { render(); if (!finished) finish(); return; }     // the summary shows once; the cards stay usable after it
    deck.next(); resetCard(); render();
  }

  function go(delta: number) {
    if (delta > 0 && !deck.isLast) deck.next();
    else if (delta < 0 && deck.index > 0) deck.previous();
    else return;
    resetCard(); render();
  }

  function restart(doShuffle = false) { deck.restart(doShuffle); finished = false; resetCard(); render(); }

  /** Move the categories up or down; the order is saved and its first one is what opens with the app. */
  function orderSheet() {
    const byMode = new Map<string, { label: string }>([...CHIPS.map((c) => [c.mode, c] as [string, { label: string }]), ["lists", { label: "My lists" }]]);
    const body = h("div", { class: "sheet-body" });
    const close = shell.sheet(body);
    const draw = () => {
      const order = orderedCategories(app.settings.categoryOrder);
      const move = (i: number, d: number) => { const j = i + d; if (j < 0 || j >= order.length) return; [order[i], order[j]] = [order[j], order[i]]; app.settings.categoryOrder = order; app.saveSettings(); render(); };
      clear(body);
      body.append(h("h2", null, "Order of the categories"),
        h("p", { class: "muted" }, "The first one is shown when the app opens."),
        h("div", { class: "list" }, order.map((m, i) => h("div", { class: "row" }, h("span", { style: { flex: "1" } }, byMode.get(m)!.label),
          h("button", { class: "btn small", type: "button", disabled: i === 0, "aria-label": `Move ${byMode.get(m)!.label} up`, onclick: () => { move(i, -1); draw(); } }, "↑"),
          h("button", { class: "btn small", type: "button", disabled: i === order.length - 1, "aria-label": `Move ${byMode.get(m)!.label} down`, onclick: () => { move(i, 1); draw(); } }, "↓")))),
        h("button", { class: "btn primary", type: "button", onclick: () => close() }, "Done"));
    };
    draw();
  }

  // --- swipe + tap on the card --------------------------------------------------
  function attachGestures(card: HTMLElement) {
    let sx = 0, sy = 0, active = false;
    card.addEventListener("pointerdown", (e) => { active = true; sx = e.clientX; sy = e.clientY; });
    card.addEventListener("pointercancel", () => { active = false; });
    card.addEventListener("pointerup", (e) => {
      if (!active) return; active = false;
      const dx = e.clientX - sx, dy = e.clientY - sy;
      if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.4) { go(dx < 0 ? 1 : -1); return; }
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10) flip();
    });
    card.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); flip(); } });
  }

  function flip() {
    if (!deck.total) return;
    revealed = !revealed;
    render();
  }

  function render() {
    const scrollTop = root.querySelector(".card-area")?.scrollTop ?? 0;
    clear(root);
    const eng = app.settings.englishFirst;

    // header: counter + progress
    const total = deck.total;
    root.append(h("header", { class: "top" },
      h("div", { class: "top-row" }, h("h1", null, label || "Study"), h("div", { class: "top-end" }, h("span", { class: "counter" }, total ? `${deck.currentNumber} / ${total}` : "0 / 0"),
        h("button", { class: "add-btn", type: "button", "aria-label": "Add words", title: "Add words", onclick: () => addWordsSheet(shell) }, "+"))),
      h("div", { class: "pbar", role: "progressbar", "aria-valuemin": "0", "aria-valuemax": String(total), "aria-valuenow": String(deck.currentNumber) }, h("div", { style: { width: total ? `${(deck.currentNumber / total) * 100}%` : "0%" } }))));

    // chips (counters that act as filters)
    const chips = h("div", { class: "chips", role: "tablist" });
    // in the learner's order; "Failed" only shows when there are failed cards
    const byMode = new Map(CHIPS.map((c) => [c.mode as string, c]));
    const lists = allLists(deck.words);
    for (const m of orderedCategories(app.settings.categoryOrder)) {
      if (m === "lists") {      // the "My lists" button sits among the categories and moves with them
        if (!lists.length) continue;
        const on = deck.mode === "list" && !!label;
        chips.append(h("button", { class: "chip" + (on ? " on" : ""), "aria-pressed": String(on), onclick: () => pickListSheet(shell, "My lists", (n) => shell.studyView(() => { deck.setList(n); }, n)) }, pic("list", "☰"), " My lists", h("b", null, String(lists.length))));
        continue;
      }
      const c = byMode.get(m)!;
      if (c.mode === "failed" && c.count(deck) === 0) continue;       // "Failed" only shows when there are failed cards
      const on = deck.mode === c.mode && !label;
      chips.append(h("button", { class: "chip" + (on ? " on" : ""), "aria-pressed": String(on), onclick: () => setMode(c.mode) }, c.label, h("b", null, String(c.count(deck)))));
    }
    chips.append(h("button", { class: "chip", "aria-label": "Change the order of the categories", title: "Change the order of the categories", onclick: orderSheet }, pic("sort", "⇅")));
    root.append(chips);

    // tools
    root.append(h("div", { class: "tools" },
      h("button", { class: "tool", onclick: () => { deck.shuffle(); finished = false; resetCard(); render(); } }, pic("tip_shuffle", "⤮"), " Shuffle"),
      app.deckId.startsWith("ja-") && h("button", { class: "tool", "aria-label": t("Hiragana and katakana"), title: t("Hiragana and katakana"), onclick: () => kanaSheet(shell) }, h("span", { lang: "ja" }, "あ ア")),
      app.deckId.startsWith("ko-") && h("button", { class: "tool", "aria-label": t("Hangul, the Korean alphabet"), title: t("Hangul, the Korean alphabet"), onclick: () => hangulSheet(shell) }, h("span", { lang: "ko" }, "가 ㅎ")),
      h("button", { class: "tool", "aria-label": "All words", title: "All words", onclick: () => wordListSheet(shell) }, pic("list", "☰"), " List"),
      h("button", { class: "tool", "aria-pressed": String(eng), onclick: () => { app.settings.englishFirst = !eng; app.saveSettings(); resetCard(); render(); } }, (() => { const l = app.deckId.split("-")[0].toUpperCase(), m = (app.deckId.split("-")[1] ?? "en").toUpperCase(); return eng ? `${m} → ${l}` : `${l} → ${m}`; })())));

    // card
    const area = h("div", { class: "card-area" });
    if (!total) {
      area.append(h("div", { class: "empty" }, h("p", null, deck.mode === "search" ? "No cards match." : "No cards here yet."), h("button", { class: "btn primary", onclick: () => setMode("all") }, "Show all cards")));
    } else {
      const w = deck.current;
      const front = eng ? w.translation : w.word;
      const back = eng ? w.word : w.translation;
      const from = typeof w.extra.from === "string" ? w.extra.from : "";
      const card = h("div", { class: "card" + (revealed ? " revealed" : "") + (from ? " from-friend" : ""), role: "button", tabindex: "0", "aria-label": revealed ? "Card, tap to hide the answer" : "Card, tap to reveal the answer" },
        h("div", { class: "card-meta" }, h("span", { class: `pill lv-${w.level ?? "n"}` }, `${levelIcon(w.level)} ${levelName(w.level)}`), from && h("span", { class: "pill from-pill" }, pic("levels", "🎯"), ` ${t("From")} ${from}`), w.fails > 0 && h("span", { class: "fails" }, `failed ${w.fails}×`),
          speechSupported() && h("button", { class: "speak", type: "button", "aria-label": `Hear "${w.word}"`,
            onpointerdown: (e: Event) => e.stopPropagation(), onpointerup: (e: Event) => e.stopPropagation(), onkeydown: (e: Event) => e.stopPropagation(),
            onclick: async (e: Event) => { e.stopPropagation(); const problem = await speak(w.word, app.deckId); if (problem) shell.toast(problem); } }, pic("listen", "🔊")),
          moreButton("Card options", () => openCardMenu(shell, deck.currentId, () => { resetCard(); render(); }))),
        h("div", { class: `front ${fontClass(front)}` }, front, romajiNote(front)),
        revealed ? h("div", { class: `back ${fontClass(back)}` }, back, romajiNote(back)) : h("div", { class: "tap-hint" }, "Tap to flip"),
        revealed && w.sentence && h("p", { class: "sentence" }, w.sentence, romajiNote(w.sentence)),
        revealed && w.sentence_translation && h("p", { class: "sentence-tr" }, w.sentence_translation));
      attachGestures(card);
      area.append(card);
      if (revealed) { const ex = extras(app, w.word); if (ex) area.append(ex); }
    }
    root.append(area);
    area.scrollTop = scrollTop && revealed ? scrollTop : 0;

    // thumb-zone controls
    const canAnswer = !!total;
    const cur = total ? deck.current : null;
    const levelRow = h("div", { class: "levels" }, LEVELS.map((l) =>
      h("button", { class: `lvl lv-${l.level}` + (cur?.level === l.level ? " current" : ""), disabled: !canAnswer, onclick: () => answer(l.level) }, h("span", { class: "lvl-ico" }, l.icon), h("span", { class: "lvl-name" }, l.name))));
    const canArchive = canAnswer && cur?.level === TOP_LEVEL; // only Known cards can be archived
    const nav = h("div", { class: "nav" },
      h("button", { class: "nav-btn", "aria-label": "Previous card", disabled: deck.index === 0 || !total, onclick: () => go(-1) }, "‹"),
      canArchive && h("button", { class: "btn small archive", onclick: () => answer(ARCHIVED) }, "▣ Archive"),
      h("button", { class: "nav-btn", "aria-label": "Next card", disabled: deck.isLast || !total, onclick: () => go(1) }, "›"));
    root.append(h("footer", { class: "controls" }, levelRow, nav));
  }

  /** Called by other screens (search, failed words ...) that already prepared the deck. */
  (root as any).refresh = (newLabel = "") => { label = newLabel; finished = false; resetCard(); render(); };
  (root as any).render = render;
  render();
  return root;
}
