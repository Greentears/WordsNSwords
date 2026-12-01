// Add words: type a word list -> copy the prompt for an AI -> paste its answer -> check -> add (and keep it online).
import { h, clear } from "./h";
import type { Shell } from "./shell";
import { fileNote } from "../core/newwords";

/** Word list lines as the prompt wants them: "- word". Accepts "- x", "* x", "1. x" or plain lines. */
export function wordLines(text: string): string {
  return text.split(/\r?\n/).map((l) => l.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, "").trim()).filter(Boolean).map((l) => `- ${l}`).join("\n");
}

export async function copyText(text: string, fallbackEl?: HTMLTextAreaElement): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* fall through */ }
  const ta = fallbackEl ?? h("textarea", { style: { position: "fixed", opacity: "0" } });
  if (!fallbackEl) document.body.append(ta);
  const old = ta.value;
  if (!fallbackEl) ta.value = text;
  ta.select();
  let ok = false;
  try { ok = document.execCommand("copy"); } catch { /* ignore */ }
  if (!fallbackEl) ta.remove(); else ta.value = old;
  return ok;
}

export function addWordsSheet(shell: Shell): void {
  const { app } = shell;
  const list = h("textarea", { class: "field", rows: 5, placeholder: "One word per line, e.g.\nbać się\nbiletomat\nkwaśny / kwaśno", spellcheck: false });
  const answer = h("textarea", { class: "field", rows: 6, placeholder: "Paste the AI's answer here", spellcheck: false });
  const result = h("div", { class: "aw-result" });
  const checkBtn = h("button", { class: "btn primary", type: "button" }, "Check and add");

  async function copyPrompt() {
    const lines = wordLines(list.value);
    if (!lines) { shell.toast("Type the words you want to add first."); return; }
    let prompt = "";
    try { const res = await fetch(`languages/${app.deckId}/prompt.txt`); if (res.ok) prompt = await res.text(); } catch { /* offline */ }
    if (!prompt) { shell.toast("The prompt could not be loaded (no connection and not cached yet)."); return; }
    const text = prompt.replace("{WORDS}", lines) + fileNote(lines.split("\n").length);
    shell.toast((await copyText(text)) ? "Prompt copied. Paste it into your AI." : "Could not copy automatically.");
  }

  async function check() {
    const text = answer.value.trim();
    if (!text) { shell.toast("Paste the AI's answer first."); return; }
    checkBtn.disabled = true;
    const r = await app.addWords(text);
    checkBtn.disabled = false;
    clear(result);
    if (!("counts" in r)) {
      const message = `Your answer has problems. Fix them and send the complete JSON again (as the text file again if it was a file), with nothing else:\n${r.errors.map((e) => `- ${e}`).join("\n")}`;
      result.append(
        h("p", { class: "aw-bad" }, `${r.errors.length} problem${r.errors.length > 1 ? "s" : ""} found. Nothing was added.`),
        h("ul", { class: "plain" }, r.errors.slice(0, 12).map((e) => h("li", null, e)), r.errors.length > 12 ? h("li", null, `… and ${r.errors.length - 12} more`) : null),
        h("button", { class: "btn", type: "button", onclick: async () => shell.toast((await copyText(message)) ? "Copied. Paste it back to the AI." : "Could not copy automatically.") }, "Copy the problems for the AI"));
      return;
    }
    const c = r.counts;
    const bits = [
      c.words && `${c.words} new word${c.words > 1 ? "s" : ""}`, c.skipped && `${c.skipped} already there`,
      c.verbs && `${c.verbs} verb table${c.verbs > 1 ? "s" : ""}`, c.nouns && `${c.nouns} noun table${c.nouns > 1 ? "s" : ""}`,
      c.adjectives && `${c.adjectives} adjective table${c.adjectives > 1 ? "s" : ""}`,
      c.examples && `${c.examples} example${c.examples > 1 ? "s" : ""}`, c.sentences && `${c.sentences} sentence${c.sentences > 1 ? "s" : ""}`,
    ].filter(Boolean);
    result.append(h("p", { class: "aw-ok" }, `Added: ${bits.join(", ") || "nothing new"}.`));
    answer.value = ""; list.value = "";
    shell.refreshBadges();
    void renderSend();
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
    h("p", { class: "muted" }, "1. Type the words. 2. Copy the prompt into an AI chat. 3. Paste its answer below, or load it from a file (over 8 words the AI makes a file)."),
    list,
    h("button", { class: "btn", type: "button", onclick: copyPrompt }, "Copy the prompt"),
    answer, loadBtn, fileIn, checkBtn, result, send));
  void renderSend();
}
