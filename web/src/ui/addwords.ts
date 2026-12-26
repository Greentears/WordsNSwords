import { t } from "../i18n";
// Add words: type a word list -> copy the prompt for an AI -> paste its answer -> check -> add (and keep it online).
import { h, clear } from "./h";
import { seg } from "./shell";
import type { Shell } from "./shell";
import { dropWords, fileNote, type Json, type ReviewWord } from "../core/newwords";
import { CEFR, THEME_MAX_CHARS, THEME_MAX_WORDS, knownSample, themeRequest, withKnownWords, withLevel } from "../core/prompt";
import { deckLabel, languageInfo } from "../core/languages";
import { COMMON_MAX, commonAnswer, commonLeft, pickCommon, type CommonWord } from "../core/common";
import { LIST_NAME_MAX, addToList, allLists, canonicalName, cleanListName } from "../core/wordlists";
import { deletedWords } from "../core/ops";
import { WORDS_PER_REQUEST, aiProvider, aiWordsAvailable, splitCount, writeWords } from "../core/aidecks";
import { waitingScreen } from "./waiting";

/** Word list lines as the prompt wants them: "- word". Accepts "- x", "* x", "1. x" or plain lines. */
export function wordLines(text: string): string {
  return text.split(/\r?\n/).map((l) => l.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, "").trim()).filter(Boolean).map((l) => `- ${l}`).join("\n");
}

export async function copyText(text: string, fallbackEl?: HTMLTextAreaElement): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* fall through */ }
  const ta = fallbackEl ?? h("textarea", { style: { position: "fixed", top: "0", left: "0", opacity: "0", fontSize: "16px" } });
  if (!fallbackEl) document.body.append(ta);
  const old = ta.value;
  if (!fallbackEl) ta.value = text;
  ta.focus(); ta.select(); try { ta.setSelectionRange(0, ta.value.length); } catch { /* ignore */ }
  let ok = false;
  try { ok = document.execCommand("copy"); } catch { /* ignore */ }
  if (!fallbackEl) ta.remove(); else ta.value = old;
  return ok;
}

const USEFUL_THEME = "the most useful and most frequently used everyday words (not tied to one topic: common verbs, nouns, adjectives, small words)";

export function addWordsSheet(shell: Shell, opts: { prefill?: string; list?: string } = {}): void {
  const { app } = shell;
  type Mode = "mine" | "theme" | "common";
  let mode: Mode = "mine";
  let fixedList = opts.list ? cleanListName(opts.list) : "";   // words added from "paste the words of a test" join that list
  const list = h("textarea", { class: "field", rows: 5, placeholder: "One word per line, e.g.\nbać się\nbiletomat\nkwaśny / kwaśno", spellcheck: false });
  const theme = h("input", { class: "text-in", type: "text", maxlength: String(THEME_MAX_CHARS), placeholder: "Theme: at the doctor, cooking…", "aria-label": "Theme" }) as HTMLInputElement;
  const count = h("input", { class: "text-in", type: "number", min: "1", max: String(THEME_MAX_WORDS), value: "10", inputmode: "numeric", "aria-label": "How many words" }) as HTMLInputElement;
  const levelNote = h("p", { class: "muted" });
  const answer = h("textarea", { class: "field", rows: 6, placeholder: "Paste the AI's answer here", spellcheck: false });
  const result = h("div", { class: "aw-result" });
  const checkBtn = h("button", { class: "btn primary", type: "button" }, "Check and add");
  if (opts.prefill) list.value = opts.prefill;
  const mineBox = h("div", { class: "stack" }, h("p", { class: "muted" }, "Type the words you want to add (any form: the AI turns them into dictionary forms)."),
    fixedList ? h("p", { class: "aw-ok" }, t(`The new words also go in the list “${fixedList}”.`)) : null, list);
  const themeBox = h("div", { class: "stack" }, h("p", { class: "muted" }, "The AI chooses the words for you."), theme,
    h("label", { class: "count-row" }, h("span", { style: { flex: "1" } }, "How many words?"), count), levelNote,
    h("button", { class: "btn small", type: "button", onclick: () => levelSheet(shell, showLevel) }, "Change level"));
  const commonCount = h("input", { class: "text-in", type: "number", min: "1", max: String(COMMON_MAX), value: "10", inputmode: "numeric", "aria-label": "How many words" }) as HTMLInputElement;
  const commonNote = h("p", { class: "muted" });
  const commonBtn = h("button", { class: "btn primary", type: "button", onclick: () => void addCommon() }, "Add random useful words");
  const commonBox = h("div", { class: "stack" }, h("p", { class: "muted" }, "Very common words from a built-in list, picked at random. Only words you don't have yet are added, with an example sentence. No AI needed."),
    h("label", { class: "count-row" }, h("span", { style: { flex: "1" } }, "How many words?"), commonCount), commonBtn, commonNote);
  const tabs = h("div", { class: "seg-holder" });
  const aiPart = h("div", { class: "stack" });
  let bank: CommonWord[] | null = null;
  let exhausted = false;
  const gone = () => [...deletedWords(app.ops)];
  const have = () => app.deck.words.map((w) => w.word);
  async function loadBank(): Promise<CommonWord[]> {
    if (bank) return bank;
    try { const res = await fetch(`languages/${app.deckId}/common.json`); if (res.ok) { const j = await res.json(); if (Array.isArray(j)) bank = j as CommonWord[]; } } catch { /* offline */ }
    return bank ?? [];
  }
  async function showCommonNote() {
    const b = await loadBank();
    const left = commonLeft(b, have(), gone());
    commonNote.textContent = b.length ? t(left ? `Words of the list you don't have yet: ${left}` : "You have all the words of the built-in list. Copy a prompt to get more useful words from an AI, then paste its answer below.") : t("The list could not be loaded (no connection and not cached yet).");
    exhausted = b.length > 0 && left === 0;
    aiPart.hidden = mode === "common" && !exhausted;
    commonBtn.hidden = exhausted;
  }
  async function addCommon() {
    const b = await loadBank();
    if (!b.length) { shell.toast("The list could not be loaded (no connection and not cached yet)."); return; }
    const n = Math.max(1, Math.min(COMMON_MAX, Math.floor(Number(commonCount.value)) || 10));
    commonCount.value = String(n);
    const pick = pickCommon(b, have(), gone(), n);
    if (!pick.length) { shell.toast("You already have all the words of the list."); void showCommonNote(); return; }
    review(JSON.stringify(commonAnswer(pick)));
  }
  // checkBtn / copyPrompt work in the common tab too once the list is used up
  function showLevel() { levelNote.textContent = t(app.level ? `Level: ${app.level}. The words and the example sentences fit it.` : "Level not set: the sentences are A2-B1. Set your level so the words and sentences fit you."); }
  function showMode() {
    mineBox.hidden = mode !== "mine"; themeBox.hidden = mode !== "theme"; commonBox.hidden = mode !== "common"; aiPart.hidden = mode === "common" && !exhausted;
    tabs.replaceChildren(seg<Mode>([["mine", "My new words"], ["theme", "Words by theme"], ["common", "Common words"]], mode, (v) => { mode = v; showMode(); }));
    showLevel();
    if (mode === "common") void showCommonNote();
  }

  // The prompt is fetched when the sheet opens: a copy that waits for the network after the tap is refused by some phones.
  let promptText = "";
  const loadPrompt = async () => { if (promptText) return; try { const res = await fetch(`languages/${app.deckId}/prompt.txt`); if (res.ok) promptText = await res.text(); } catch { /* offline */ } };
  void loadPrompt();
  const manual = h("div", { class: "field manual", hidden: true });

  /** What the person asked for, or null (with a toast) when it is not filled in. */
  function request(): { words: string; total: number } | null {
    let words: string;
    if (mode === "mine") {
      words = wordLines(list.value);
      if (!words) { shell.toast("Type the words you want to add first."); return null; }
    } else {
      const common = mode === "common";
      if (!common && !theme.value.trim()) { shell.toast("Write a theme first."); return null; }
      const n = Math.max(1, Math.min(THEME_MAX_WORDS, Math.floor(Number(common ? commonCount.value : count.value)) || 0));
      if (!n) { shell.toast("Say how many words you want."); return null; }
      (common ? commonCount : count).value = String(n);
      words = themeRequest({ language: languageInfo(app.deckId).name, theme: common ? USEFUL_THEME : theme.value, count: n, level: app.level, have: app.deck.words.map((w) => w.word) });
    }
    return { words, total: mode === "mine" ? words.split("\n").length : Number(mode === "common" ? commonCount.value : count.value) };
  }

  /** The built-in AI (switched off until it exists: features.ts): ask in requests of 10 words, with the waiting screen. */
  async function writeWithAi() {
    const provider = aiProvider(); const req = request();
    if (!provider || !req) return;
    if (!promptText) await loadPrompt();
    if (!promptText) { shell.toast("The prompt could not be loaded (no connection and not cached yet)."); return; }
    const kind = mode, common = kind === "common";   // what was asked for, even if the tab is changed while waiting
    const lines = req.words.split("\n");
    const theWords = kind === "mine" ? lines : [];
    const known = knownSample(app.deck.words.map((w) => w.word), theWords.map((l) => l.replace(/^\s*(?:[-*]|\d+[.)])\s*/, "")));
    const fill = (words: string) => withKnownWords(withLevel(promptText, app.level), known).replace("{WORDS}", () => words);
    const prompts = kind === "mine"
      ? Array.from({ length: Math.ceil(lines.length / WORDS_PER_REQUEST) }, (_, i) => () => fill(lines.slice(i * WORDS_PER_REQUEST, (i + 1) * WORDS_PER_REQUEST).join("\n")))
      : splitCount(req.total).map((n) => (written: string[]) => fill(themeRequest({ language: languageInfo(app.deckId).name, theme: common ? USEFUL_THEME : theme.value, count: n, level: app.level, have: [...have(), ...written] })));
    aiPart.hidden = true; tabs.hidden = true; mineBox.hidden = themeBox.hidden = commonBox.hidden = true; clear(result);   // only the waiting screen
    const wait = waitingScreen(result, () => { /* the loop sees the signal */ });
    const out = await writeWords({ provider, prompts, signal: wait.signal,
      check: (text) => { const r = app.reviewWords(text); return "data" in r ? { errors: [], data: r.data } : { errors: r.errors }; },
      onProgress: (done, total) => { wait.note(""); wait.progress(done, total); },
      onRetry: () => wait.note("Trying again…") });
    wait.close(); clear(result); tabs.hidden = false; showMode();
    if (!out.data) { shell.toast(out.stopped === "cancelled" ? "Cancelled." : "Could not write the words. Try again later."); return; }
    if (out.failed) result.append(h("p", { class: "muted" }, t(`Some words could not be written (requests that failed: ${out.failed}).`)));
    const text = JSON.stringify(out.data);
    if (kind === "mine") await add(text); else review(text);
  }

  async function copyPrompt() {
    const req = request();
    if (!req) return;
    const { words, total } = req;
    if (!promptText) await loadPrompt();
    const prompt = promptText;
    if (!prompt) { shell.toast("The prompt could not be loaded (no connection and not cached yet)."); return; }
    const adding = mode === "mine" ? words.split("\n").map((l) => l.replace(/^\s*(?:[-*]|\d+[.)])\s*/, "")) : [];
    const known = knownSample(app.deck.words.map((w) => w.word), adding);
    const text = withKnownWords(withLevel(prompt, app.level), known).replace("{WORDS}", () => words) + fileNote(total);
    if (await copyText(text)) { manual.hidden = true; shell.toast("Prompt copied. Paste it into your AI."); return; }
    // the phone refuses: show the text, selected, to copy by hand
    manual.textContent = text; manual.hidden = false;
    const range = document.createRange(); range.selectNodeContents(manual); const sel = getSelection(); sel?.removeAllRanges(); sel?.addRange(range);
    shell.toast("Could not copy automatically. Select the text below and copy it.");
  }

  function showErrors(errors: string[]) {
    const message = `Your answer has problems. Fix them and send the complete JSON again (as the text file again if it was a file), with nothing else:\n${errors.map((e) => `- ${e}`).join("\n")}`;
    result.append(
      h("p", { class: "aw-bad" }, `Problems found: ${errors.length}. Nothing was added.`),
      h("ul", { class: "plain" }, errors.slice(0, 12).map((e) => h("li", null, e)), errors.length > 12 ? h("li", null, `… and ${errors.length - 12} more`) : null),
      h("button", { class: "btn", type: "button", onclick: async () => shell.toast((await copyText(message)) ? "Copied. Paste it back to the AI." : "Could not copy automatically.") }, "Copy the problems for the AI"));
  }

  /** Add an answer (or what is left of it after the review) and say what was added. */
  async function add(text: string, button?: HTMLButtonElement, toList = fixedList) {
    if (button) button.disabled = true;
    const before = new Set(app.deck.words.map((w) => w.word));
    const r = await app.addWords(text);
    if (button) button.disabled = false;
    clear(result);
    if (!("counts" in r)) { showErrors(r.errors); return; }
    // the new cards join the list that was asked for (the cards that were already there are left as they are)
    let listed = 0;
    if (toList) {
      const fresh = app.deck.words.map((w, i) => (before.has(w.word) ? -1 : i)).filter((i) => i >= 0);
      if (fresh.length && addToList(app.deck.words, fresh, toList) === "ok") { app.saveWords(); listed = fresh.length; }
    }
    const c = r.counts;
    const bits = [
      c.words && t(`New words: ${c.words}`), c.skipped && t(`Already there: ${c.skipped}`),
      c.verbs && t(`Verb tables: ${c.verbs}`), c.nouns && t(`Noun tables: ${c.nouns}`),
      c.adjectives && t(`Adjective tables: ${c.adjectives}`),
      c.examples && t(`Examples: ${c.examples}`), c.sentences && t(`Sentences: ${c.sentences}`),
    ].filter(Boolean);
    result.append(h("p", { class: "aw-ok" }, `${t("Added")}: ${bits.join(", ") || t("nothing new")}.`));
    if (listed) result.append(h("p", { class: "aw-ok" }, t(`Put ${listed} cards in “${canonicalName(app.deck.words, toList)}”.`)));
    answer.value = ""; list.value = ""; theme.value = "";
    shell.refreshBadges();
    void showCommonNote();
    void renderSend();
  }

  /** Theme and common words: first a list of the new words, where some can be taken out; only then are they added. */
  function review(text: string) {
    clear(result);
    const r = app.reviewWords(text);
    if (!("data" in r)) { showErrors(r.errors); return; }
    if (!r.fresh.length) { result.append(h("p", { class: "aw-ok" }, `${t("Added")}: ${t("nothing new")}.`)); return; }
    reviewList(r.data, r.fresh, r.skipped, add);
  }

  function reviewList(data: Json, fresh: ReviewWord[], skipped: number, done: (text: string, button?: HTMLButtonElement, toList?: string) => void) {
    const removed = new Set<string>();
    // "Also put them in a list": ticked when the sheet was opened for a list; the name can be a new one
    const known = allLists(app.deck.words);
    const listOn = h("input", { type: "checkbox", id: "aw-list-on", checked: fixedList ? "checked" : undefined }) as HTMLInputElement;
    const NEW = "\u0000new";
    const listName = h("input", { class: "text-in", type: "text", maxlength: String(LIST_NAME_MAX), placeholder: "Name of the list", "aria-label": "Name of the list", value: known.some((l) => l.name === fixedList) ? "" : fixedList }) as HTMLInputElement;
    // an existing list to choose from, or a new one
    const pick = h("select", { class: "text-in", "aria-label": "My lists" },
      known.map((l) => h("option", { value: l.name, selected: l.name === fixedList ? "selected" : undefined }, l.name)),
      h("option", { value: NEW, selected: !known.some((l) => l.name === fixedList) && !!fixedList ? "selected" : undefined }, "New list…")) as HTMLSelectElement;
    const chosen = (): string => (known.length && pick.value !== NEW ? pick.value : listName.value);
    const listBox = h("div", { class: "stack aw-listbox" },
      h("label", { class: "count-row", for: "aw-list-on" }, listOn, h("span", { style: { flex: "1" } }, "Also put them in a list")), known.length ? pick : null, listName);
    const toggleName = () => { pick.hidden = !listOn.checked; listName.hidden = !listOn.checked || (known.length > 0 && pick.value !== NEW); };
    listOn.addEventListener("change", toggleName); pick.addEventListener("change", toggleName); toggleName();
    const rows = h("ul", { class: "aw-review" });
    const addBtn = h("button", { class: "btn primary", type: "button" }) as HTMLButtonElement;
    const refresh = () => {
      const left = fresh.length - removed.size;
      addBtn.textContent = left ? t(`Add ${left} words`) : t("Nothing to add");
      addBtn.disabled = left === 0;
    };
    for (const f of fresh) {
      const li = h("li", { class: "aw-review-row" });
      const toggle = h("button", { class: "btn small", type: "button", "aria-label": `${t("Remove")} ${f.word}` }, "✕");
      toggle.addEventListener("click", () => {
        const out = removed.has(f.word);
        if (out) removed.delete(f.word); else removed.add(f.word);
        li.classList.toggle("removed", !out);
        toggle.textContent = out ? "✕" : "↩";
        toggle.setAttribute("aria-label", `${t(out ? "Remove" : "Put back")} ${f.word}`);
        refresh();
      });
      li.append(h("span", { class: "aw-review-text" }, h("strong", null, f.word), " — ", f.translation), toggle);
      rows.append(li);
    }
    addBtn.addEventListener("click", () => {
      const n = listOn.checked ? cleanListName(chosen()) : "";
      if (listOn.checked && !n) { shell.toast("Give the list a name first."); return; }
      done(JSON.stringify(dropWords(data, removed)), addBtn, n);
    });
    refresh();
    result.append(
      h("p", { class: "aw-ok" }, t(`Check the new words (${fresh.length}) and take out the ones you don't want:`)),
      ...(skipped ? [h("p", { class: "muted" }, t(`Already in your deck: ${skipped}`))] : []),
      rows,
      listBox,
      h("div", { class: "btn-row" }, h("button", { class: "btn", type: "button", onclick: () => clear(result) }, "Cancel"), addBtn));
  }

  async function check() {
    const text = answer.value.trim();
    if (!text) { shell.toast("Paste the AI's answer first."); return; }
    review(text);   // always look at the new words first: take some out, and put them in a list if you like
  }

  // ------------------------------------------------------------ online copy
  const send = h("div", { class: "aw-send" });
  async function renderSend() {
    clear(send);
    await app.syncCloud();
    clear(send);
    if (app.cloudStatus === "off") return;
    send.append(h("p", { class: "muted aw-cloud" }, app.cloudStatus === "saved"
      ? "Your words are saved online: they follow your name to other devices."
      : "Saved on this phone. They go online as soon as there is a connection."));
  }
  checkBtn.addEventListener("click", check);
  // a long answer comes as a text file from the AI: load it and check it straight away
  const fileIn = h("input", { type: "file", accept: ".txt,.json,text/plain,application/json", hidden: true }) as HTMLInputElement;
  fileIn.addEventListener("change", async () => {
    const f = fileIn.files?.[0]; fileIn.value = "";
    if (!f) return;
    try { answer.value = (await f.text()).replace(/^\uFEFF/, ""); } catch { shell.toast("Could not read that file."); return; }
    shell.toast(`Loaded ${f.name}`);
    void check();
  });
  const loadBtn = h("button", { class: "btn", type: "button", onclick: () => fileIn.click() }, "Load the answer from a text file…");

  shell.sheet(h("div", { class: "sheet-body" },
    h("h2", null, "Add words"),
    tabs, mineBox, themeBox, commonBox,
    aiPart,
    result, send));
  const aiBtn = h("button", { class: "btn primary wide", type: "button", onclick: () => void writeWithAi() }, "Write them with the AI");
  aiPart.append(
    ...(aiWordsAvailable() ? [aiBtn, h("p", { class: "muted" }, "Or use another AI yourself: copy the prompt into an AI chat and paste its answer below, or load it from a file (over 8 words the AI makes a file).")]
      : [h("p", { class: "muted" }, "Then copy the prompt into an AI chat and paste its answer below, or load it from a file (over 8 words the AI makes a file).")]),
    h("button", { class: "btn", type: "button", onclick: copyPrompt }, "Copy the prompt"),
    manual,
    answer, loadBtn, fileIn, checkBtn);
  showMode();
  void renderSend();
}

/** Choose your level (A1 … C2) with what each one means. `done` runs after a choice. */
export function levelSheet(shell: Shell, done: () => void): void {
  const { app } = shell;
  const close = shell.sheet(h("div", { class: "sheet-body" },
    h("h2", null, "Your level"),
    h("p", { class: "muted" }, `Your level in ${deckLabel(app.deckId)}. It only shapes the prompts for new words (the example sentences and the words the AI suggests).`),
    h("div", { class: "list" },
      CEFR.map((l) => h("button", { class: "list-btn", onclick: () => { close(); app.setLevel(l.id); done(); } },
        h("strong", null, `${l.id} · ${l.name}`), h("span", { class: "muted", style: { display: "block" } }, l.text), app.level === l.id ? "  ✓" : "")),
      h("button", { class: "list-btn", onclick: () => { close(); app.setLevel(""); done(); } }, "Not set"))));
}
