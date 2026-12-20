// The short introduction shown once on a new phone, and the "How to learn with this app" page (More → Help).
// Plain advice only: nothing here looks at what the learner does.
import { pic } from "./icons";
import type { ArtKind } from "../art";
import { h } from "./h";
import type { Shell } from "./shell";
import { DUNGEON_MIN_WORDS } from "../state";
import { t } from "../i18n";

/** The learning advice: [icon, short title, one or two sentences]. */
export const TIPS: [string, string, string][] = [
  ["📅", "A little every day", "10 to 15 minutes a day works better than one long session a week."],
  ["🌱", "Start small", "Around 10 to 20 cards a day is a good start. Raise it only when it feels easy."],
  ["➕", "Add words slowly", "5 to 10 new words at a time is plenty. Add more when you know most of the ones you have."],
  ["🔀", "Mix it up", "Cards, quizzes, sentences and listening train different skills. Use all of them."],
  ["💬", "Learn words in sentences", "Read the example sentences and say them out loud."],
  ["🔁", "Mistakes help", "Words you miss go to the Failed list. Look at them again the next day, not right away."],
  ["⚔️", "Keep the dungeon going", "It asks about your words, so the more you add and review, the further you get."],
  ["🤖", "Check what looks wrong", "Translations and sentences are made with AI and can contain mistakes. Use \"Report a mistake\" in a card's ⋯ menu."],
];

const TIP_ART: Record<string, [string, ArtKind]> = {
  "📅": ["tip_calendar", "icons"], "🌱": ["tip_growth", "icons"], "➕": ["tip_add", "icons"], "🔀": ["tip_shuffle", "icons"],
  "💬": ["tip_comment", "icons"], "🔁": ["tip_repeat", "icons"], "⚔️": ["dungeon", "tabs"], "🤖": ["tip_ai", "icons"],
};
export const tipPic = (emoji: string): Node => { const a = TIP_ART[emoji]; return a ? pic(a[0], emoji, a[1]) : document.createTextNode(emoji); };

export function tipsSheet(shell: Shell): void {
  shell.sheet(h("div", { class: "sheet-body" },
    h("h2", null, "How to learn with this app"),
    h("div", { class: "guide" }, TIPS.map(([icon, title, text]) =>
      h("div", { class: "guide-block" }, h("span", { class: "guide-ico", "aria-hidden": "true" }, tipPic(icon)),
        h("div", null, h("b", null, title), h("p", { class: "muted" }, text)))))));
}

export function introSheet(shell: Shell): void {
  const close = shell.sheet(h("div", { class: "sheet-body intro" },
    h("h2", null, "Welcome to WordsNSwords"),
    h("p", { class: "muted" }, "Learn words with cards, quizzes and a little adventure. Here is the short version:"),
    h("div", { class: "guide" },
      h("div", { class: "guide-block" }, h("span", { class: "guide-ico", "aria-hidden": "true" }, pic("tip_library", "📚")),
        h("div", null, h("b", null, "Add your words"), h("p", { class: "muted" }, "Open More, then Add words. Pick a theme or the most common words, or type your own."))),
      h("div", { class: "guide-block" }, h("span", { class: "guide-ico", "aria-hidden": "true" }, pic("dungeon", "⚔️", "tabs")),
        h("div", null, h("b", null, "The dungeon"), h("p", { class: "muted" }, t(`A small game that asks questions about your words. Right answers win fights, coins and gear. It opens when you have ${DUNGEON_MIN_WORDS} words.`)))),
      h("div", { class: "guide-block" }, h("span", { class: "guide-ico", "aria-hidden": "true" }, pic("tip_idea", "💡")),
        h("div", null, h("b", null, "Advice"), h("p", { class: "muted" }, "Short tips on how to learn well. You can find them any time in More."),
          h("button", { class: "link-btn", type: "button", onclick: () => { close(); tipsSheet(shell); } }, "How to learn with this app →")))),
    h("button", { class: "btn primary", type: "button", onclick: () => close() }, "Got it")));
}
