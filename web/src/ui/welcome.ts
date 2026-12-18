import { UI_LANGUAGES, ensureDict, isUiLang, langOfBrowser, setUiLang, t, type UiLang } from "../i18n";
// First start (or "Change name"): ask for a name, then load that name's words from the repository.
import { h } from "./h";
import { DUNGEON_MIN_WORDS, type App } from "../state";
import { languageInfo, userSlug } from "../core/languages";
import { CEFR } from "../core/prompt";
import { AI_LANGUAGES, aiDeckId, aiDecksAvailable, aiProvider, makeDeck, pairProblem, phoneLanguage } from "../core/aidecks";

const INTRO = "Type your name. It is also your hero's name, and it picks your words: they are kept online, so any device with this name has them.";
/** Names of the languages a learner can speak that the menu is not translated into (yet). */
const SPOKEN_NAMES: Record<string, string> = { fr: "Français", nl: "Nederlands" };
const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);
/** The language a deck's meanings are written in = the language the learner speaks ("pl-en" -> "en"). */
const speaks = (deck: string): string => deck.split("-")[1] ?? "en";

export function welcome(root: HTMLElement, app: App, done: () => void): void {
  // no deck yet: the start screen speaks the language chosen in More, else the phone's (English when there is no translation)
  setUiLang(isUiLang(app.settings.uiLang) ? app.settings.uiLang : langOfBrowser());
  const message = h("p", { class: "muted", role: "status" });
  const actions = h("div", { class: "stack" });
  const input = h("input", { class: "text-in", type: "text", placeholder: "Your name", autocomplete: "given-name", autocapitalize: "words", "aria-label": "Your name" }) as HTMLInputElement;
  const intro = h("p", { class: "muted" }, INTRO);
  const go = h("button", { class: "btn primary wide", type: "button" }, "Start") as HTMLButtonElement;

  const busy = (on: boolean) => { go.disabled = on; input.disabled = on; };

  const showStart = (on: boolean) => { go.hidden = !on; };

  /** A language to learn: its name in big letters and who it is for, no arrows. */
  const deckButton = (deck: string, onclick: () => void) => {
    const m = speaks(deck);
    return h("button", { class: "btn primary wide", type: "button", onclick },
      h("strong", null, cap(t(languageInfo(deck).name))),
      h("span", { style: { display: "block", fontSize: "0.85em", opacity: "0.85" } }, `${t("I speak")}: ${isUiLang(m) ? UI_LANGUAGES[m] : SPOKEN_NAMES[m] ?? m.toUpperCase()}`));
  };
  /** The fixed texts again, after the menu language changed on this screen. */
  const refreshStatic = () => {
    input.placeholder = t("Your name"); input.setAttribute("aria-label", t("Your name"));
    go.textContent = t("Start"); intro.textContent = t(INTRO);
  };

  async function open(useStarter: boolean, deck?: string, level = "", review = false, generate = false) {
    const name = input.value.trim();
    if (!userSlug(name)) { message.textContent = t("Please type a name (letters or numbers)."); return; }
    busy(true); showStart(true); actions.replaceChildren(); message.textContent = t("Loading your words…");
    // with an account the name is the account's; a name that has none yet is reserved first (it fails when somebody has it)
    if (app.cloud && app.session && !app.profile) {
      const claimed = await app.claimOwnName(name);
      if (claimed === "rude") { busy(false); showStart(true); message.textContent = t("This name is not allowed. Please choose another one."); return; }
      if (claimed === "taken") { busy(false); showStart(true); message.textContent = t("This name already belongs to another account. Choose another name."); return; }
      if (claimed === "error") { busy(false); showStart(true); message.textContent = t("Could not reach the online storage. Check the connection and try again."); return; }
    }
    app.settings.user = name;
    const result = await app.openUser(name, useStarter, deck, level, generate);
    if (result === "ok") {
      app.applyUiLang(); if (level) app.setLevel(level); app.saveSettings();
      if (generate && !(await writeDeck(deck!, level))) { app.settings.user = ""; busy(false); showStart(false); return; }
      if (review && app.deck.words.length > 1) { reviewStarter(); return; }   // a brand-new name: look at the starter words first
      await app.pending; done(); return;
    }
    app.settings.user = "";
    busy(false);
    if (result === "choose") {
      showStart(false);       // picking a language starts it
      message.textContent = t(`Which language do you want to learn, ${name}?`);
      actions.replaceChildren(...app.availableDecks.map((d) => deckButton(d, () => open(false, d))));
      return;
    }
    if (result === "offline") { message.textContent = t("Could not reach the word lists. Connect to the internet for the first start, then try again."); return; }
    // a name the repository doesn't know: if its words are online, begin with the starter deck of that language (the
    // online copy fills in the rest); otherwise it is a new name
    message.textContent = t("Looking for your words online…");
    const online = await app.onlineDecks(name);
    if (online.length === 1) { await open(true, online[0]); return; }
    if (online.length > 1) {
      showStart(false);
      message.textContent = t(`Welcome back, ${name}! Which language?`);
      actions.replaceChildren(...online.map((d) => deckButton(d, () => open(true, d))));
      return;
    }
    // a new name: first the language you speak (in the phone's language), then the languages that exist for it
    const decks = await app.templateDecks();
    askSpoken(name, decks);
  }

  /** A deck the built-in AI writes for a pair of languages that has no starter deck (switched off until the AI exists: features.ts). */
  async function writeDeck(deck: string, level: string): Promise<boolean> {
    const provider = aiProvider(), [learn, spoken] = deck.split("-");
    if (!provider) { message.textContent = t("The AI that writes new decks is not available yet."); return false; }
    message.textContent = t("Writing your starter words…");
    await makeDeck({ learn, spoken, level, provider, have: () => app.deck.words.map((w) => w.word), add: (text) => app.addWords(text),
      onProgress: (done, total) => { message.textContent = t(`Writing your starter words… (${done} of ${total})`); } });
    if (app.deck.words.length === 0) { message.textContent = t("Could not write the deck. Try again later."); return false; }
    return true;
  }

  /** "Another language…": any language you speak, any language you want to learn. */
  function askAnyPair(name: string, decks: string[]) {
    showStart(false);
    message.textContent = t("I speak:") + "\n" + t("I want to learn:");
    const pick = (label: string, value: string) => {
      const sel = h("select", { class: "text-in", "aria-label": label }, AI_LANGUAGES.map((l) => h("option", { value: l.code }, l.native))) as HTMLSelectElement;
      sel.value = value; return sel;
    };
    const phone = phoneLanguage();
    const speak = pick("I speak:", phone), learn = pick("I want to learn:", phone === "en" ? "fr" : "en");
    const note = h("p", { class: "muted", role: "status" });
    const next = h("button", { class: "btn primary wide", type: "button", onclick: () => {
      const bad = pairProblem(learn.value, speak.value);
      if (bad) { note.textContent = t(bad); return; }
      const deck = aiDeckId(learn.value, speak.value);
      if (decks.includes(deck)) { askLevel(deck); return; }        // it exists already: no AI needed
      askLevel(deck, true);
    } }, "Next");
    actions.replaceChildren(speak, learn, note, next, h("button", { class: "btn wide", type: "button", onclick: () => askSpoken(name, decks) }, "‹ Back"));
  }

  /** Step 1, "I speak": the phone's language first. Choosing one switches the menus to it. */
  function askSpoken(name: string, decks: string[]) {
    showStart(false);
    const phone = langOfBrowser();
    const langs = [...new Set(decks.map(speaks))].sort((a, b) => (a === phone ? -1 : b === phone ? 1 : a === "en" ? -1 : b === "en" ? 1 : 0));
    message.textContent = t(`Welcome, ${name}!`) + "\n" + t("I speak:");
    message.style.whiteSpace = "pre-line";
    actions.replaceChildren(...langs.map((l) => h("button", { class: "btn primary wide", type: "button", onclick: async () => { if (isUiLang(l)) { await ensureDict(l as UiLang); setUiLang(l as UiLang); refreshStatic(); } askLearned(name, decks, l); } }, isUiLang(l) ? UI_LANGUAGES[l] : SPOKEN_NAMES[l] ?? l.toUpperCase())),
      ...(aiDecksAvailable() ? [h("button", { class: "btn wide", type: "button", onclick: () => askAnyPair(name, decks) }, "Another language…")] : []),
      h("button", { class: "btn wide", type: "button", onclick: () => { actions.replaceChildren(); message.textContent = ""; showStart(true); input.focus(); } }, "Try another name"));
  }

  /** Step 2, "I want to learn": only the languages that have a deck for the one you speak. */
  function askLearned(name: string, decks: string[], spoken: string) {
    message.textContent = t("I want to learn:") + "\n" + t("You start with a small starter deck and can add your own words later.");
    actions.replaceChildren(...decks.filter((d) => speaks(d) === spoken).map((d) => deckButton(d, () => askLevel(d))),
      h("button", { class: "btn wide", type: "button", onclick: () => askSpoken(name, decks) }, "‹ Back"));
  }

  /** A new name: what level are you at? (only shapes the prompts for new words; can be skipped and changed in More) */
  function askLevel(deck: string, generate = false) {
    app.applyUiLang(deck);   // the menus switch to the language this deck is explained in
    showStart(false);
    message.textContent = t(`What is your level in ${languageInfo(deck).name}? It only shapes the words and sentences the AI writes for you. You can skip this and change it later in More.`);
    actions.replaceChildren(
      ...CEFR.map((l) => h("button", { class: "btn wide", type: "button", onclick: () => open(true, deck, l.id, true, generate) },
        h("strong", null, `${l.id} · ${l.name}`), h("span", { class: "muted", style: { display: "block", fontSize: "0.85em" } }, l.text))),
      h("button", { class: "btn wide", type: "button", onclick: () => open(true, deck, "", true, generate) }, "Skip"));
  }

  /** The starter words of a new name as a list: take out what you don't want, then start. */
  function reviewStarter() {
    busy(false); showStart(false); input.hidden = true; intro.hidden = true;
    message.textContent = t(`Your starter words (${app.deck.words.length}). Take out the ones you don't want:`);
    message.style.whiteSpace = "";
    const words = app.deck.words.map((w, id) => ({ id, word: String(w.word), translation: String(w.translation) }));
    const removed = new Set<number>();
    const rows = h("ul", { class: "aw-review" });
    const start = h("button", { class: "btn primary wide", type: "button" }) as HTMLButtonElement;
    const note = h("p", { class: "muted" });
    const refresh = () => {
      const left = words.length - removed.size;
      note.textContent = left < DUNGEON_MIN_WORDS ? t(`The dungeon opens when you have ${DUNGEON_MIN_WORDS} words. You can add more later.`) : "";
      start.textContent = left ? t(`Start with ${left} words`) : t("Keep at least one word");
      start.disabled = left === 0;
    };
    for (const w of words) {
      const li = h("li", { class: "aw-review-row" });
      const toggle = h("button", { class: "btn small", type: "button", "aria-label": `${t("Remove")} ${w.word}` }, "✕");
      toggle.addEventListener("click", () => {
        const out = removed.has(w.id);
        if (out) removed.delete(w.id); else removed.add(w.id);
        li.classList.toggle("removed", !out);
        toggle.textContent = out ? "✕" : "↩";
        toggle.setAttribute("aria-label", `${t(out ? "Remove" : "Put back")} ${w.word}`);
        refresh();
      });
      li.append(h("span", { class: "aw-review-text" }, h("strong", null, w.word), " — ", w.translation), toggle);
      rows.append(li);
    }
    start.addEventListener("click", async () => {
      start.disabled = true;
      for (const id of [...removed].sort((a, b) => b - a)) app.deleteCard(id);   // from the back, so the numbers stay right
      await app.pending; done();
    });
    refresh();
    actions.replaceChildren(rows, note, start);
  }

  go.addEventListener("click", () => open(false));
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); open(false); } });
  root.replaceChildren(h("div", { class: "welcome" },
    h("h1", null, "WordsNSwords"),
    intro,
    input, go, message, actions));
  if (app.profile) { input.value = app.profile.name; input.readOnly = true; }   // one name per account
  setTimeout(() => input.focus(), 0);
}
