// The Hangul table: a sheet that opens from the card and from More.
import { h } from "./h";
import type { Shell } from "./shell";
import { toggleRow } from "./shell";
import { hangulSections, HANGUL_TIPS } from "../core/hangul";
import { speak, speechSupported } from "../core/speech";
import { t } from "../i18n";

export function hangulSheet(shell: Shell): void {
  let sounds = true;
  const body = h("div", { class: "kana-body" });
  const render = () => {
    body.replaceChildren(...hangulSections().map((s) => h("section", { class: "kana-sec" },
      h("h3", null, s.title), h("p", { class: "muted", style: { fontSize: "13px" } }, s.hint),
      h("div", { class: "kana-grid" + (s.dense ? " dense" : ""), style: { gridTemplateColumns: `repeat(${s.columns}, 1fr)` } },
        s.cells.map((c) => h("button", { type: "button", class: "kana-cell", "aria-label": `${c.char} ${c.sound}`,
          onclick: async () => { if (!speechSupported()) return; const problem = await speak(c.say, "ko-en"); if (problem) shell.toast(problem); } },
        h("b", { lang: "ko" }, c.char), sounds && h("small", null, c.sound)))))),
      h("section", { class: "kana-sec" }, h("h3", null, "Good to know"), HANGUL_TIPS.map(([a, b]) => h("p", { style: { fontSize: "14px" } }, h("b", null, t(a) + ": "), t(b)))));
  };
  render();
  shell.sheet(h("div", { class: "sheet-body kana-sheet" },
    h("h2", null, "Hangul, the Korean alphabet"),
    toggleRow("Show romanization", "The Latin letters under each letter", sounds, (v) => { sounds = v; render(); }),
    h("p", { class: "muted", style: { fontSize: "13px" } }, "Tap a letter to hear it."),
    body));
}
