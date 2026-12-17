// Word lists: groups of cards to revise together (a test, a unit). Made from the card menu, from Search, by pasting
// the words of the test, or while adding words. The names live on the cards (see core/wordlists.ts).
import { h, clear } from "./h";
import { t } from "../i18n";
import type { Shell } from "./shell";
import { addWordsSheet } from "./addwords";
import {
  LIST_NAME_MAX, addToList, allLists, askableOfList, canonicalName, cleanListName, deleteList, idsOfList, inList, listsOf,
  matchPasted, removeFromList, renameList, snapshotLists,
} from "../core/wordlists";

const MAX_ROWS = 200;

/** "18 / 20" for the last test of a list, "" when there was none. */
const lastScoreOf = (shell: Shell, name: string): string => { const s = shell.app.listScore(name); return s ? `${s[0]} / ${s[1]}` : ""; };

/** Tell the user why a list could not be made, in one short line. */
function why(r: "ok" | "empty" | "too-many"): string {
  return r === "too-many" ? t("That is the most lists you can have. Delete one first.") : t("Give the list a name first.");
}

/** More → Word lists: every list with its number of cards; tap one to open it. */
export function listsSheet(shell: Shell, opts?: { onClose?: () => void }): void {
  const { app } = shell;
  const body = h("div", { class: "sheet-body" });
  const close = shell.sheet(body, opts);
  const draw = () => {
    clear(body);
    const lists = allLists(app.deck.words);
    body.append(
      h("h2", null, "Word lists"),
      h("p", { class: "muted" }, "Group words to revise, for example for a test. A card can be in several lists. Deleting a list never deletes cards."),
      lists.length
        ? h("div", { class: "list" }, lists.map((l) => h("button", { class: "list-btn", type: "button", onclick: () => { close(); listSheet(shell, l.name); } },
            h("span", null, l.name), h("span", { class: "count" }, String(l.count)))))
        : h("p", { class: "muted" }, "No lists yet. Make one by pasting the words of your test, or open a card's ⋯ menu and choose Word lists."),
      h("div", { class: "btn-row" },
        h("button", { class: "btn", type: "button", onclick: () => close() }, "Close"),
        h("button", { class: "btn primary", type: "button", onclick: () => { close(); pasteWordsSheet(shell); } }, "New list")));
  };
  draw();
}

/** One list: study it, change it, rename or delete it. `onChange` is called after any change so the screen behind can redraw. */
export function listSheet(shell: Shell, name: string, onChange?: () => void): void {
  const { app } = shell;
  const body = h("div", { class: "sheet-body wl-sheet" });
  let current = name;
  const close = shell.sheet(body, { onClose: () => onChange?.() });
  const changed = () => { app.saveWords(); };
  const lastScore = (n: string) => lastScoreOf(shell, n);
  const draw = () => {
    clear(body);
    const ids = idsOfList(app.deck.words, current);
    if (!ids.length) {
      body.append(h("h2", null, current), h("p", { class: "muted" }, "This list is empty now."),
        h("div", { class: "btn-row" }, h("button", { class: "btn primary", type: "button", onclick: () => close() }, "Close")));
      return;
    }
    const rows = h("div", { class: "wl" });
    for (const id of ids.slice(0, MAX_ROWS)) {
      const w = app.deck.words[id];
      rows.append(h("div", { class: "wl-row" },
        h("b", null, w.word), h("span", { class: "tr" }, w.translation),
        h("button", { class: "btn small", type: "button", "aria-label": `${t("Take out of the list")}: ${w.word}`, onclick: () => {
          const undo = snapshotLists(app.deck.words);
          removeFromList(app.deck.words, [id], current); changed(); draw();
          shell.toast(t(`Took “${w.word}” out of the list`), { label: "Undo", run: () => { undo(); changed(); draw(); } });
        } }, "✕")));
    }
    body.append(
      h("h2", null, current),
      h("p", { class: "muted" }, ids.length > MAX_ROWS ? t(`Cards: ${ids.length} (showing ${MAX_ROWS})`) : t(`Cards: ${ids.length}`)),
      h("div", { class: "list" },
        h("button", { class: "list-btn", type: "button", onclick: () => {
          const n = current; close();
          shell.studyView(() => { app.deck.setList(n); }, n);
        } }, h("span", null, "Study this list")),
        h("button", { class: "list-btn", type: "button", disabled: askableOfList(app.deck.words, current).length === 0, onclick: () => { const n = current; close(); shell.testList(n); } },
          h("span", null, "Test me"), h("span", { class: "count" }, lastScore(current))),
        h("button", { class: "list-btn", type: "button", onclick: () => { close(); pasteWordsSheet(shell, current); } }, h("span", null, "Add words by pasting"))),
      rows,
      h("div", { class: "btn-row" },
        h("button", { class: "btn", type: "button", onclick: () => close() }, "Close"),
        h("button", { class: "btn", type: "button", onclick: () => renameSheet() }, "Rename"),
        h("button", { class: "btn danger", type: "button", onclick: () => void remove() }, "Delete the list")));
  };
  function renameSheet() {
    const input = h("input", { class: "text-in", type: "text", maxlength: String(LIST_NAME_MAX), value: current, "aria-label": "Name of the list" }) as HTMLInputElement;
    const c = shell.sheet(h("div", { class: "sheet-body" }, h("h2", null, "Rename the list"), input,
      h("div", { class: "btn-row" }, h("button", { class: "btn", type: "button", onclick: () => c() }, "Cancel"),
        h("button", { class: "btn primary", type: "button", onclick: () => {
          const to = cleanListName(input.value);
          if (!to) { shell.toast(why("empty")); return; }
          const undo = snapshotLists(app.deck.words);
          renameList(app.deck.words, current, to); changed();
          const old = current; current = canonicalName(app.deck.words, to);
          c(); draw();
          shell.toast(t(`Renamed to “${current}”`), { label: "Undo", run: () => { undo(); current = old; changed(); draw(); } });
        } }, "Save"))));
  }
  async function remove() {
    const ok = await shell.confirm(t(`Delete the list “${current}”?`), t("The cards stay in your deck. Only the list goes."), "Delete", true);
    if (!ok) return;
    const undo = snapshotLists(app.deck.words);
    deleteList(app.deck.words, current); changed();
    const n = current;
    close();
    shell.toast(t(`Deleted the list “${n}”`), { label: "Undo", run: () => { undo(); changed(); onChange?.(); } });
  }
  draw();
}

/**
 * The words of a test, typed or pasted: they are matched to cards (by word or meaning) and put in a list.
 * What no card has is shown, with a button that opens "Add words" with those words (they join the list when added).
 */
export function pasteWordsSheet(shell: Shell, fixedName?: string, onDone?: () => void): void {
  const { app } = shell;
  const name = h("input", { class: "text-in", type: "text", maxlength: String(LIST_NAME_MAX), placeholder: "Name of the list, e.g. Test on Friday", "aria-label": "Name of the list", value: fixedName ?? "" }) as HTMLInputElement;
  const words = h("textarea", { class: "field", rows: "7", placeholder: "One word per line (or separated by commas). A word or its meaning is fine.", spellcheck: false, "aria-label": "Words" }) as HTMLTextAreaElement;
  const result = h("div", { class: "aw-result" });
  const go = h("button", { class: "btn primary", type: "button" }, fixedName ? "Add to the list" : "Make the list");
  const close = shell.sheet(h("div", { class: "sheet-body" },
    h("h2", null, fixedName ? t(`Add words to “${fixedName}”`) : "New list"),
    fixedName ? null : name,
    h("p", { class: "muted" }, "Paste the words of your test. Each one is looked for in your deck, by the word or by its meaning, accents and capitals ignored."),
    words, result,
    h("div", { class: "btn-row" }, h("button", { class: "btn", type: "button", onclick: () => close() }, "Close"), go)));
  go.addEventListener("click", () => {
    clear(result);
    const listName = fixedName ?? cleanListName(name.value);
    if (!listName) { shell.toast(why("empty")); return; }
    const found = matchPasted(app.deck.words, words.value);
    if (!found.ids.length && !found.missing.length) { shell.toast("Type or paste some words first."); return; }
    if (found.ids.length) {
      const r = addToList(app.deck.words, found.ids, listName);
      if (r !== "ok") { shell.toast(why(r)); return; }
      app.saveWords(); onDone?.();
    }
    const canonical = canonicalName(app.deck.words, listName);
    if (found.ids.length) result.append(h("p", { class: "aw-ok" }, t(`Put ${found.ids.length} cards in “${canonical}”.`)));
    if (found.missing.length) {
      result.append(
        h("p", { class: "aw-bad" }, t(`Not in your deck yet: ${found.missing.length}`)),
        h("ul", { class: "plain" }, found.missing.slice(0, 12).map((m) => h("li", null, m)), found.missing.length > 12 ? h("li", null, t(`And ${found.missing.length - 12} more`)) : null),
        h("button", { class: "btn", type: "button", onclick: () => { close(); addWordsSheet(shell, { prefill: found.missing.join("\n"), list: canonical }); } }, "Add these words"));
    } else {
      result.append(h("button", { class: "btn", type: "button", onclick: () => { close(); listSheet(shell, canonical); } }, "Open the list"));
    }
    words.value = "";
  });
}

/** Put cards in lists (or take them out): one row per list, a tap toggles it for all the cards; a new list can be made too. */
export function addToListSheet(shell: Shell, ids: number[], changed?: () => void): void {
  const { app } = shell;
  const body = h("div", { class: "sheet-body" });
  const close = shell.sheet(body, { onClose: () => changed?.() });
  const input = h("input", { class: "text-in", type: "text", maxlength: String(LIST_NAME_MAX), placeholder: "New list…", "aria-label": "New list" }) as HTMLInputElement;
  const all = (name: string) => ids.every((i) => app.deck.words[i] && inList(app.deck.words[i], name));
  const draw = () => {
    const lists = allLists(app.deck.words);
    const w = ids.length === 1 ? app.deck.words[ids[0]] : null;
    clear(body);
    body.append(
      h("h2", null, w ? w.word : t(`${ids.length} cards`)),
      h("p", { class: "muted" }, "Tap a list to put the card in it, or take it out."),
      ...(lists.length ? [h("div", { class: "list" }, lists.map((l) => h("button", { class: "list-btn", type: "button", "aria-pressed": String(all(l.name)), onclick: () => {
        if (all(l.name)) removeFromList(app.deck.words, ids, l.name); else addToList(app.deck.words, ids, l.name);
        app.saveWords(); draw();
      } }, h("span", null, `${all(l.name) ? "✓" : "○"}  ${l.name}`), h("span", { class: "count" }, String(l.count)))))] : []),
      h("div", { class: "row" }, input, h("button", { class: "btn primary", type: "button", onclick: () => {
        const n = cleanListName(input.value);
        const r = addToList(app.deck.words, ids, n);
        if (r !== "ok") { shell.toast(why(r)); return; }
        input.value = ""; app.saveWords(); draw();
      } }, "Add")),
      h("div", { class: "btn-row" }, h("button", { class: "btn primary", type: "button", onclick: () => close() }, "Done")));
  };
  draw();
}

/** A row for the quiz and sentence setups: "From a word list" with the chosen list (or "All cards") and a ✕ to go back. Null when there are no lists. */
export function listPickerRow(shell: Shell, current: string, onPick: (name: string) => void, note?: string): HTMLElement | null {
  if (!allLists(shell.app.deck.words).length) return null;
  return h("div", { class: "group" }, h("div", { class: "row" },
    h("span", { class: "row-text" }, h("span", { class: "row-title" }, "From a word list"),
      h("span", { class: "row-sub" }, note ?? (current ? "Only the cards of this list are asked" : "Optional: practise just the words of a list"))),
    h("button", { class: "btn small", type: "button", onclick: () => pickListSheet(shell, "Choose a list", onPick) }, current || "Choose"),
    current ? h("button", { class: "btn small", type: "button", "aria-label": "Use all cards", onclick: () => onPick("") }, "✕") : null));
}

/** The lists as a picker (Study, quizzes): calls `pick` with the chosen list. Offers to make one when there is none. */
export function pickListSheet(shell: Shell, title: string, pick: (name: string) => void, min = 1): void {
  const { app } = shell;
  const lists = allLists(app.deck.words);
  const close = shell.sheet(h("div", { class: "sheet-body" },
    h("h2", null, title),
    lists.length
      ? h("div", { class: "list" }, lists.map((l) => h("button", { class: "list-btn", type: "button", disabled: l.count < min, onclick: () => { close(); pick(l.name); } },
          h("span", null, l.name), h("span", { class: "count" }, String(l.count)))))
      : h("p", { class: "muted" }, "No lists yet. Make one by pasting the words of your test, or open a card's ⋯ menu and choose Word lists."),
    h("div", { class: "btn-row" },
      lists.length ? h("button", { class: "btn", type: "button", onclick: () => close() }, "Close") : null,
      h("button", { class: lists.length ? "btn" : "btn primary", type: "button", onclick: () => { close(); pasteWordsSheet(shell); } }, "New list"))));
}

export { listsOf };
