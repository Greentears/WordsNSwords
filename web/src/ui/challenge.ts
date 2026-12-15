// Word challenges. Sending: copy a prompt, paste the AI's answer with 3 words for your friend's level, pick one, send it.
// Receiving: when the app opens (and in the Friends page) a sheet shows the word; accepting adds it as a card marked "From <name>".
import { h } from "./h";
import type { Shell } from "./shell";
import { t } from "../i18n";
import { copyText } from "./addwords";
import { languageInfo } from "../core/languages";
import { challengePrompt, pickTopics, previewOf, withSender } from "../core/challenge";
import { dropWords, languageOf, textKeys, reviewAnswer, type Counts, type Json } from "../core/newwords";
import { closeChallenge, loadChallenges, reportPlayer, sendChallenge, type Challenge, type Link } from "../core/friends";
import { isLevel } from "../core/prompt";

/** Send a challenge to `friend` (whose card says they learn `deck` at `level`). */
export function challengeSheet(shell: Shell, friend: Link, deck: string, level: string, sent: () => void): void {
  const app = shell.app;
  const language = languageInfo(deck).name;
  const topics = pickTopics();
  let basePrompt = "";
  let data: Json | null = null;
  let words: { word: string; translation: string }[] = [];
  let chosen = "";
  const manual = h("pre", { class: "aw-manual", hidden: true });
  const answer = h("textarea", { rows: 5, class: "fr-input", placeholder: "Paste the AI's answer here", style: { minHeight: "110px", padding: "10px" } });
  const result = h("div", { class: "stack" });
  const close = shell.sheet(h("div", { class: "sheet-body fr-page" },
    h("h2", null, `Challenge ${friend.name}`),
    h("p", { class: "muted" }, isLevel(level) ? t(`${friend.name} learns ${language} at level ${level}.`) : t(`${friend.name} learns ${language} and has not set a level: the words will be between A2 and B1.`)),
    h("p", null, h("b", null, "1."), " ", t("Copy the prompt and paste it into your AI. It suggests 3 useful words.")),
    h("button", { class: "btn", type: "button", onclick: () => void copy() }, "Copy the prompt"), manual,
    h("p", null, h("b", null, "2."), " ", t("Paste the AI's answer here and check it.")), answer,
    h("button", { class: "btn", type: "button", onclick: () => check() }, "Check the answer"),
    result));

  async function copy() {
    if (!basePrompt) { try { const res = await fetch(`languages/${deck}/prompt.txt`); if (res.ok) basePrompt = await res.text(); } catch { /* offline */ } }
    if (!basePrompt) { shell.toast("The prompt could not be loaded (no connection and not cached yet)."); return; }
    const text = challengePrompt(basePrompt, { language, level, topics });
    if (await copyText(text)) { manual.hidden = true; shell.toast("Prompt copied. Paste it into your AI."); return; }
    manual.textContent = text; manual.hidden = false;
    const range = document.createRange(); range.selectNodeContents(manual); const sel = getSelection(); sel?.removeAllRanges(); sel?.addRange(range);
    shell.toast("Could not copy automatically. Select the text below and copy it.");
  }

  function check() {
    result.replaceChildren(); data = null; words = []; chosen = "";
    const r = reviewAnswer([], answer.value, languageOf(deck), textKeys(deck));
    if (r.errors.length) {
      result.append(h("p", { class: "aw-bad" }, `Problems found: ${r.errors.length}. Nothing was sent.`),
        h("ul", { class: "plain" }, r.errors.slice(0, 8).map((e) => h("li", null, e))));
      return;
    }
    const ok = r as { fresh: { word: string; translation: string }[]; data: Json };
    data = ok.data; words = ok.fresh.slice(0, 3);
    if (!words.length) { result.append(h("p", { class: "aw-bad" }, "The answer has no word.")); return; }
    drawChoices();
  }

  function drawChoices() {
    result.replaceChildren(h("p", null, h("b", null, "3."), " ", t("Pick the word to send.")),
      h("div", { class: "list" }, words.map((w) => h("button", { class: "list-btn" + (chosen === w.word ? " picked" : ""), type: "button", "aria-pressed": String(chosen === w.word),
        onclick: () => { chosen = w.word; drawChoices(); } }, h("span", null, h("b", null, w.word), ` · ${w.translation}`), chosen === w.word ? "✓" : ""))),
      h("button", { class: "btn primary", type: "button", disabled: !chosen, onclick: () => void send() }, "Send challenge"));
  }

  async function send() {
    const m = app.me;
    if (!m || !app.cloud || !data || !chosen) return;
    const others = ((data.words ?? []) as Json[]).map((w) => String(w.word)).filter((w) => w !== chosen);   // the cards that are not sent go, with their tables and sentences
    const text = JSON.stringify(dropWords(data, others));
    const r = await sendChallenge(app.cloud, m, friend, deck, text);
    if (r === "ok") { shell.toast(t(`Challenge sent to ${friend.name}.`)); close(); sent(); }
    else if (r === "pending") shell.toast(t(`${friend.name} has not answered your last challenge yet.`));
    else if (r === "too-big") shell.toast("This word is too long to send. Pick another one.");
    else shell.toast("Could not send the challenge. Try again.");
  }
}

const dismissed = new Set<string>();     // "not now": not shown again until the app is opened again
const showing = new Set<string>();       // a challenge already on screen is not opened a second time (the start-up check and the Friends page can meet)

/** Show the challenges waiting for me, one after another (the app calls this when it opens; the Friends page calls it with `force`). */
export async function challengeInbox(shell: Shell, force = false): Promise<void> {
  const app = shell.app, m = app.me;
  if (!m || !app.cloud) return;
  const all = await loadChallenges(app.cloud, m);
  const next = (all ?? []).find((c) => force || !dismissed.has(c.id));
  if (next) challengeCard(shell, next, () => void challengeInbox(shell, false));
}

function challengeCard(shell: Shell, ch: Challenge, done: () => void): void {
  const app = shell.app, m = app.me, cloud = app.cloud;
  if (showing.has(ch.id)) return;
  showing.add(ch.id);
  const p = previewOf(ch.data);
  const mine = ch.deck === app.deckId;
  const finish = async (what: "accept" | "decline") => {
    if (!cloud || !m) return;
    if (what === "accept") {
      const text = withSender(ch.data, ch.fromName);
      const r = text ? await app.addWords(text) : { errors: ["bad"] as string[] };
      if (r.errors.length) { shell.toast("This word could not be added."); return; }
      const added = "counts" in r ? (r as { counts: Counts }).counts.words : 0;
      shell.toast(added > 0 ? t(`Added: ${p?.word ?? ""}`) : t("You already have this word."));
    }
    await closeChallenge(cloud, ch.id);
    close(); shell.refreshBadges(); done();
  };
  const close = shell.sheet(h("div", { class: "sheet-body" },
    h("h2", null, `${ch.fromName} challenges you with a word`),
    p ? h("div", { class: "friend-card" }, h("div", { class: "front" }, p.word), h("div", { class: "muted" }, p.translation),
      p.sentence ? h("p", null, p.sentence) : null, p.sentence_translation ? h("p", { class: "muted" }, p.sentence_translation) : null)
      : h("p", { class: "muted" }, "This word cannot be shown."),
    h("p", { class: "muted", style: { fontSize: "13px" } }, "Made with AI by your friend's prompt. It can contain mistakes."),
    mine ? null : h("p", { class: "muted" }, t(`This word is for your ${languageInfo(ch.deck).name} list. Switch to it in More → Profile to accept.`)),
    h("div", { class: "btn-row" },
      h("button", { class: "btn primary", type: "button", disabled: !mine || !p, onclick: () => void finish("accept") }, "Accept"),
      h("button", { class: "btn", type: "button", onclick: () => { dismissed.add(ch.id); close(); done(); } }, "Not now"),
      h("button", { class: "btn", type: "button", onclick: () => void finish("decline") }, "Decline")),
    h("button", { class: "link-btn", type: "button", onclick: () => {
      if (!cloud || !m) return;
      void reportPlayer(cloud, m, { id: "", uid: ch.fromUid, slug: "", name: ch.fromName }, "other", `Challenge: ${p?.word ?? "?"} = ${p?.translation ?? "?"}`).then((ok) => shell.toast(ok ? "Thank you. The report was sent." : "Could not do that. Try again."));
    } }, "Report this challenge")), { onClose: () => { dismissed.add(ch.id); showing.delete(ch.id); } });
}
