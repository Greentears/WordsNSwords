// App state: the open name and deck, settings, stats, hero and dungeon save. Everything is saved through store.ts.
// Pieces: core/derive.ts (tables for the screens), core/ops.ts (deleted / edited cards), core/progress.ts (progress
// that follows the name), sync.ts + core/cloud.ts (online copy), repo.ts (what the site delivers).
import { fold } from "./core/text";
import { ARCHIVED, FlashcardDeck, orderedCategories, parseWords, wordToJson } from "./core/deck";
import { updateSession, type Stats } from "./core/stats";
import { isLevel } from "./core/prompt";
import { ensureDict, isShippedLang, isUiLang, langOfBrowser, langOfDeck, setDictCache, setUiLang, uiLang, type UiLang } from "./i18n";
import { counters, newerDungeon, sameDungeon, subCounters, sumOthers, type Counters } from "./core/extras";
import type { LvAdjective, LvNoun, LvVerb, FrAdjective, FrNoun, FrVerb, Adjective, Example, Noun, SentenceItem, Verb } from "./core/tables";
import { GameManager, type Repository } from "./dungeon";
import { kvDelete, kvGet, kvSet } from "./store";
import { isHeroGender, type HeroGender } from "./art";
import { mergeWords } from "./core/backup";
import { applyOps, cleanOps, compactOps, deletedWords, sameOps, unionOps, type EditField, type Op } from "./core/ops";
import { docId, loadConfig, loadManifest, unionAdditions, type SyncData } from "./core/cloud";
import { ProgressTracker } from "./core/progress";
import { deriveTables, withAdditions } from "./core/derive";
import { DEFAULT_DECK, languageInfo, userSlug, isTestName } from "./core/languages";
import { checkAndMerge, emptyDeck, reviewAnswer, languageOf, textKeys, type Counts, type DeckData, type Json } from "./core/newwords";
import { decksOf, loadRepoTables, repoCards, seedCards, templateDecks } from "./repo";
import { CloudSync, type SyncHost } from "./sync";
import { AuthError, cleanSession, deleteAuthAccount, isFresh, refreshSession, signInEmail, signInGoogle, signUpEmail, type Session } from "./core/auth";
import type { Live } from "./core/live";
import { publishCard, type Card, type Me } from "./core/friends";
import { isRudeName } from "./core/namefilter";
import { TERMS_VERSION, loadConsent, saveConsent, sameVersion, type LocalConsent } from "./core/terms";
import { claimName, deleteAccountData, getProfile, type ClaimResult, type Profile } from "./core/account";
import { setCloudAuth, type CloudConfig } from "./core/cloud";
import { cloudSharedStore, setSharedStore } from "./core/shared";
import { cleanPending, flushReports, makeReport, sendReport, PENDING_MAX, type PendingReport, type ReportKind } from "./core/reports";
import { setRomajiShown } from "./core/romaji";
import { lookupWord, type DictCache, type DictEntry, type Lookup } from "./core/dictionary";

// menus the built-in AI translated into other languages are kept on the phone (ui/uitranslate.ts)
setDictCache({ load: async (lang) => { const k = await kvGet<{ dict: Record<string, string>; name: string }>(`ui-dict:${lang}`); return k?.dict ? { dict: k.dict, name: k.name } : undefined; } });
const RTL = new Set(["ar", "he", "fa"]);

export interface Settings { theme: "system" | "light" | "dark" | "dungeon" | "parchment" | "forest" | "comic" | "neon" | "castle" | "candy" | "ornate" | "arcane" | "viking"; englishFirst: boolean; showExamples: boolean; showGrammar: boolean; user: string; deck: string; uiLang: UiLang | ""; categoryOrder: string[]; shuffleOnOpen: boolean; introSeen: boolean; audioMode: "off" | "listen" | "auto"; slowSpeech: boolean; friendsHidden: boolean; showRomaji: boolean }
export const DEFAULT_SETTINGS: Settings = { theme: "system", englishFirst: false, showExamples: true, showGrammar: true, user: "", deck: "", uiLang: "", categoryOrder: [], shuffleOnOpen: true, introSeen: false, audioMode: "off", slowSpeech: false, friendsHidden: false, showRomaji: true };
/** listScores: per word list (its folded name) the last test: [right, asked, time]. */
export interface Meta { lastBackup: number | null; changes: number; listScores?: Record<string, [number, number, number]> }


/** The dungeon asks questions about the player's words: with fewer cards than this it stays closed. */
export const DUNGEON_MIN_WORDS = 20;

export class App {
  deck!: FlashcardDeck;
  settings: Settings = { ...DEFAULT_SETTINGS };
  stats: Stats = {};
  meta: Meta = { lastBackup: null, changes: 0 };
  conj: Record<string, Verb[]> = {};
  decl: Record<string, Noun[]> = {};
  adj: Record<string, Adjective[]> = {};
  /** French decks: tenses / nouns / adjectives in their own shape. */
  frConj: Record<string, FrVerb[]> = {};
  frDecl: Record<string, FrNoun[]> = {};
  frAdj: Record<string, FrAdjective[]> = {};
  lvConj: Record<string, LvVerb[]> = {};
  lvDecl: Record<string, LvNoun[]> = {};
  lvAdj: Record<string, LvAdjective[]> = {};
  examples: Record<string, Example[]> = {};
  sentences: SentenceItem[] = [];
  forms: Record<string, string[]> = {};
  /** Resolves when the last write has reached storage (used by tests). */
  pending: Promise<void> = Promise.resolve();
  listeners = new Set<() => void>();
  deckId = DEFAULT_DECK;
  /** The decks (languages) this name has in the repository. */
  availableDecks: string[] = [DEFAULT_DECK];
  userSlug = "";
  /** The online storage (null: not set up, so no accounts either). */
  cloud: CloudConfig | null = null;
  /** Who is signed in on this phone, and the one name that account has. */
  session: Session | null = null;
  profile: Profile | null = null;
  /** Folder (on the site) the word tables come from. */
  source = "";
  /** True when the repository has a word list of its own for this name and language (not just the starter deck). */
  inRepo = false;
  /** Which hero (female/male) this name chose the first time in the dungeon; final. */
  hero: HeroGender | null = null;
  /** The dungeon save (same schema as the desktop dungeon_progress.json); stays on this phone. */
  /** Your level (A1 … C2) for this name and language, "" when not set. It only shapes the prompts for new words. */
  level = "";
  dungeonSave: unknown = null;
  /** When the dungeon save last changed on this phone (0 = never), for the online sync. */
  private dungeonT = 0;
  /** The statistics of the other devices, as last received; what this phone added itself is the total minus this. */
  private statsOthers: Counters = counters({});
  /** Names this phone in the online statistics. */
  private deviceId = "";
  /** Answers added with "Add words" on this phone (checked and merged); replayed over the repo tables. */
  additions: Json[] = [];
  /** Cards deleted or edited on a phone (see core/ops.ts); replayed over the repository cards and over the online copy. */
  ops: Op[] = [];
  /** When each card's level / fails last changed on this phone (for the progress sync). */
  private tracker = new ProgressTracker([]);
  /** The tables exactly as the site delivers them (without the additions). */
  private repoTables: DeckData = emptyDeck();
  private gameInstance: GameManager | null = null;
  private dungeonRepo: Repository = {
    load: () => this.dungeonSave,
    save: (state) => { const copy = JSON.parse(JSON.stringify(state)); this.dungeonSave = copy; this.stampDungeon(copy); this.sync.later(); },
  };

  /** The Vocabulary Dungeon game. It only reads the cards; it never changes a level or a fail count. */
  get game(): GameManager {
    if (!this.gameInstance) {
      this.gameInstance = new GameManager(this.deck, this.examples, this.dungeonRepo, Math.random);
      if (this.settings.user.trim()) this.gameInstance.player.name = this.settings.user.trim();   // the hero has your name
      this.gameInstance.language = languageInfo(this.deckId).name;
    }
    return this.gameInstance;
  }

  /** Throw the running game away and start from `save` (null = a brand new adventurer). */
  resetGame(save: unknown = null): void {
    this.dungeonSave = save;
    this.gameInstance = null;
    this.stampDungeon(save);
    this.sync.later();
  }

  private stampDungeon(save: unknown): void {
    this.dungeonT = Date.now();
    const t = this.dungeonT;
    this.chain(async () => { await kvSet(this.ns("dungeon"), save); await kvSet(this.ns("dungeonT"), t); });
  }

  /** Storage key for the current name and language (each language has its own cards, progress and hero). */
  /** The first choice stays: a hero can't be changed afterwards. */
  chooseHero(gender: HeroGender): void {
    if (this.hero) return;
    this.hero = gender;
    const key = `u/${this.userSlug}/hero`;
    this.chain(() => kvSet(key, gender));
    this.emit();
  }

  ns(key: string): string { return `u/${this.userSlug}/${this.deckId}/${key}`; }

  static async load(): Promise<App> {
    const app = new App();
    app.settings = { ...DEFAULT_SETTINGS, ...((await kvGet<Partial<Settings>>("settings")) ?? {}) };
    setRomajiShown(app.settings.showRomaji !== false);
    await app.prepareUiLang(app.settings.deck);
    app.applyUiLang(app.settings.deck);
    app.cloud = await loadConfig();
    setSharedStore(app.cloud ? cloudSharedStore(app.cloud) : null);
    if (app.cloud) await app.resumeSession();
    if (app.settings.user.trim()) await app.openUser(app.settings.user, false);
    await app.prepareUiLang();
    app.applyUiLang();
    return app;
  }

  // ---- accounts -----------------------------------------------------------------------------------------------

  /** The signed-in account of this phone from its storage; the name of the account from the cache (and from online when it can be reached). */
  async resumeSession(): Promise<void> {
    const s = cleanSession(await kvGet<unknown>("auth"));
    if (!s) return;
    this.session = s; this.installAuth();
    this.profile = (await kvGet<Profile>(`profile/${s.uid}`)) ?? null;
    if (!this.profile) await this.loadProfile();
  }

  private installAuth(): void {
    const s = this.session;
    setCloudAuth(s ? { uid: s.uid, token: () => this.token() } : null);
  }

  /** A valid id token, renewed when it is about to expire; null when there is none (signed out, or it could not be renewed). */
  private async token(): Promise<string | null> {
    const s = this.session;
    if (!s || !this.cloud) return null;
    if (isFresh(s)) return s.idToken;
    try { const n = await refreshSession(this.cloud, s); this.session = n; await kvSet("auth", n); return n.idToken; } catch { return null; }
  }

  private async setSession(s: Session | null): Promise<void> {
    this.session = s; this.profile = null;
    if (s) await kvSet("auth", s); else await kvDelete("auth");
    this.installAuth();
  }

  /** Sign in (or create the account). Throws AuthError. */
  async signIn(how: { email: string; password: string; create?: boolean } | { googleToken: string }): Promise<void> {
    if (!this.cloud) throw new AuthError("other", "no online storage");
    const s = "googleToken" in how ? await signInGoogle(this.cloud, how.googleToken, location.origin)
      : how.create ? await signUpEmail(this.cloud, how.email, how.password) : await signInEmail(this.cloud, how.email, how.password);
    await this.setSession(s);
    await this.loadProfile();
  }

  /** The name of the signed-in account ("error": could not be reached; the cached name stays). */
  async loadProfile(): Promise<"found" | "none" | "error"> {
    if (!this.cloud || !this.session) return "none";
    const p = await getProfile(this.cloud, this.session.uid);
    if (p === "error") return this.profile ? "found" : "error";
    if (!p) return "none";
    this.profile = p;
    await kvSet(`profile/${this.session.uid}`, p);
    return "found";
  }

  /** Make `name` the name of the signed-in account (an existing name gets its online documents stamped). */
  async claimOwnName(name: string, checkRude = true): Promise<ClaimResult | "rude"> {
    const slug = userSlug(name);
    if (!this.cloud || !this.session || !slug) return "error";
    if (checkRude && isRudeName(name)) return "rude";   // a new name is shown to friends: no rude or hateful names
    const r = await claimName(this.cloud, this.session.uid, name.trim(), slug, await templateDecks());
    if (r === "ok") { this.profile = { slug, name: name.trim() }; await kvSet(`profile/${this.session.uid}`, this.profile); }
    return r;
  }

  /** Who I am for the friends feature: the signed-in account with its one name (null when there is none, or no way to reach the cloud). */
  get me(): Me | null { return this.cloud && this.session && this.profile ? { uid: this.session.uid, slug: this.profile.slug, name: this.profile.name } : null; }
  /** What my friends see: the level, the hero and its companion, what I learn and when I was last here (empty when I appear offline). */
  myCard(now: number = Date.now()): Card | null {
    const me = this.me;
    if (!me) return null;
    const g = this.game, worn = g.inventory.equipped;
    return { name: me.name, level: g.player.level, title: g.title, hero: this.hero === "f" ? "f" : this.hero === "m" ? "m" : "", weapon: !!worn.weapon, armor: !!worn.armor,
      pet: worn.companion ?? "", learning: this.deckId, lvl: this.level, seen: this.settings.friendsHidden ? "" : new Date(now).toISOString() };
  }
  /** Live presence and duel invitations (set up by main.ts; null when the config has no Realtime Database). */
  live: Live | null = null;
  private lastPresence = 0;
  /** Let friends see an up-to-date card. At most once in 5 minutes unless `force` (the visit itself is what "last seen" says). */
  async touchPresence(force = false): Promise<void> {
    const now = Date.now();
    if (!this.cloud || !this.me || (!force && now - this.lastPresence < 5 * 60000)) return;
    const card = this.myCard(now);
    if (!card) return;
    this.lastPresence = now;
    if (!(await publishCard(this.cloud, this.me.uid, card))) this.lastPresence = 0;   // try again at the next touch
  }

  /**
   * Delete the account: everything it has online (words, progress, dungeon, the name, the profile), then the sign-in account.
   * "login-again": the sign-in is too old for Firebase (sign in again first). What is on this phone stays on this phone.
   */
  async deleteAccount(): Promise<"ok" | "error" | "login-again"> {
    const s = this.session;
    if (!this.cloud || !s) return "error";
    await this.pending;
    if (!(await deleteAccountData(this.cloud, s.uid, this.profile, await templateDecks()))) return "error";
    try {
      const token = await this.token();
      if (!token) return "error";
      await deleteAuthAccount(this.cloud, token);
    } catch (e) { return e instanceof AuthError && e.code === "login-again" ? "login-again" : "error"; }
    await kvDelete(`profile/${s.uid}`);
    await kvDelete(`terms/${s.uid}`);
    await this.setSession(null);
    this.settings.user = ""; this.saveSettings();
    return "ok";
  }

  /** "ok": the current terms were accepted; "new": never accepted; "changed": an older version was accepted (the phone's record, else the online one). */
  async termsStatus(): Promise<"ok" | "new" | "changed"> {
    if (!this.cloud || !this.session) return "ok";
    const uid = this.session.uid;
    const local = await kvGet<LocalConsent>(`terms/${uid}`);
    if (sameVersion(local)) { if (!local!.synced) void this.syncConsent(); return "ok"; }
    const online = await loadConsent(this.cloud, uid);
    if (online && online !== "error") {
      if (sameVersion(online)) { await kvSet(`terms/${uid}`, { ...online, synced: true }); return "ok"; }
      if (online.version) return "changed";
    }
    return local?.version ? "changed" : "new";
  }

  /** The player accepted the current terms and privacy policy: kept on the phone at once, online as soon as it can be sent. */
  async acceptTerms(): Promise<void> {
    if (!this.session) return;
    await kvSet(`terms/${this.session.uid}`, { version: TERMS_VERSION, at: new Date().toISOString(), synced: false } satisfies LocalConsent);
    await this.syncConsent();
  }

  /** Send the phone's record to the online storage when that has not worked yet (tried again at every start). */
  async syncConsent(): Promise<void> {
    if (!this.cloud || !this.session) return;
    const uid = this.session.uid, local = await kvGet<LocalConsent>(`terms/${uid}`);
    if (!local || local.synced) return;
    if (await saveConsent(this.cloud, uid, { version: local.version, at: local.at })) await kvSet(`terms/${uid}`, { ...local, synced: true });
  }

  async signOut(): Promise<void> {
    await this.pending;
    await this.setSession(null);
  }

  /** The menu language: the one chosen in More, else the language the meanings of the deck are written in, else the phone's. */
  uiLangFor(deck: string = this.deckId): UiLang {
    const chosen = this.settings.uiLang;
    return isUiLang(chosen) ? chosen : deck ? langOfDeck(deck) : langOfBrowser();
  }
  /** Load the translations of the menu language (a download the first time, then the copy kept on the phone). */
  async prepareUiLang(deck: string = this.deckId): Promise<void> {
    // a language the menus were translated into by the AI earlier is kept on the phone: look for it before choosing
    for (const code of [this.settings.uiLang, deck.split("-")[1], navigator.language.slice(0, 2).toLowerCase()]) if (code && !isShippedLang(code)) await ensureDict(code);
    await ensureDict(this.uiLangFor(deck));
  }
  applyUiLang(deck: string = this.deckId): void {
    setUiLang(this.uiLangFor(deck));
    if (typeof document !== "undefined") { document.documentElement.lang = uiLang(); document.documentElement.dir = RTL.has(uiLang()) ? "rtl" : "ltr"; }
  }

  /** Change the menu language ("" = automatic); the app restarts to show it. */
  async setUiLanguage(choice: UiLang | ""): Promise<void> {
    this.settings.uiLang = choice;
    this.saveSettings();
    await this.pending;
    location.reload();
  }

  private async loadTables(base: string): Promise<void> {
    this.repoTables = await loadRepoTables(base, this.deckId);
    this.applyTables();
  }

  private saveAdditions(): void {
    const adds = JSON.parse(JSON.stringify(this.additions));
    this.chain(async () => { await kvSet(this.ns("additions"), adds); });
  }

  private saveOps(): void {
    const ops = JSON.parse(JSON.stringify(this.ops));
    this.chain(async () => { await kvSet(this.ns("ops"), ops); });
  }

  /** The online copy (see sync.ts). */
  readonly sync = new CloudSync(this);
  get cloudStatus() { return this.sync.status; }
  syncCloud(): Promise<void> { return this.sync.run().then(() => this.flushReports()); }

  // ---- reports of mistakes and the shared dictionary -------------------------------------------------------------

  /**
   * Report that card `id` looks wrong. "sent": it is online; "queued": no connection, it is sent with the next sync;
   * "mail": nobody is signed in (the screen offers an e-mail instead; the report is returned for that).
   */
  async reportCard(id: number, what: ReportKind, note: string, version: string): Promise<{ result: "sent" | "queued" } | { result: "mail"; report: ReturnType<typeof makeReport> }> {
    const w = this.deck.words[id];
    const r = makeReport(this.session?.uid ?? "", this.deckId, w, what, note, version);
    if (!this.cloud || !this.session) return { result: "mail", report: r };
    if (await sendReport(this.cloud, r)) return { result: "sent" };
    const pending = cleanPending(await kvGet<unknown>("reports"));
    await kvSet("reports", [...pending, r].slice(-PENDING_MAX));
    return { result: "queued" };
  }

  /** Send the reports that were waiting for a connection. */
  async flushReports(): Promise<void> {
    if (!this.cloud || !this.session) return;
    const pending = cleanPending(await kvGet<unknown>("reports")).filter((r) => r.uid === this.session?.uid);
    if (!pending.length) return;
    const left: PendingReport[] = await flushReports(this.cloud, pending);
    await kvSet("reports", left);
  }

  /** The shared dictionary: this phone's copy first, then online. See core/dictionary.ts. */
  lookupInDictionary(word: string, refresh = false): Promise<Lookup | null | "error"> {
    const cache: DictCache = { get: (id) => kvGet<DictEntry>(`dict/${id}`), set: (id, e) => kvSet(`dict/${id}`, e) };
    return lookupWord(this.cloud, this.deckId, word, cache, fetch, refresh);
  }

  /** SyncHost: what this phone has right now. */
  snapshot(): SyncData {
    return {
      additions: this.additions, ops: this.ops, progress: this.tracker.snapshot(this.deck.words),
      stats: { [this.deviceId]: subCounters(counters(this.stats), this.statsOthers) },
      dungeon: this.dungeonT ? { t: this.dungeonT, hero: this.hero, save: this.dungeonSave } : null,
    };
  }

  /** SyncHost: take what came from online and put it together with what is here (this phone may have changed meanwhile). */
  adopt(data: SyncData): void {
    const progressChanged = this.tracker.merge(this.deck.words, data.progress);
    const additions = unionAdditions(data.additions, this.additions);
    const ops = compactOps(unionOps(this.ops, data.ops));
    if (additions.length !== this.additions.length || !sameOps(ops, this.ops)) this.adoptAdditions(additions, ops);
    else if (progressChanged) this.saveWords();
    this.saveStamps();
    this.adoptExtras(data);
    this.emit();
  }

  /** Statistics of the other devices are added to ours; a newer dungeon save (and the hero) replaces ours. */
  private adoptExtras(data: SyncData): void {
    const others = sumOthers(data.stats, this.deviceId);
    const mine = subCounters(counters(this.stats), this.statsOthers);
    const total = { ...this.stats, ...{ sessions: mine.sessions + others.sessions, cards_reviewed: mine.cards_reviewed + others.cards_reviewed, known: mine.known + others.known, unknown: mine.unknown + others.unknown } };
    this.statsOthers = others;
    this.stats = total;
    const s = { ...total }, o = { ...others };
    this.chain(async () => { await kvSet(this.ns("stats"), s); await kvSet(this.ns("statsOthers"), o); });
    const local = this.dungeonT ? { t: this.dungeonT, hero: this.hero, save: this.dungeonSave } : null;
    const win = newerDungeon(local, data.dungeon);
    if (data.dungeon && win === data.dungeon && !sameDungeon(local, data.dungeon)) {
      this.dungeonT = data.dungeon.t;
      this.dungeonSave = data.dungeon.save;
      this.gameInstance = null;
      const save = this.dungeonSave, t = this.dungeonT;
      this.chain(async () => { await kvSet(this.ns("dungeon"), save); await kvSet(this.ns("dungeonT"), t); });
    }
    if (!this.hero && (data.dungeon?.hero === "f" || data.dungeon?.hero === "m")) {
      this.hero = data.dungeon.hero;
      const key = `u/${this.userSlug}/hero`, h = this.hero;
      this.chain(() => kvSet(key, h));
    }
  }

  /** Use this list of additions and deletions: cards and tables that are new on this phone are added. */
  private adoptAdditions(list: Json[], ops: Op[] = this.ops): void {
    const t = withAdditions(this.repoTables, this.deck.words.map((w) => wordToJson(w)), list, this.deckId);
    const have = new Set(this.deck.words.map((w) => w.word));
    const fresh = t.words.filter((w) => !have.has(w.word as string));
    this.additions = list;
    this.saveAdditions();
    if (!sameOps(ops, this.ops) || ops.length !== this.ops.length) { this.ops = ops; this.saveOps(); }
    this.applyTables();
    this.replaceWords(applyOps([...this.deck.words, ...(fresh.length ? parseWords(fresh) : [])], this.ops));
  }

  /** Repo tables + the additions made on this phone, for the screens. */
  private applyTables(): void {
    Object.assign(this, deriveTables(this.repoTables, this.additions, this.ops, this.deckId));
    this.gameInstance = null;
  }

  /** Check an AI answer and, if it is fine, add the new cards and tables on this phone. */
  async addWords(text: string): Promise<{ errors: string[] } | { errors: []; counts: Counts }> {
    const cards = this.deck.words.map((w) => wordToJson(w));
    const t = withAdditions(this.repoTables, cards, this.additions, this.deckId);
    const r = checkAndMerge({ ...t, words: cards }, text, languageOf(this.deckId), textKeys(this.deckId));
    if (r.errors.length || !r.data || !r.counts) return { errors: r.errors };
    const have = new Set(this.deck.words.map((w) => w.word));
    const freshJson = r.deck!.words.filter((w) => !have.has(w.word as string));
    const fresh = freshJson.length ? parseWords(freshJson) : [];
    this.additions = [...this.additions, r.data];
    this.saveAdditions();
    // a card that was deleted and is added again comes back for good
    const gone = deletedWords(this.ops);
    const back = fresh.filter((w) => gone.has(w.word));
    if (back.length) { this.ops = [...this.ops, ...back.map((w): Op => ({ t: Date.now(), op: "restore", word: w.word }))]; this.saveOps(); }
    this.applyTables();
    this.replaceWords([...this.deck.words, ...fresh]);
    this.sync.later(2_000);
    return { errors: [], counts: r.counts };
  }

  /** Check an AI answer without adding it (the review list); see core/newwords reviewAnswer. */
  reviewWords(text: string) { return reviewAnswer(this.deck.words.map((w) => w.word), text, languageOf(this.deckId), textKeys(this.deckId)); }

  /** The languages that have a starter deck (users/_template/<deck>), for a name the repository doesn't know. */
  templateDecks(): Promise<string[]> { return templateDecks(); }

  /** The languages this name already has online (its words live there, not in the repository): the ones to start from. */
  async onlineDecks(name: string): Promise<string[]> {
    const slug = userSlug(name);
    const config = slug ? await loadConfig() : null;
    if (!slug || !config) return [];
    const found: string[] = [];
    for (const d of await templateDecks()) {
      const m = await loadManifest(config, docId(slug, d));
      if (m && (m.parts.length || m.legacy.length || m.ops.length || m.dungeon)) found.push(d);
    }
    return found;
  }

  /**
   * Load this name's cards and progress. "missing": the repo has no folder for this name (call again with
   * useStarter to begin with the starter deck); "offline": nothing stored yet and the site could not be reached;
   * "choose": the name has several languages and none was picked.
   */
  /** `empty`: a deck with no cards yet (the AI writes its words, see core/aidecks.ts) instead of a starter deck from the site. */
  async openUser(name: string, useStarter: boolean, deck?: string, startLevel = "", empty = false): Promise<"ok" | "missing" | "offline" | "choose"> {
    const slug = userSlug(name);
    if (!slug) return "missing";
    this.userSlug = slug;
    const listed = await decksOf(slug);
    if (listed) {
      this.availableDecks = listed;
      const wanted = deck ?? this.settings.deck;
      if (listed.includes(wanted)) this.deckId = wanted;
      else if (listed.length === 1) this.deckId = listed[0];
      else return "choose";
    } else {
      this.deckId = deck || this.settings.deck || DEFAULT_DECK;
      this.availableDecks = isTestName(slug) ? await templateDecks() : [this.deckId];   // the test name can switch between every language
    }
    this.inRepo = !!listed && listed.includes(this.deckId);
    this.settings.deck = this.deckId;
    let stored = await kvGet<Record<string, unknown>[]>(this.ns("words"));
    let base = (await kvGet<string>(this.ns("source"))) ?? `users/${slug}/${this.deckId}`;
    if (!stored && empty) {
      stored = [];
      await kvSet(this.ns("words"), stored);
      await kvSet(this.ns("source"), base);
    } else if (!stored) {
      const seed = await seedCards(slug, this.deckId, useStarter, startLevel);
      if (typeof seed === "string") return seed;
      stored = seed.cards; base = seed.base;
      await kvSet(this.ns("words"), stored);
      await kvSet(this.ns("source"), base);
    }
    this.source = base;
    this.deck = new FlashcardDeck(stored.length ? parseWords(stored) : []);   // an empty list only while the AI is writing the deck
    this.deck.onSave = (words) => this.saveWords(words);
    this.stats = (await kvGet<Stats>(this.ns("stats"))) ?? {};
    this.meta = { ...this.meta, ...((await kvGet<Meta>(this.ns("meta"))) ?? {}) };
    this.dungeonSave = (await kvGet<unknown>(this.ns("dungeon"))) ?? null;
    const level = await kvGet<unknown>(this.ns("level"));
    this.level = isLevel(level) ? level : "";
    this.dungeonT = (await kvGet<number>(this.ns("dungeonT"))) ?? (this.dungeonSave ? 1 : 0);
    this.statsOthers = counters(await kvGet<unknown>(this.ns("statsOthers")));
    let device = await kvGet<string>("device");
    if (!device) { device = "p" + Math.random().toString(36).slice(2, 10); await kvSet("device", device); }
    this.deviceId = device;
    const hero = await kvGet<unknown>(`u/${slug}/hero`);
    this.hero = isHeroGender(hero) ? hero : null;
    this.additions = (await kvGet<Json[]>(this.ns("additions"))) ?? [];
    this.ops = cleanOps(await kvGet<unknown>(this.ns("ops")));
    const stamps = (await kvGet<Record<string, number>>(this.ns("pt"))) ?? {};
    this.tracker = new ProgressTracker(this.deck.words, stamps);
    await this.loadTables(base);
    this.deck.savedOrders = cleanOrders(await kvGet<unknown>(this.ns("orders")));
    this.deck.onOrders = (o) => { const copy = JSON.parse(JSON.stringify(o)); this.chain(() => kvSet(this.ns("orders"), copy)); };
    this.startStudy();
    return "ok";
  }

  /** On opening: the first category (in the learner's order) that has cards, shuffled unless that is switched off. */
  startStudy(): void {
    const d = this.deck;
    const count = (m: string) => m === "lists" ? 0 : m === "all" ? d.activeCount : m === "new" ? d.newCount : m === "failed" ? d.words.filter((w) => w.fails > 0 && w.level !== ARCHIVED).length : d.levelCount(Number(m.slice(5)));
    const first = orderedCategories(this.settings.categoryOrder).find((m): m is Exclude<typeof m, "lists"> => m !== "lists" && count(m) > 0) ?? "all";
    d.setMode(first);
    if (this.settings.shuffleOnOpen && first !== "failed") d.shuffle();   // a new shuffle at every opening
  }

  /** Fetch the cards of this name from the repo and add / update them; levels and fails are kept. */
  async updateWords(): Promise<{ ok: false } | { ok: true; added: number; updated: number; unchanged: number }> {
    const base = `users/${this.userSlug}/${this.deckId}`;
    const incoming = await repoCards(base);
    if (!incoming) return { ok: false };
    const r = mergeWords(this.deck.words, incoming, "keep");
    this.replaceWords(applyOps(r.words, this.ops));
    this.source = base;
    this.chain(() => kvSet(this.ns("source"), base));
    await this.loadTables(base);
    return { ok: true, added: r.added, updated: r.updated, unchanged: r.unchanged };
  }

  private chain(fn: () => Promise<void>) { this.pending = this.pending.then(fn, fn); }

  private saveStamps(): void {
    const stamps = { ...this.tracker.stamps };
    this.chain(() => kvSet(this.ns("pt"), stamps));
  }

  saveWords(words = this.deck.words): void {
    if (this.tracker.update(words)) { this.saveStamps(); this.sync.later(); }
    this.meta.changes++;
    const data = words.map(wordToJson);
    const meta = { ...this.meta };
    this.chain(async () => { await kvSet(this.ns("words"), data); await kvSet(this.ns("meta"), meta); });
    this.emit();
  }

  saveSettings(): void { setRomajiShown(this.settings.showRomaji !== false); const s = { ...this.settings }; this.chain(() => kvSet("settings", s)); this.applyTheme(); this.emit(); }
  /** Remember the result of the last "Test me" of a word list. */
  recordListScore(name: string, score: number, total: number): void {
    this.meta.listScores = { ...(this.meta.listScores ?? {}), [fold(name)]: [score, total, Date.now()] };
    this.saveMeta();
  }
  listScore(name: string): [number, number, number] | null { return this.meta.listScores?.[fold(name)] ?? null; }

  saveMeta(): void { const m = { ...this.meta }; this.chain(() => kvSet(this.ns("meta"), m)); this.emit(); }

  recordSession(total: number, known: number, unknown: number): void {
    this.stats = updateSession(this.stats, total, known, unknown);
    const s = { ...this.stats };
    this.chain(() => kvSet(this.ns("stats"), s));
    this.sync.later();
  }

  setStats(stats: Stats) { this.stats = stats; const s = { ...stats }; this.chain(() => kvSet(this.ns("stats"), s)); this.sync.later(); }

  applyTheme(): void {
    const t = this.settings.theme;
    if (t === "system") document.documentElement.removeAttribute("data-theme");
    else document.documentElement.setAttribute("data-theme", t);
    const bar: Record<string, string> = { dark: "#15171c", light: "#f6f4ef", dungeon: "#14121f", parchment: "#efe3c8", forest: "#0f1a14", comic: "#fff4c2", neon: "#07060d", castle: "#2a2a2e", candy: "#fff0f6", ornate: "#140d12", arcane: "#0a1022", viking: "#15120f" };
    const colour = t === "system" ? (matchMedia("(prefers-color-scheme: dark)").matches ? bar.dark : bar.light) : bar[t] ?? bar.light;
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", colour);
  }

  setLevel(level: string): void {
    this.level = isLevel(level) ? level : "";
    const l = this.level;
    this.chain(() => kvSet(this.ns("level"), l));
    this.emit();
  }

  /** The dungeon asks questions about the player's words: with fewer than this many it stays closed. */
  /** How many more words the dungeon needs before it opens (0: it is open). */
  get dungeonWordsMissing(): number { return Math.max(0, DUNGEON_MIN_WORDS - this.deck.words.length); }


  emit() { this.listeners.forEach((f) => f()); }

  /** What a backup keeps besides the cards (see core/backup.ts). */
  backupExtras(): { deck: string; hero: string | null; additions: Json[]; ops: Op[]; level: string } {
    return { deck: this.deckId, hero: this.hero, additions: this.additions, ops: this.ops, level: this.level };
  }

  /**
   * Take the added words and deletions of a backup. "replace": they become exactly the backup's; otherwise both lists are
   * merged with what is here (the cards of the backup are expected to be merged by the caller before).
   */
  restoreExtras(additions: Json[], ops: Op[], replace: boolean): void {
    if (replace) {
      this.additions = additions; this.ops = ops;
      this.saveAdditions(); this.saveOps();
      this.applyTables();
    } else {
      this.adoptAdditions(unionAdditions(this.additions, additions), unionOps(this.ops, ops));
    }
    void this.syncCloud();
  }

  /** Delete a card (its grammar tables go with it). Returns a function that puts it back. The online copy follows a few
   *  seconds later, so an Undo right after never needs to go online twice. */
  deleteCard(id: number): (() => void) | null {
    if (this.deck.words.length <= 1) return null; // a deck needs at least one card
    const removed = this.deck.removeWord(id);
    this.ops = [...this.ops, { t: Date.now(), op: "del", word: removed.word.word }];
    this.saveOps();
    this.applyTables();
    this.emit();
    this.sync.later(8000);
    return () => {
      this.deck.restoreWord(removed);
      this.ops = [...this.ops, { t: Math.max(Date.now(), this.ops[this.ops.length - 1]?.t + 1 || 0), op: "restore", word: removed.word.word }];
      this.saveOps();
      this.applyTables();
      this.emit();
      this.sync.later(8000);
    };
  }

  /** Change the meaning and / or example sentence of a card (the word itself stays). */
  editCard(id: number, fields: Partial<Record<EditField, string>>): void {
    const w = this.deck.words[id];
    const op: Op = { t: Date.now(), op: "edit", word: w.word, ...fields };
    this.ops = [...this.ops, op];
    this.saveOps();
    this.deck.words[id] = applyOps([w], [op])[0];
    this.saveWords();
    void this.syncCloud();
  }

  /** Replace every card (import / reset). */
  replaceWords(words: ReturnType<typeof parseWords>): void {
    const mode = this.deck.mode;
    this.deck.words = words;
    this.deck.setMode(mode === "search" || mode === "quick" ? "all" : mode);
    this.saveWords();
  }
}

/** The saved shuffled orders: { list: [card names] }, anything else is dropped. */
function cleanOrders(raw: unknown): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  if (raw && typeof raw === "object") for (const [k, v] of Object.entries(raw as Record<string, unknown>)) if (Array.isArray(v) && v.every((x) => typeof x === "string")) out[k] = v as string[];
  return out;
}
