// The hiragana and katakana table: a sheet that opens from the card and from More.
import { h } from "./h";
import type { Shell } from "./shell";
import { seg } from "./shell";
import { kanaSections, KANA_TIPS } from "../core/kana";
import { speak, speechSupported } from "../core/speech";
import { toggleRow } from "./shell";
import { t } from "../i18n";

type Script = "hira" | "kata";

export function kanaSheet(shell: Shell): void {
  let script: Script = "hira", romaji = true;
  const body = h("div", { class: "kana-body" });
  const render = () => {
    body.replaceChildren(...kanaSections().map((s) => h("section", { class: "kana-sec" },
      h("h3", null, s.title), h("p", { class: "muted", style: { fontSize: "13px" } }, s.hint),
      h("div", { class: "kana-grid", style: { gridTemplateColumns: `repeat(${s.columns}, 1fr)` } },
        s.cells.map((c) => c
          ? h("button", { type: "button", class: "kana-cell", "aria-label": `${c.hira} ${c.romaji}`,
              onclick: async () => { if (!speechSupported()) return; const problem = await speak(c.hira, "ja-fr"); if (problem) shell.toast(problem); } },
            h("b", { lang: "ja" }, script === "hira" ? c.hira : c.kata), romaji && h("small", null, c.romaji))
          : h("span", { class: "kana-gap" }))))),
      h("section", { class: "kana-sec" }, h("h3", null, "Good to know"), KANA_TIPS.map(([a, b]) => h("p", { style: { fontSize: "14px" } }, h("b", null, t(a) + ": "), t(b)))));
  };
  render();
  shell.sheet(h("div", { class: "sheet-body kana-sheet" },
    h("h2", null, "Hiragana and katakana"),
    seg<Script>([["hira", "Hiragana ひらがな"], ["kata", "Katakana カタカナ"]], script, (v) => { script = v; render(); }),
    toggleRow("Show romaji", "The Latin letters under each kana", romaji, (v) => { romaji = v; render(); }),
    h("p", { class: "muted", style: { fontSize: "13px" } }, "Tap a letter to hear it."),
    body));
}
