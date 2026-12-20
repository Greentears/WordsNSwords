import { romajiNote } from "./romaji";
// All your words in a small list: filter by category or by typing, tap a word to open its card.
import { h, clear } from "./h";
import { ARCHIVED, LEVELS, levelIcon, levelName, type Mode } from "../core/deck";
import { fold } from "../core/text";
import type { Shell } from "./shell";

type Filter = "all" | "level0" | "level1" | "level2" | "level3" | "new" | "level4" | "failed";
const MAX_ROWS = 400;

export function wordListSheet(shell: Shell): void {
  const { app } = shell;
  const deck = app.deck;
  let filter: Filter = "all";
  let q = "";
  const keep = (id: number): boolean => {
    const w = deck.words[id];
    const inFilter = filter === "all" ? true
      : filter === "new" ? w.level === null
      : filter === "failed" ? w.fails > 0 && w.level !== ARCHIVED
      : w.level === Number(filter.slice(5));
    if (!inFilter) return false;
    const n = fold(q.trim());
    return !n || fold(w.word).includes(n) || fold(w.translation).includes(n);
  };
  const chipDefs: [Filter, string, () => number][] = [
    ["all", "All", () => deck.words.length],
    ...LEVELS.map((l): [Filter, string, () => number] => [`level${l.level}` as Filter, l.name, () => deck.levelCount(l.level)]),
    ["new", "New", () => deck.newCount],
    ["level4", "Archived", () => deck.levelCount(ARCHIVED)],
    ["failed", "Failed", () => deck.words.filter((w) => w.fails > 0 && w.level !== ARCHIVED).length],
  ];
  const input = h("input", { class: "text-in", type: "search", placeholder: "Filter by word or meaning…", autocapitalize: "off", autocomplete: "off", spellcheck: false, "aria-label": "Filter by word or meaning" }) as HTMLInputElement;
  const chips = h("div", { class: "chips wl-chips", role: "tablist" });
  const info = h("p", { class: "muted wl-info" });
  const list = h("div", { class: "wl" });
  let close: () => void = () => {};

  /** Show this card in Study: in the chosen category when it is in it, otherwise in the category of the card. */
  function open(id: number) {
    const w = deck.words[id];
    const mode: Mode = filter !== "all" ? filter : w.level === ARCHIVED ? "level4" : "all";
    close();
    shell.studyView(() => {
      deck.setMode(mode);
      const at = deck.order.indexOf(id);
      deck.index = at >= 0 ? at : 0;
    });
  }

  function render() {
    clear(chips); clear(list);
    for (const [f, label, count] of chipDefs) {
      if (f === "failed" && !count()) continue;
      chips.append(h("button", { class: "chip" + (f === filter ? " on" : ""), "aria-pressed": String(f === filter), onclick: () => { filter = f; render(); } }, label, h("b", null, String(count()))));
    }
    const ids = deck.words.map((_, i) => i).filter(keep);
    info.textContent = ids.length > MAX_ROWS ? `Words: ${ids.length} (showing ${MAX_ROWS})` : `Words: ${ids.length}`;
    if (!ids.length) { list.append(h("p", { class: "muted" }, "No words match.")); return; }
    for (const id of ids.slice(0, MAX_ROWS)) {
      const w = deck.words[id];
      list.append(h("button", { class: "wl-row", type: "button", onclick: () => open(id), title: levelName(w.level) },
        h("span", { class: `wl-lv lv-${w.level ?? "n"}`, "aria-hidden": "true" }, levelIcon(w.level)),
        h("span", { class: "wl-word" }, h("b", null, w.word), romajiNote(w.word)), h("span", { class: "tr" }, w.translation)));
    }
  }
  input.addEventListener("input", () => { q = input.value; render(); });
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") input.blur(); });
  close = shell.sheet(h("div", { class: "sheet-body wl-sheet" }, h("h2", null, "All words"), input, chips, info, list));
  render();
}
