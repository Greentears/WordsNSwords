import { challengeInbox } from "./ui/challenge";
import { Live } from "./core/live";
import { loadLinks } from "./core/friends";
import { duelInvitationSheet } from "./ui/duel";
import { App } from "./state";
import { missingTexts } from "./i18n";
import { requestPersistence } from "./store";
import { artUrl, hasArt } from "./art";
import { h } from "./ui/h";
import { makeSheet, type Shell, type Tab } from "./ui/shell";
import { studyScreen } from "./ui/study";
import { reviewScreen } from "./ui/review";
import { dungeonScreen } from "./ui/dungeon";
import { searchScreen } from "./ui/search";
import { moreScreen } from "./ui/more";
import { welcome } from "./ui/welcome";
import { introSheet } from "./ui/guide";
import { legacyReminder, signInScreen, termsGate } from "./ui/account";
import { userSlug } from "./core/languages";
import { startSplash } from "./ui/splash";
import { t } from "./i18n";
import { startUpdates, onUpdateReady, applyUpdate } from "./pwa/update";

const TABS: [Tab, string, string][] = [["study", "Study", "🗂"], ["review", "Review", "✍️"], ["dungeon", "Dungeon", "⚔️"], ["search", "Search", "🔍"], ["more", "More", "⚙️"]];

async function boot() {
  const root = document.getElementById("app")!;
  let app: App;
  const stopSplash = startSplash(root.querySelector<HTMLElement>(".boot"));
  try { app = await App.load(); stopSplash(); } catch (e) {
    stopSplash();
    root.replaceChildren(h("p", { class: "boot" }, `Could not start: ${(e as Error).message}`));
    return;
  }
  app.applyTheme();
  // accounts (only when the online storage is set up): a new profile needs one; a name from before accounts is asked to sign in later
  if (app.cloud) {
    if (!app.session && !app.settings.user) { await signInScreen(root, app); }
    if (app.session && app.profile && userSlug(app.settings.user) !== app.profile.slug) {
      // this account's name is not the one on this phone (a new phone, or another account): use the account's
      app.settings.user = app.profile.name; app.saveSettings();
      if ((await app.openUser(app.profile.name, false)) !== "ok") app.deck = undefined as never;
    } else if (app.session && !app.profile && app.settings.user) {
      await app.claimOwnName(app.settings.user, false);          // a name from before accounts becomes this account's (tried again at every start until it works)
    }
  }
  if (app.cloud && app.session) {            // the terms: asked once, and again when they change
    const status = await app.termsStatus();
    if (status !== "ok") await termsGate(root, app, status);
  }
  const returning = !!app.deck;                                                        // opened with a name already: not the first start
  if (!app.deck) await new Promise<void>((done) => welcome(root, app, done));   // first start: ask for a name
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => app.applyTheme());
  requestPersistence();

  const screensHost = h("div", { class: "screens" });
  const tabbar = h("nav", { class: "tabbar", "aria-label": "Main" });
  root.replaceChildren(screensHost, tabbar);

  let current: Tab = "study";
  const screens = {} as Record<Tab, HTMLElement>;
  const tabButtons = {} as Record<Tab, HTMLElement>;

  const shell: Shell = {
    app,
    go(tab) {
      const previous = current;
      current = tab;
      if (previous === "dungeon" && tab !== "dungeon") (screens.dungeon as any).pause();
      for (const t of TABS) { screens[t[0]].hidden = t[0] !== tab; tabButtons[t[0]].classList.toggle("on", t[0] === tab); tabButtons[t[0]].setAttribute("aria-current", t[0] === tab ? "page" : "false"); }
      if (tab === "study" && previous !== "study") (screens.study as any).render(); // lists or counters may have changed elsewhere
      if (tab === "more") (screens.more as any).render();
      if (tab === "search") (screens.search as any).render();
      if (tab === "dungeon") (screens.dungeon as any).show();
      if (tab === "study" || tab === "more") shell.fullscreen(false);
      void app.live?.beat();
    },
    toast(msg, action) {
      document.querySelector(".toast")?.remove();
      const t = h("div", { class: "toast", role: "status" }, msg);
      if (action) t.append(h("button", { class: "toast-act", type: "button", onclick: () => { t.remove(); action.run(); } }, action.label));
      document.body.append(t);
      setTimeout(() => t.remove(), action ? 6000 : 2600);
    },
    sheet: makeSheet(document.body),
    confirm(title, text, okLabel, danger = false) {
      return new Promise<boolean>((resolve) => {
        let answered = false;
        const done = (v: boolean) => { if (answered) return; answered = true; close(); resolve(v); };
        const close = shell.sheet(h("div", { class: "sheet-body" }, h("h2", null, title), h("p", { class: "muted" }, text),
          h("div", { class: "btn-row" }, h("button", { class: "btn", onclick: () => done(false) }, "Cancel"), h("button", { class: "btn " + (danger ? "danger" : "primary"), onclick: () => done(true) }, okLabel))),
        { onClose: () => done(false) });
      });
    },
    fullscreen(on) { tabbar.hidden = on; },
    testList(name) {
      shell.go("review");
      (screens.review as any).testList(name);
    },
    studyView(prepare, label = "") {
      prepare();
      shell.go("study");
      (screens.study as any).refresh(label);
    },
    refreshBadges() {
    },
  };

  screens.study = studyScreen(shell);
  screens.review = reviewScreen(shell);
  screens.dungeon = dungeonScreen(shell);
  screens.search = searchScreen(shell);
  screens.more = moreScreen(shell);
  for (const [tab, label, ico] of TABS) {
    screensHost.append(screens[tab]);
    const b = h("button", { class: "tab", type: "button", onclick: () => { if (tab === current && tab === "review") (screens[tab] as any).reset(); shell.go(tab); } },
      hasArt("tabs", tab) ? h("img", { class: `ico ico-img ico-${tab}`, src: artUrl("tabs", tab), alt: "", "aria-hidden": "true", draggable: "false" }) : h("span", { class: "ico", "aria-hidden": "true" }, ico), label);
    tabButtons[tab] = b;
    tabbar.append(b);
  }
  app.listeners.add(() => shell.refreshBadges());
  shell.go("study");
  // the short introduction, once, for a phone that has just been set up (a name that was already there before this existed is not shown it)
  if (!app.settings.introSeen && !(window as any).__skipIntro) { app.settings.introSeen = true; app.saveSettings(); if (!returning) introSheet(shell); }
  setTimeout(() => void legacyReminder(shell), 1500);
  shell.refreshBadges();
  // words added on this name's other devices arrive, and words added here while offline leave
  void app.syncCloud().then(() => shell.refreshBadges());
  addEventListener("online", () => void app.syncCloud().then(() => shell.refreshBadges()));
  // leaving the app: send the progress of this session right away
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden" && app.settings.user) void app.syncCloud();
    if (document.visibilityState === "visible") { void app.touchPresence(); void app.live?.beat(true); void app.live?.pollInbox(); }
  });
  // friends see "last seen": once at the start, and while the app is used, at most every 5 minutes
  void app.touchPresence(true);
  // live presence for friends (who is online and what they do) and tower duel invitations; only with a Realtime Database in the config
  const live = new Live({
    cloud: () => app.cloud,
    me: () => (app.me ? { uid: app.me.uid, name: app.me.name } : null),
    hidden: () => !!app.settings.friendsHidden,
    visible: () => document.visibilityState === "visible",
    activity: () => {
      if (current === "study") return { on: "study" };
      if (current === "review") return { on: "review" };
      if (current === "dungeon") { const g = app.game; return g.dungeon?.key === "tower" && g.battle ? { on: "tower", f: (g.progress.tower?.room ?? 0) + 1 } : { on: "dungeon" }; }
      return { on: "other" };
    },
    friendUids: async () => { const m = app.me; if (!m || !app.cloud) return null; const l = await loadLinks(app.cloud, m); return l ? l.friends.map((f) => f.uid) : null; },
  });
  app.live = live;
  live.onInvite = (inv) => duelInvitationSheet(shell, inv);
  live.start();
  // a friend's challenge waits on the next open
  setTimeout(() => void challengeInbox(shell), 4000);
  document.addEventListener("pointerdown", () => void app.touchPresence(), { passive: true });

  // Keep the layout above the on-screen keyboard (iOS does not resize the page for it).
  const vv = window.visualViewport;
  if (vv) {
    let tallest = vv.height;   // the page height with no keyboard
    const fit = () => {
      document.documentElement.style.setProperty("--vh", `${vv.height}px`); if (vv.offsetTop) window.scrollTo(0, 0);
      tallest = Math.max(tallest, vv.height);
      // a keyboard (or a very short window) leaves little room: screens may switch to a compact layout (class "kb")
      document.documentElement.classList.toggle("kb", vv.height < tallest * 0.75 || vv.height < 540);
    };
    vv.addEventListener("resize", fit); vv.addEventListener("scroll", fit); fit();
  }

  (window as any).__app = app; // handy for tests and debugging
  (window as any).__missing = missingTexts;
  startUpdates();
  onUpdateReady(() => {
    // never reload by itself: someone may be in the middle of a quiz or typing a card
    shell.toast(t("A new version is ready"), { label: t("Update"), run: applyUpdate });
  });
}

boot();
