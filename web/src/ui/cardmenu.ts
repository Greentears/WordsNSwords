import { pic } from "./icons";
import { t } from "../i18n";
// The "⋯" menu of a card (Study and Search): edit its meaning / example, or delete it (with undo).
import { h } from "./h";
import type { Shell } from "./shell";
import { seg } from "./shell";
import { sourceOf } from "../core/dictionary";
import { NOTE_MAX, reportMailto, type ReportKind } from "../core/reports";
import { APP_VERSION } from "./more";
import { addToListSheet } from "./lists";

const SUPPORT_MAIL = "jonathanberrewaerts@hotmail.com";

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
    h("p", { class: "muted", style: { fontSize: "13px" } }, sourceOf(w.extra) === "checked" ? "Checked by a person ✓" : "Made with AI, not checked by a person yet."),
    h("div", { class: "list" },
      h("button", { class: "list-btn", onclick: () => { close(); editCard(shell, id, changed); } }, h("span", null, pic("edit", "✎"), "  Edit card")),
      h("button", { class: "list-btn", onclick: () => { close(); addToListSheet(shell, [id], changed); } }, h("span", null, pic("list", "☰"), "  Word lists…")),
      w.fails > 0 && h("button", { class: "list-btn", onclick: () => {
        close();
        const undo = app.deck.clearFails(id);
        if (!undo) return;
        changed();
        shell.toast(t(`Cleared the failed mark of “${w.word}”`), { label: "Undo", run: () => { undo(); changed(); } });
      } }, h("span", null, pic("reset", "↺"), "  ", t(`Clear failed mark (${w.fails}×)`))),
      h("button", { class: "list-btn", onclick: () => { close(); reportSheet(shell, id); } }, h("span", null, pic("flag", "⚑"), "  Report a mistake")),
      h("button", { class: "list-btn danger-text", onclick: () => { close(); void deleteCard(shell, id, changed); } }, h("span", null, pic("delete", "🗑"), "  Delete card")))));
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
        if (!tr.input.value.trim()) { error.textContent = t("The meaning can't be empty."); return; }
        app.editCard(id, { translation: tr.input.value, sentence: sen.input.value, sentence_translation: sentr.input.value });
        close(); changed(); shell.toast("Saved");
      } }, "Save"))));
}

/** "Report a mistake": what is wrong, an optional note; goes online (or waits, or becomes an e-mail when nobody is signed in). */
function reportSheet(shell: Shell, id: number): void {
  const { app } = shell;
  const w = app.deck.words[id];
  if (!w) return;
  let what: ReportKind = "meaning";
  const note = h("textarea", { class: "field", rows: "3", maxlength: String(NOTE_MAX), placeholder: "What should it say? (optional)", "aria-label": "Note" }) as HTMLTextAreaElement;
  const message = h("p", { class: "muted", role: "status" });
  const send = h("button", { class: "btn primary", type: "button" }, "Send report") as HTMLButtonElement;
  const close = shell.sheet(h("div", { class: "sheet-body" },
    h("h2", null, "Report a mistake"),
    h("p", { class: "muted" }, `“${w.word}” · ${w.translation}`),
    h("p", { class: "field-label" }, "What looks wrong?"),
    seg<ReportKind>([["meaning", "Meaning"], ["sentence", "Sentence"], ["sentence_translation", "Sentence translation"], ["grammar", "Grammar table"], ["other", "Other"]], what, (v) => { what = v; }),
    note, message,
    h("div", { class: "btn-row" }, h("button", { class: "btn", type: "button", onclick: () => close() }, "Cancel"), send)));
  send.addEventListener("click", async () => {
    send.disabled = true; message.textContent = "";
    const r = await app.reportCard(id, what, note.value, APP_VERSION);
    if (r.result === "mail") { close(); location.href = reportMailto(r.report, SUPPORT_MAIL); return; }
    close(); shell.toast(r.result === "sent" ? "Thank you! The report was sent." : "No connection: the report is sent as soon as you are online.");
  });
}
