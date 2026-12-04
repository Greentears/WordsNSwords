// The "⋯" menu of a card (Study and Search): edit its meaning / example, or delete it (with undo).
import { h } from "./h";
import type { Shell } from "./shell";

export function moreButton(label: string, open: () => void): HTMLElement {
  const stop = (e: Event) => e.stopPropagation();
  return h("button", { class: "more-btn", type: "button", "aria-label": label, onpointerdown: stop, onpointerup: stop, onkeydown: stop, onclick: (e: Event) => { e.stopPropagation(); open(); } }, "⋯");
}

/** Opens the menu for the card at `id`. `changed` is called after an edit or a delete / undo so the screen can redraw. */
export function openCardMenu(shell: Shell, id: number, changed: () => void): void {
  const { app } = shell;
  const w = app.deck.words[id];
  if (!w) return;
  const close = shell.sheet(h("div", { class: "sheet-body" },
    h("h2", null, w.word),
    h("div", { class: "list" },
      h("button", { class: "list-btn", onclick: () => { close(); editCard(shell, id, changed); } }, h("span", null, "✎  Edit card")),
      h("button", { class: "list-btn danger-text", onclick: () => { close(); void deleteCard(shell, id, changed); } }, h("span", null, "🗑  Delete card")))));
}

async function deleteCard(shell: Shell, id: number, changed: () => void): Promise<void> {
  const { app } = shell;
  const w = app.deck.words[id];
  if (app.deck.words.length <= 1) { shell.toast("A deck needs at least one card."); return; }
  const ok = await shell.confirm(`Delete “${w.word}”?`, "Its grammar tables and progress go with it.", "Delete", true);
  if (!ok) return;
  const undo = app.deleteCard(id);
  if (!undo) return;
  changed();
  shell.toast(`Deleted “${w.word}”`, { label: "Undo", run: () => { undo(); changed(); } });
}

function editCard(shell: Shell, id: number, changed: () => void): void {
  const { app } = shell;
  const w = app.deck.words[id];
  const field = (label: string, value: string, rows = 2) => {
    const input = h("textarea", { class: "field", rows: String(rows), autocapitalize: "off", spellcheck: false, "aria-label": label }) as HTMLTextAreaElement;
    input.value = value;
    return { input, node: h("label", { style: { display: "block", marginBottom: "10px" } }, h("span", { class: "field-label" }, label), input) };
  };
  const tr = field("Meaning", w.translation, 1), sen = field("Example sentence", w.sentence), sentr = field("Sentence translation", w.sentence_translation);
  const error = h("p", { class: "aw-bad" });
  const close = shell.sheet(h("div", { class: "sheet-body" },
    h("h2", null, `Edit “${w.word}”`),
    h("p", { class: "muted" }, "The word itself can't be changed. To fix it, delete the card and add it again."),
    tr.node, sen.node, sentr.node, error,
    h("div", { class: "btn-row" },
      h("button", { class: "btn", onclick: () => close() }, "Cancel"),
      h("button", { class: "btn primary", onclick: () => {
        if (!tr.input.value.trim()) { error.textContent = "The meaning can't be empty."; return; }
        app.editCard(id, { translation: tr.input.value, sentence: sen.input.value, sentence_translation: sentr.input.value });
        close(); changed(); shell.toast("Saved");
      } }, "Save"))));
}
