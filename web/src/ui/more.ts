// More: settings, statistics, archived / failed views, backup and import.
import { h, clear } from "./h";
import { ARCHIVED, LEVELS } from "../core/deck";
import { makeBackup, mergeWords, parseImport, type MergeStrategy } from "../core/backup";
import { DEFAULT_SETTINGS, type Settings } from "../state";
import { deckLabel, languageInfo } from "../core/languages";
import { kvClearAll } from "../store";
import type { Shell } from "./shell";
import { seg, toggleRow } from "./shell";
import { introSheet, tipsSheet } from "./guide";
import { friendsSheet } from "./friends";
import { kanaSheet } from "./kana";
import { hangulSheet } from "./hangul";
import { UI_LANGUAGES, isShippedLang, isUiLang, t, uiLang, uiLangName, type UiLang } from "../i18n";
import { AI_LANGUAGES } from "../core/aidecks";
import { aiTranslateAvailable } from "../core/aitranslate";
import { sharedId, sharedStore } from "../core/shared";
import { menusNeedTranslation, translateMenusWithScreen } from "./uitranslate";

import { updateReady, applyUpdate, checkForUpdate } from "../pwa/update";
declare const __APP_VERSION__: string;
/** The release number from the VERSION file (x.y.z), put in by the build; "dev" when run from source. */
export const APP_VERSION = typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "dev";
import { addWordsSheet, levelSheet } from "./addwords";
import { wordListSheet } from "./wordlist";
import { listsSheet } from "./lists";
import { allLists } from "../core/wordlists";
import { deleteAccountFlow, signInSheet } from "./account";

const fmtDate = (t: number | null) => (t ? new Date(t).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "never");

export function moreScreen(shell: Shell): HTMLElement {
  const { app } = shell;
  const root = h("section", { class: "screen" });
  const body = h("div", { class: "scroll-body" });
  let view: "main" | "profile" = "main";
  const title = h("h1", null, "More");
  const back = h("button", { class: "btn small ghost", type: "button", hidden: true, onclick: () => { view = "main"; render(); } }, "‹ More");
  root.append(h("header", { class: "top" }, h("div", { class: "top-row" }, back, title)), body);

  // ----------------------------------------------------------------- backup
  async function exportBackup() {
    const data = makeBackup(app.deck.words, { ...app.settings }, app.stats, new Date(), app.dungeonSave, app.backupExtras());
    const name = `wordsnswords-backup-${new Date().toISOString().slice(0, 10)}.json`;
    const file = new File([JSON.stringify(data, null, 2)], name, { type: "application/json" });
    let done = false;
    try {
      if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], title: "WordsNSwords backup" }); done = true; }
    } catch (e) { if ((e as Error).name === "AbortError") return; }
    if (!done) {
      const a = h("a", { href: URL.createObjectURL(file), download: name });
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
    }
    app.meta.lastBackup = Date.now(); app.meta.changes = 0; app.saveMeta();
    shell.toast("Backup saved.");
    render();
  }

  function importFile(file: File) {
    file.text().then((text) => {
      let parsed;
      try { parsed = parseImport(text); } catch (e) { shell.toast((e as Error).message); return; }
      const sameDeck = !parsed.deck || parsed.deck === app.deckId;
      const hasExtras = parsed.additions.length > 0 || parsed.ops.length > 0;
      const apply = (strategy: MergeStrategy | "everything") => {
        close();
        if (strategy === "everything") {
          app.replaceWords(parsed.words);
          if (parsed.settings) { app.settings = { ...DEFAULT_SETTINGS, ...(parsed.settings as Partial<Settings>), user: app.settings.user, deck: app.settings.deck }; app.saveSettings(); }
          if (parsed.stats) app.setStats(parsed.stats);
          if (parsed.dungeon) app.resetGame(parsed.dungeon);
          if (parsed.hero === "f" || parsed.hero === "m") app.chooseHero(parsed.hero);
          if (sameDeck) { app.restoreExtras(parsed.additions, parsed.ops, true); if (parsed.level) app.setLevel(parsed.level); }
          shell.toast(sameDeck ? `Restored ${parsed.words.length} cards.` : `Restored ${parsed.words.length} cards. The added words belong to another language and were left out.`);
        } else {
          const r = mergeWords(app.deck.words, parsed.words, strategy);
          app.replaceWords(r.words);
          if (sameDeck && hasExtras) app.restoreExtras(parsed.additions, parsed.ops, false);
          shell.toast(`Added ${r.added}, updated ${r.updated}, unchanged ${r.unchanged}.`);
        }
        shell.refreshBadges(); render();
      };
      const opt = (title: string, sub: string, s: MergeStrategy | "everything") =>
        h("button", { class: "list-btn", style: { flexDirection: "column", alignItems: "flex-start", padding: "10px 14px" }, onclick: () => apply(s) }, h("b", null, title), h("span", { class: "muted", style: { fontSize: "13px" } }, sub));
      const close = shell.sheet(h("div", { class: "sheet-body" },
        h("h2", null, `Import ${parsed.words.length} cards`),
        h("p", { class: "muted" }, parsed.kind === "backup" ? "This is a backup file." : "This is a plain words.json. Cards are matched by their word."),
        h("div", { class: "list" },
          opt("Merge, keep the higher progress", "Recommended. New words are added.", "higher"),
          opt("Merge, use the progress from the file", "Levels and fails from the file win.", "replace"),
          opt("Merge, keep my progress", "Only add new words and update texts.", "keep"),
          parsed.kind === "backup" && opt("Replace everything with this backup", "Cards, added words and deletions, settings, statistics and dungeon.", "everything")),
        h("button", { class: "btn ghost", onclick: () => close() }, "Cancel")));
    });
  }

  function statsSheet() {
    const d = app.deck, s = app.stats;
    const reviewed = s.cards_reviewed ?? 0;
    const pct = reviewed ? Math.round(((s.known ?? 0) / reviewed) * 100) : 0;
    const colors = ["var(--lv-0)", "var(--lv-1)", "var(--lv-2)", "var(--lv-3)"];
    const segs = [...LEVELS.map((l) => d.levelCount(l.level)), d.newCount];
    const sum = Math.max(1, segs.reduce((a, b) => a + b, 0));
    shell.sheet(h("div", { class: "sheet-body" },
      h("h2", null, "Statistics"),
      h("div", { class: "stack-bar", role: "img", "aria-label": "Cards per level" }, segs.map((n, i) => h("i", { style: { width: `${(n / sum) * 100}%`, background: colors[i] ?? "var(--lv-n)" } }))),
      h("ul", { class: "plain" }, [...LEVELS.map((l) => `${l.icon} ${l.name}: ${d.levelCount(l.level)}`), `● New: ${d.newCount}`, `▣ Archived: ${d.levelCount(ARCHIVED)}`].map((t) => h("li", null, t))),
      h("div", { class: "statgrid" },
        h("div", { class: "stat" }, h("b", null, String(s.sessions ?? 0)), h("span", null, "sessions")),
        h("div", { class: "stat" }, h("b", null, String(reviewed)), h("span", null, "cards reviewed")),
        h("div", { class: "stat" }, h("b", null, String(s.known ?? 0)), h("span", null, "marked Known")),
        h("div", { class: "stat" }, h("b", null, `${pct}%`), h("span", null, "known rate"))),
      h("p", { class: "muted" }, `${d.overallTotal} cards in total.`)));
  }

  function menuLanguageSheet() {
    const choose = (v: UiLang | "") => { close(); if (v !== (app.settings.uiLang || "")) void app.setUiLanguage(v); };
    const mark = (v: string) => ((app.settings.uiLang || "") === v ? "  ✓" : "");
    const close = shell.sheet(h("div", { class: "sheet-body" }, h("h2", null, "Menu language"),
      h("p", { class: "muted" }, "Which language the menus and buttons use. The app restarts to apply it."),
      h("div", { class: "list" },
        h("button", { class: "list-btn", onclick: () => choose("") }, t("Automatic: the language of the deck's meanings") + mark("")),
        (Object.keys(UI_LANGUAGES) as UiLang[]).map((l) => h("button", { class: "list-btn", onclick: () => choose(l) }, UI_LANGUAGES[l] + mark(l))),
        isUiLang(app.settings.uiLang) && !isShippedLang(app.settings.uiLang) ? h("button", { class: "list-btn", onclick: () => choose(app.settings.uiLang) }, uiLangName(app.settings.uiLang) + mark(app.settings.uiLang)) : null,
        aiTranslateAvailable() ? h("button", { class: "list-btn", onclick: () => { close(); otherLanguageSheet(); } }, "Other language…") : null,
        isUiLang(app.settings.uiLang) && !isShippedLang(app.settings.uiLang) && sharedStore()
          ? h("button", { class: "list-btn", onclick: async () => { close(); shell.toast(await sharedStore()!.report(sharedId("menu", app.settings.uiLang), "") ? "Thank you, we will look at it." : "Could not send the report."); } }, "Report a bad translation") : null)));
  }

  /** Any other language: the built-in AI translates the menus (switched off until it exists: features.ts). */
  function otherLanguageSheet() {
    const close = shell.sheet(h("div", { class: "sheet-body" }, h("h2", null, "Other language"),
      h("p", { class: "muted" }, "The menus are translated by the AI. It can contain mistakes, and it takes a few minutes the first time."),
      h("div", { class: "list" }, AI_LANGUAGES.filter((l) => !isShippedLang(l.code)).map((l) => h("button", { class: "list-btn", onclick: async () => {
        close();
        const box = h("div", { class: "sheet-body" }, h("h2", null, `${l.native}…`));
        const area = h("div"); box.append(area);
        const stop = shell.sheet(box);
        if (await menusNeedTranslation(l.code)) { const full = await translateMenusWithScreen(l.code, area); if (!full) shell.toast("Some texts could not be translated and stay in English."); }
        stop();
        void app.setUiLanguage(l.code);
      } }, l.native)))));
  }

  function row(title: string, hint: string | null, value: string, onclick: () => void) {
    return h("button", { class: "row link", onclick }, h("span", { class: "row-text" }, h("span", { class: "row-title" }, title), hint && h("span", { class: "row-hint" }, hint)), h("span", { class: "val" }, value + "  ›"));
  }

  function render() {
    back.hidden = view === "main";
    title.textContent = t(view === "main" ? "More" : "Profile");
    clear(body);
    if (view === "main") renderMain(); else renderProfile();
  }

  function renderMain() {
    const d = app.deck;
    const failed = d.words.filter((w) => w.fails > 0 && w.level !== ARCHIVED).length;
    body.append(
      h("div", { class: "group" },
        row("Profile", `${app.settings.user} · ${deckLabel(app.deckId)}${app.level ? " · " + app.level : ""}`, "", () => { view = "profile"; render(); })),

      h("p", { class: "section-title" }, "Cards"),
      h("div", { class: "group" },
        h("div", { class: "row" }, h("button", { class: "btn primary", style: { flex: "1" }, onclick: () => addWordsSheet(shell) }, "Add words")),
        row("All words", "A small list; filter it and tap a word to open its card", String(d.words.length), () => wordListSheet(shell)),
        row("Word lists", "Groups of words to revise, for example for a test", String(allLists(d.words).length), () => listsSheet(shell)),
        row("Archived", "Known cards you put away", String(d.levelCount(ARCHIVED)), () => shell.studyView(() => d.setMode("level4"))),
        row("Failed words", "Missed in a quiz, worst first", String(failed), () => shell.studyView(() => d.setMode("failed"))),
        failed > 0 && row("Clear all failed marks", "Every card goes back to 0 failures. You can undo it right away.", String(failed), async () => {
          if (!(await shell.confirm(t(`Clear the failed marks of ${failed} words?`), "The cards stay; only their failure counters go back to 0.", "Clear", true))) return;
          const undo = d.clearAllFails();
          render();
          if (undo) shell.toast(t("Failed marks cleared"), { label: "Undo", run: () => { undo(); render(); } });
        })),

      h("p", { class: "section-title" }, "Study"),
      h("div", { class: "group" },
        toggleRow(`${languageInfo(app.deckId).translation} first`, `Show the ${languageInfo(app.deckId).translation} side first`, app.settings.englishFirst, (v) => { app.settings.englishFirst = v; app.saveSettings(); }),
        toggleRow("Shuffle when opening", "A new random order of the first category each time the app opens", app.settings.shuffleOnOpen, (v) => { app.settings.shuffleOnOpen = v; app.saveSettings(); }),
        toggleRow("Show extra sentences", "Under a revealed card and in the blank quiz", app.settings.showExamples, (v) => { app.settings.showExamples = v; app.saveSettings(); }),
        app.deckId.startsWith("ko-") && toggleRow("Show romanization", "The Latin letters under Korean words, forms and sentences", app.settings.showRomaji !== false, (v) => { app.settings.showRomaji = v; app.saveSettings(); }),
        app.deckId.startsWith("ja-") && toggleRow("Show romaji", "The Latin letters under Japanese words, forms and sentences", app.settings.showRomaji !== false, (v) => { app.settings.showRomaji = v; app.saveSettings(); }),
        toggleRow("Show grammar tables", "Verbs, nouns, adjectives", app.settings.showGrammar, (v) => { app.settings.showGrammar = v; app.saveSettings(); })),

      h("p", { class: "section-title" }, "Appearance"),
      h("div", { class: "group" },
        h("div", { class: "row" }, (() => {
          const s = seg<Settings["theme"]>([["system", "System"], ["light", "Light"], ["dark", "Dark"], ["dungeon", "Dungeon"], ["parchment", "Parchment"], ["forest", "Forest"], ["comic", "Comic"], ["neon", "Neon"], ["castle", "Castle"], ["candy", "Candy"], ["ornate", "Ornate"], ["arcane", "Arcane"], ["viking", "Viking"]], app.settings.theme, (v) => { app.settings.theme = v; app.saveSettings(); });
          s.classList.add("wrap"); return s;
        })())),

      ...(app.cloud ? [h("p", { class: "section-title" }, "Friends"),
        h("div", { class: "group" }, row("Friends", app.me ? "Add friends and see how they are doing" : "Sign in and choose your name to use friends", "", () => friendsSheet(shell)))] : []),

      h("p", { class: "section-title" }, "Help"),
      h("div", { class: "group" },
        ...(app.deckId.startsWith("ko-") ? [row("Hangul, the Korean alphabet", "Tables of all the letters, with sound", "", () => hangulSheet(shell))] : []),
        ...(app.deckId.startsWith("ja-") ? [row("Hiragana and katakana", "Tables of all the letters, with sound", "", () => kanaSheet(shell))] : []),
        row("How to learn with this app", "Short advice for getting results", "", () => tipsSheet(shell)),
        row("Introduction", "What the app does, in a minute", "", () => introSheet(shell))),

      h("p", { class: "section-title" }, "About"),
      h("div", { class: "group" }, (() => {
        const hint = h("span", { class: "row-hint" }, `v${APP_VERSION}`);
        const btn = h("button", { class: "btn small", type: "button" }, updateReady() ? "Update now" : "Check") as HTMLButtonElement;
        if (updateReady()) hint.textContent = t("A new version is ready");
        btn.onclick = async () => {
          if (updateReady()) { applyUpdate(); return; }
          btn.disabled = true; hint.textContent = t("Checking…");
          const r = await checkForUpdate();
          btn.disabled = false;
          if (r === "ready") { hint.textContent = t("A new version is ready"); btn.textContent = t("Update now"); }
          else hint.textContent = r === "current" ? `${t("You have the latest version")} (v${APP_VERSION})` : r === "offline" ? t("Could not check: no connection") : t("Updates are not available here");
        };
        return h("div", { class: "row" }, h("span", { class: "row-text" }, h("span", { class: "row-title" }, "Check for updates"), hint), btn);
      })()),
      h("p", { class: "muted", style: { fontSize: "13px", padding: "0 4px 8px" } }, "Translations, example sentences and grammar notes are made with AI and can contain mistakes: if something looks wrong, trust a dictionary or a native speaker. The artwork is AI-generated too."),
      h("p", { class: "muted", style: { fontSize: "13px", padding: "0 4px 8px" } }, h("a", { href: "privacy.html", target: "_blank", rel: "noopener" }, "Privacy policy"), " · ", h("a", { href: "terms.html", target: "_blank", rel: "noopener" }, "Terms")),
      h("p", { class: "muted", style: { fontSize: "13px", padding: "0 4px 24px" } }, `WordsNSwords v${APP_VERSION} · ${d.overallTotal} cards · works offline. Add it to your home screen: Android Chrome → menu → Install app; iPhone Safari → Share → Add to Home Screen.`));
  }

  /** Everything that belongs to this name and language: who you are, how you learn, statistics, backup, resets. */
  function renderProfile() {
    const d = app.deck;
    body.append(
      h("p", { class: "section-title" }, "You"),
      h("div", { class: "group" },
        app.cloud && h("div", { class: "row" }, h("span", { style: { flex: "1", overflowWrap: "anywhere" } }, app.session ? `${t("Account")}: ${app.session.email || t("signed in")}` : `${t("Account")}: ${t("not signed in")}`),
          app.session
            ? h("button", { class: "btn small", type: "button", onclick: async () => { if (await shell.confirm("Sign out?", "Your cards and progress stay on this phone, but they are not kept online until you sign in again.", "Sign out")) { await app.signOut(); location.reload(); } } }, "Sign out")
            : h("button", { class: "btn small", type: "button", onclick: () => signInSheet(shell, { title: "Sign in", text: "Sign in so that only you can use your name online.", done: () => render() }) }, "Sign in")),
        app.cloud && app.session && h("div", { class: "row" }, h("span", { class: "muted", style: { flex: "1" } }, "Delete the account and everything stored online"),
          h("button", { class: "btn small danger", type: "button", onclick: () => { void deleteAccountFlow(shell); } }, "Delete account")),
        h("div", { class: "row" }, h("span", { style: { flex: "1" } }, `Name: ${app.settings.user}`),
          !app.profile && h("button", { class: "btn small", type: "button", onclick: async () => { if (await shell.confirm("Change name?", "You go back to the start screen. Your progress for this name stays on this phone.", "Change")) { app.settings.user = ""; app.saveSettings(); await app.pending; location.reload(); } } }, "Change")),
        h("div", { class: "row" }, h("span", { style: { flex: "1" } }, `Language: ${deckLabel(app.deckId)}`),
          app.availableDecks.length > 1 && h("button", { class: "btn small", type: "button", onclick: () => {
            const close = shell.sheet(h("div", { class: "sheet-body" }, h("h2", null, "Language"),
              h("div", { class: "list" }, app.availableDecks.map((d) => h("button", { class: "list-btn", onclick: async () => { close(); if (d === app.deckId) return; app.settings.deck = d; app.saveSettings(); await app.pending; location.reload(); } }, deckLabel(d) + (d === app.deckId ? "  ✓" : ""))))));
          } }, "Change")),
        h("div", { class: "row" }, h("span", { style: { flex: "1" } }, `Level: ${app.level || "not set"}`),
          h("button", { class: "btn small", type: "button", onclick: () => levelSheet(shell, () => render()) }, app.level ? "Change" : "Set")),
        h("div", { class: "row" }, h("span", { style: { flex: "1" } }, `${t("Menu language")}: ${isUiLang(app.settings.uiLang) ? uiLangName(app.settings.uiLang) : `${t("Automatic")} (${uiLangName(uiLang())})`}`),
          h("button", { class: "btn small", type: "button", onclick: menuLanguageSheet }, "Change"))),

      h("p", { class: "section-title" }, "Progress"),
      h("div", { class: "group" },
        row("Statistics", `${d.overallTotal} cards`, "", statsSheet),
        // only for a name that has its own word list in the repository; a name that began with a starter deck has none
        app.inRepo && h("div", { class: "row" }, h("button", { class: "btn", style: { flex: "1" }, onclick: async (e: Event) => {
          const b = e.currentTarget as HTMLButtonElement; b.disabled = true;
          const r = await app.updateWords(); b.disabled = false;
          if (!r.ok) { shell.toast(`No word list for "${app.settings.user}" in the repository (or no connection).`); return; }
          shell.toast(r.added || r.updated ? `Added ${r.added}, updated ${r.updated}. Your progress is kept.` : "Your words are up to date.");
          shell.refreshBadges(); render();
        } }, "Update words from the repository"))),

      h("p", { class: "section-title" }, "Backup"),
      h("div", { class: "group" },
        h("div", { class: "row" }, h("span", { class: "row-text" }, h("span", { class: "row-title" }, "Last backup"), h("span", { class: "row-hint" }, `${app.meta.changes} changes since`)), h("span", { class: "val" }, fmtDate(app.meta.lastBackup))),
        h("div", { class: "row" }, h("button", { class: "btn primary", style: { flex: "1" }, onclick: exportBackup }, "Export backup"), h("button", { class: "btn", style: { flex: "1" }, onclick: () => fileIn.click() }, "Import…"))),
      h("p", { class: "muted", style: { fontSize: "13px", padding: "6px 4px" } }, "Your cards, progress, statistics and dungeon are also kept online whenever you are connected, so a backup file is only an extra copy. Settings stay on this phone. Import also accepts a plain words.json from the desktop app."),

      h("p", { class: "section-title" }, "Danger zone"),
      h("div", { class: "group" },
        h("div", { class: "row" }, h("button", { class: "btn", style: { flex: "1" }, onclick: async () => { if (await shell.confirm("Reset saved progress?", "All levels and fail counts are removed. Your cards stay.", "Reset", true)) { d.resetProgress(); shell.toast("Progress reset."); render(); } } }, "Reset progress")),
        h("div", { class: "row" }, h("button", { class: "btn", style: { flex: "1" }, onclick: async () => { if (await shell.confirm("Start the dungeon over?", "Your adventurer, gear, coins and dungeon progress are deleted. Your cards are not touched.", "Start over", true)) { app.resetGame(); shell.toast("Dungeon reset."); } } }, "Reset dungeon progress")),
        h("div", { class: "row" }, h("button", { class: "btn danger", style: { flex: "1" }, onclick: async () => { if (await shell.confirm("Erase all data?", "Cards, progress, settings and statistics on this device are deleted and the original word list is loaded again. Export a backup first.", "Erase", true)) { await app.pending; await kvClearAll(); location.reload(); } } }, "Erase all data"))));
  }

  const fileIn = h("input", { type: "file", accept: ".json,application/json", hidden: true }) as HTMLInputElement;
  fileIn.addEventListener("change", () => { const f = fileIn.files?.[0]; fileIn.value = ""; if (f) importFile(f); });
  root.append(fileIn);
  render();
  (root as any).render = render;
  return root;
}
