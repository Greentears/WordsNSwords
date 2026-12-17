// Search by word, translation or sentence (case and Polish accents ignored; archived included).
import { t } from "../i18n";
import { h, clear } from "./h";
import { FlashcardDeck, levelIcon, levelName } from "../core/deck";
import type { Shell } from "./shell";
import { moreButton, openCardMenu } from "./cardmenu";
import { addToListSheet } from "./lists";

const MAX_SHOWN = 100;

export function searchScreen(shell: Shell): HTMLElement {
  const { app } = shell;
  const root = h("section", { class: "screen" });
  const input = h("input", { class: "text-in", type: "search", placeholder: "Search words, meanings, sentences…", autocapitalize: "off", autocomplete: "off", autocorrect: "off", spellcheck: false, enterKeyHint: "search", "aria-label": "Search" }) as HTMLInputElement;
  const results = h("div", { class: "scroll-body" });
  let q = "";
  let selecting = false;                 // "Select": tick several cards and put them in a list together
  const picked = new Set<number>();

  function renderResults() {
    clear(results);
    if (!q.trim()) { results.append(h("p", { class: "muted", style: { padding: "16px 0" } }, "Type part of a word, its meaning or a sentence. Accents and capitals don't matter.")); return; }
    const tmp = new FlashcardDeck(app.deck.words);
    const n = tmp.search(q);
    if (!n) { results.append(h("p", { class: "muted", style: { padding: "16px 0" } }, "No cards match.")); return; }
    const open = (position: number) => shell.studyView(() => { app.deck.search(q); app.deck.index = position; }, `Search: “${q.trim()}”`);
    const list = h("div", { class: "hits", style: { padding: "0" } });
    tmp.order.slice(0, MAX_SHOWN).forEach((id, pos) => {
      const w = app.deck.words[id];
      const on = picked.has(id);
      list.append(h("div", { class: "hit-row" },
        h("button", { class: "hit", "aria-pressed": selecting ? String(on) : undefined, onclick: () => {
          if (!selecting) { open(pos); return; }
          if (picked.has(id)) picked.delete(id); else picked.add(id);
          renderResults();
        } },
          selecting ? h("span", { class: "sel-box", "aria-hidden": "true" }, on ? "☑" : "☐") : null,
          h("span", null, h("b", null, w.word), h("span", { class: "tr" }, w.translation)),
          h("span", { class: `pill lv-${w.level ?? "n"}` }, `${levelIcon(w.level)} ${levelName(w.level)}`)),
        moreButton(`Options for ${w.word}`, () => openCardMenu(shell, id, renderResults))));
    });
    results.append(
      h("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center", margin: "8px 0" } },
        h("span", { class: "muted" }, `Cards: ${n}${n > MAX_SHOWN ? ` (showing ${MAX_SHOWN})` : ""}`),
        h("div", { style: { display: "flex", gap: "8px" } },
          h("button", { class: "btn small" + (selecting ? " primary" : ""), type: "button", "aria-pressed": String(selecting), onclick: () => { selecting = !selecting; picked.clear(); renderResults(); } }, selecting ? "Cancel" : "Select"),
          selecting ? null : h("button", { class: "btn small primary", onclick: () => open(0) }, "Study these"))),
      ...(selecting ? [h("div", { class: "sel-bar" },
        h("button", { class: "btn small", type: "button", onclick: () => { tmp.order.forEach((i) => picked.add(i)); renderResults(); } }, t(`Select all (${n})`)),
        h("button", { class: "btn small primary", type: "button", disabled: picked.size === 0, onclick: () => {
          addToListSheet(shell, [...picked], () => { selecting = false; picked.clear(); renderResults(); });
        } }, t(`Add to a list (${picked.size})`)))] : []),
      list);
  }

  let timer = 0;
  input.addEventListener("input", () => { q = input.value; clearTimeout(timer); timer = window.setTimeout(renderResults, 120); });
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") input.blur(); });
  root.append(h("header", { class: "top" }, h("h1", null, "Search"), h("div", { style: { marginTop: "10px" } }, input)), results);
  renderResults();
  (root as any).render = renderResults;
  return root;
}
