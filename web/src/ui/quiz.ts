import { picIf } from "./icons";
import { t } from "../i18n";
// Typed quiz and fill-in-the-blank quiz (port of quiz.py), laid out for a phone.
import { h, clear } from "./h";
import { LEVELS, levelIcon } from "../core/deck";
import { shuffle } from "../core/text";
import { QuizSession, clozeAllowed, quizCardIds, type Feedback } from "../core/quiz";
import { BLANK } from "../core/cloze";
import { MIX_WEIGHTS } from "../core/deck";
import type { Shell } from "./shell";
import { languageInfo } from "../core/languages";
import { REVIEW_TABS, seg, toggleRow, type ReviewHost, type ReviewMode } from "./shell";
import { listPickerRow } from "./lists";
import { allLists, askableOfList } from "../core/wordlists";


/** Row of the language's special letters above the keyboard; keeps the keyboard open and inserts at the caret. */
export function accentRow(input: HTMLInputElement, deckId: string): HTMLElement {
  const lang = languageInfo(deckId);
  const row = h("div", { class: "accents", role: "group", "aria-label": `${lang.name} letters` });
  for (const ch of lang.letters) {
    const b = h("button", { type: "button", tabindex: "-1", "aria-label": ch }, ch);
    b.addEventListener("pointerdown", (e) => e.preventDefault()); // don't steal focus from the input
    b.addEventListener("mousedown", (e) => e.preventDefault());
    b.addEventListener("click", () => {
      const s = input.selectionStart ?? input.value.length, e = input.selectionEnd ?? s;
      input.value = input.value.slice(0, s) + ch + input.value.slice(e);
      input.setSelectionRange(s + 1, s + 1);
      input.focus();
    });
    row.append(b);
  }
  return row;
}

export function answerInput(placeholder: string, code = "pl"): HTMLInputElement {
  return h("input", {
    class: "text-in", type: "text", autocapitalize: "off", autocomplete: "off", autocorrect: "off", spellcheck: false,
    enterKeyHint: "done", placeholder, lang: code, "aria-label": "Your answer",
  }) as HTMLInputElement;
}

type Kind = "typed" | "cloze";

export function quizScreen(shell: Shell, host: ReviewHost): HTMLElement {
  const { app } = shell;
  const deck = app.deck;
  const root = h("section", { class: "screen" });
  const opts = { kind: "typed" as Kind, mix: false, levels: new Set<number | null>([0, 1, 2]), count: 10, all: false, english: true, accents: true, list: "" };

  const examples = () => (app.settings.showExamples ? app.examples : {});
  /** The cards that may be asked: for the fill-in quiz those with a usable sentence; with a list chosen, only its cards. */
  const allowedSet = (): Set<number> | null => {
    const base = opts.kind === "cloze" ? clozeAllowed(deck, app.forms, examples()) : null;
    if (!opts.list) return base;
    const inList = new Set(askableOfList(deck.words, opts.list));
    return base ? new Set([...base].filter((i) => inList.has(i))) : inList;
  };

  // ---------------------------------------------------------------- setup
  function setup() {
    shell.fullscreen(false);
    clear(root);
    if (opts.list && !allLists(deck.words).some((l) => l.name === opts.list)) opts.list = "";   // the list was deleted or renamed
    const allowed = allowedSet();
    const body = h("div", { class: "scroll-body stack" });
    const avail = h("p", { class: "muted" });
    const startBtn = h("button", { class: "btn primary wide sticky", onclick: start }, "Start quiz");

    const refresh = () => {
      const n = opts.mix
        ? [...MIX_WEIGHTS].reduce((s, [k]) => s + deck.pool(new Set([k]), allowed).length, 0)
        : deck.pool(opts.levels, allowed).length;
      avail.textContent = t(opts.mix ? `Mixed from ${n} cards` : `Cards available with this selection: ${n}`);
      (startBtn as HTMLButtonElement).disabled = n === 0;
    };

    body.append(
      h("header", { class: "top" }, h("h1", null, "Review")),
      seg<ReviewMode>(REVIEW_TABS, opts.kind, (v) => { if (v === "sentences" || v === "grammar") host.setMode(v); else { opts.kind = v; setup(); } }),
    );
    if (opts.kind === "cloze") body.append(h("p", { class: "muted" }, `A ${languageInfo(app.deckId).name} sentence with one word missing. The meaning is shown next to the blank; type the word in the right form.`));

    const levelsBox = h("div", { class: "group" });
    const mixRow = toggleRow("Smart mix", "A bit of everything, mostly “Almost there” (45 / 35 / 20%). Known and New are left out.", opts.mix, (v) => {
      opts.mix = v; levelsBox.style.opacity = v ? ".45" : "1"; levelsBox.querySelectorAll("input").forEach((i) => ((i as HTMLInputElement).disabled = v));
      allBox.disabled = v; refresh();
    });
    const fromList = listPickerRow(shell, opts.list, (n) => {
      opts.list = n;
      // a list is for revising everything in it, whatever its level: all levels, all of its cards
      if (n) { opts.mix = false; opts.levels = new Set<number | null>([null, 0, 1, 2, 3]); opts.all = true; }
      setup();
    });
    if (fromList) body.append(fromList);
    body.append(h("div", { class: "group" }, mixRow));

    const levelRows: [number | null, string][] = [...LEVELS.map((l): [number | null, string] => [l.level, `${l.icon}  ${l.name}`]), [null, "●  New"]];
    for (const [lv, name] of levelRows) {
      const n = deck.pool(new Set([lv]), allowed).length;
      const box = h("input", { type: "checkbox", checked: opts.levels.has(lv), disabled: opts.mix }) as HTMLInputElement;
      box.addEventListener("change", () => { box.checked ? opts.levels.add(lv) : opts.levels.delete(lv); refresh(); });
      levelsBox.append(h("label", { class: "row check-row" }, h("span", { class: "row-text" }, h("span", { class: "row-title" }, name)), h("span", { class: "val" }, String(n)), box));
    }
    if (opts.mix) levelsBox.style.opacity = ".45";
    body.append(levelsBox, avail);

    const countIn = h("input", { class: "num", type: "number", inputMode: "numeric", min: "1", max: "9999", value: String(opts.count), "aria-label": "Number of cards" }) as HTMLInputElement;
    countIn.addEventListener("input", () => { opts.count = Math.max(1, parseInt(countIn.value, 10) || 10); });
    const allBox = h("input", { type: "checkbox", checked: opts.all, "aria-label": "All of them" }) as HTMLInputElement;
    allBox.addEventListener("change", () => { opts.all = allBox.checked; countIn.disabled = opts.all; });
    countIn.disabled = opts.all;
    body.append(h("div", { class: "group" },
      h("div", { class: "row" }, h("span", { class: "row-text" }, h("span", { class: "row-title" }, "Number of cards")), countIn),
      h("label", { class: "row check-row" }, h("span", { class: "row-text" }, h("span", { class: "row-title" }, "All of them")), allBox)));

    if (opts.kind === "typed") {
      body.append(seg<"en" | "pl">([["en", `${languageInfo(app.deckId).translation} → ${languageInfo(app.deckId).name}`], ["pl", `${languageInfo(app.deckId).name} → ${languageInfo(app.deckId).translation}`]], opts.english ? "en" : "pl", (v) => { opts.english = v === "en"; }));
    }
    body.append(h("div", { class: "group" }, toggleRow(`Accept answers without ${languageInfo(app.deckId).name} accents`, `${languageInfo(app.deckId).letters.slice(0, 3).join(" ")} … are optional`, opts.accents, (v) => { opts.accents = v; })));
    body.append(startBtn);
    root.append(body);
    refresh();
  }

  function start() {
    const ids = quizCardIds(deck, { mix: opts.mix, levels: opts.levels, count: opts.count, all: opts.all, allowed: allowedSet() });
    if (!ids.length) { shell.toast("No cards match this selection."); return; }
    const cloze = opts.kind === "cloze" ? { forms: app.forms, examples: examples() } : undefined;
    run(new QuizSession(deck, ids, cloze ? true : opts.english, opts.accents, cloze));
  }

  /** "Test me" on a word list: every card of the list, typed (the meaning is shown, you type the word). */
  function testList(name: string, ids = askableOfList(deck.words, name)) {
    if (!ids.length) { shell.toast("No cards match this selection."); return; }
    run(new QuizSession(deck, shuffle(ids.slice()), true, opts.accents), name);
  }

  // ---------------------------------------------------------------- running
  function run(session: QuizSession, test?: string) {
    shell.fullscreen(true);
    clear(root);
    const cloze = !!session.cloze;
    const input = answerInput(cloze ? "Type the missing word…" : session.englishPrompt ? `Type the ${languageInfo(app.deckId).name} word…` : `Type the ${languageInfo(app.deckId).translation} word…`, languageInfo(app.deckId).code);
    const bar = h("div", { style: { width: "0%" } });
    const counter = h("span", { class: "counter" });
    const body = h("div", { class: "run-body" });
    const answerbar = h("div", { class: "answerbar" });

    const leave = async () => {
      if (session.position > 0 || session.answered) {
        if (!(await shell.confirm("Leave the quiz?", "Answers you already gave stay saved.", "Leave"))) return;
      }
      setup();
    };
    root.append(
      h("header", { class: "top" },
        h("div", { class: "top-row" }, h("button", { class: "btn small", onclick: leave }, "✕ Exit"), counter),
        h("div", { class: "pbar" }, bar)),
      h("div", { class: "run" }, body, answerbar));

    function showCard() {
      const w = session.word;
      counter.textContent = t(`${session.position + 1} of ${session.total}`);
      bar.style.width = `${(session.position / session.total) * 100}%`;
      const text = session.promptText();
      const size = text.length <= 24 ? "f-l" : text.length <= 45 ? "f-m" : "f-s";
      const prompt = h("div", { class: `prompt ${cloze ? "cloze" : size}` }, text);
      body.replaceChildren(
        h("div", { class: "qcard" }, prompt, h("span", { class: `pill lv-${w.level ?? "n"}` }, `${levelIcon(w.level)} ${session.pill()}`), h("p", { class: "hinttext", id: "hint" })));
      input.value = ""; input.readOnly = false;
      const hintBtn = h("button", { class: "btn", onclick: () => { document.getElementById("hint")!.textContent = session.hint(); (hintBtn as HTMLButtonElement).disabled = true; } }, "💡 Hint");
      answerbar.replaceChildren(
        input, accentRow(input, app.deckId),
        h("div", { class: "actions" },
          h("button", { class: "btn", onclick: () => reveal(session.dontKnow()) }, "I don't know"),
          cloze && hintBtn,
          h("button", { class: "btn primary", onclick: () => reveal(session.submit(input.value)) }, "Submit")));
      input.focus({ preventScroll: true });
    }

    function reveal(fb: Feedback | null) {
      if (!fb) return;
      const lines = fb.ok ? ["✓  Correct!", ...(fb.exact ? [] : [`Spelling: ${fb.expected}`])] : [`✕  Correct answer: ${fb.expected}`, `(failed ${fb.fails}× so far)`];
      const card = body.querySelector(".qcard")!;
      card.querySelector("#hint")?.remove();
      if (cloze) card.querySelector(".prompt")!.textContent = session.promptText().replace(`${BLANK} (${session.word.translation})`, `${fb.expected} (${session.word.translation})`);
      card.append(
        h("p", { class: `feedback ${fb.ok ? "ok" : "bad"}` }, lines.join("\n")),
        fb.sentence[0] && h("p", { class: "ans-sentence" }, fb.sentence[0]),
        fb.sentence[1] && h("p", { class: "ans-sentence-tr" }, fb.sentence[1]));
      input.readOnly = true; input.blur();
      bar.style.width = `${((session.position + 1) / session.total) * 100}%`;
      const nextBtn = h("button", { class: "btn primary wide", onclick: next }, session.isLast ? "Finish" : "Next  →");
      answerbar.replaceChildren(nextBtn);
      (nextBtn as HTMLElement).focus({ preventScroll: true });
    }

    function next() {
      if (session.next()) { finish(); return; }
      showCard();
    }

    input.onkeydown = (e) => {
      if (e.key !== "Enter") return;
      e.preventDefault();
      reveal(session.submit(input.value)); // empty answer counts as "I don't know"
    };

    function finish() {
      shell.fullscreen(false);
      const failed = session.failedWords;
      if (test) app.recordListScore(test, session.score, session.results.length);
      const missedIds = session.results.filter(([, ok]) => !ok).map(([i]) => i);
      clear(root);
      root.append(h("div", { class: "scroll-body stack" },
        h("header", { class: "top" }, h("h1", null, "Quiz finished")),
        picIf("result", "result-img"),
        h("p", { class: "big-note" }, `Score: ${session.score} / ${session.results.length}`),
        failed.length ? h("div", null, h("p", { class: "section-title" }, "To practise more"),
          h("div", { class: "results-list" }, failed.map((w) => h("div", { class: "result-item" }, h("span", null, h("b", null, w.word), h("small", null, w.translation)), h("span", { class: "muted" }, `${w.fails}×`))))) : h("p", { class: "muted", style: { textAlign: "center" } }, "No mistakes. 🎉"),
        h("div", { class: "btn-row" }, test && missedIds.length ? h("button", { class: "btn", onclick: () => testList(test, missedIds) }, "Practise the missed words") : null,
          h("button", { class: "btn", onclick: () => (test ? testList(test) : start()) }, "Again"), h("button", { class: "btn primary", onclick: setup }, "Done"))));
    }

    showCard();
  }

  setup();
  (root as any).testList = (name: string) => testList(name);
  (root as any).reset = setup;
  (root as any).setKind = (k: Kind) => { opts.kind = k; setup(); };
  return root;
}
