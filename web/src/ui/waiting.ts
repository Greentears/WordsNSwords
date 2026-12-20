// The waiting screen while the built-in AI writes a deck (core/aidecks.ts): a progress bar, the words as they arrive,
// a short piece of advice that changes every few seconds, and a way to stop.
import { h } from "./h";
import { t } from "../i18n";
import { TIPS, tipPic } from "./guide";

export interface Waiting {
  /** A batch is done: `done` of `total` themes, and the words it added. */
  progress(done: number, total: number, words?: { word: string; translation: string }[]): void;
  /** A line under the bar, "" for none (for example "Trying again…"). */
  note(text: string): void;
  signal: AbortSignal;
  /** Take the screen away and stop the clock. */
  close(): void;
}

const TIP_SECONDS = 7;
const SHOWN_WORDS = 6;

export function waitingScreen(into: HTMLElement, onCancel: () => void, rng: () => number = Math.random): Waiting {
  const ctl = new AbortController();
  const bar = h("div", { class: "wait-bar-fill" });
  const track = h("div", { class: "wait-bar", role: "progressbar", "aria-valuemin": "0", "aria-valuemax": "100", "aria-valuenow": "0", "aria-label": "Writing your starter words…" }, bar);
  const status = h("p", { class: "muted wait-note", role: "status", "aria-live": "polite" });
  const list = h("ul", { class: "wait-words", "aria-label": "Words so far" });
  const tipBox = h("div", { class: "guide-block wait-tip" });
  let tip = Math.floor(rng() * TIPS.length);
  const showTip = () => {
    const [icon, title, text] = TIPS[tip % TIPS.length];
    tipBox.replaceChildren(h("span", { class: "guide-ico", "aria-hidden": "true" }, tipPic(icon)), h("div", null, h("b", null, title), h("p", { class: "muted" }, text)));
    tip++;
  };
  showTip();
  const timer = setInterval(showTip, TIP_SECONDS * 1000);
  const cancel = h("button", { class: "btn wide", type: "button", onclick: () => { ctl.abort(); onCancel(); } }, "Cancel");
  const root = h("div", { class: "wait" }, track, status, list, tipBox, cancel);
  into.replaceChildren(root);
  return {
    signal: ctl.signal,
    progress(done, total, words = []) {
      const pct = total ? Math.round((100 * done) / total) : 0;
      bar.style.width = `${pct}%`; track.setAttribute("aria-valuenow", String(pct));
      for (const w of words) list.prepend(h("li", null, h("b", null, w.word), " — ", w.translation));
      while (list.children.length > SHOWN_WORDS) list.lastElementChild!.remove();
    },
    note(text) { status.textContent = text ? t(text) : ""; },
    close() { clearInterval(timer); root.remove(); },
  };
}
