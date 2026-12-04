// App state: the open name and deck, settings, stats, hero and dungeon save. Everything is saved through store.ts.
// Pieces: core/derive.ts (tables for the screens), core/ops.ts (deleted / edited cards), core/progress.ts (progress
// that follows the name), sync.ts + core/cloud.ts (online copy), repo.ts (what the site delivers).
import { FlashcardDeck, parseWords, wordToJson } from "./core/deck";
import { updateSession, type Stats } from "./core/stats";
import type { LvAdjective, LvNoun, LvVerb, FrAdjective, FrNoun, FrVerb, Adjective, Example, Noun, SentenceItem, Verb } from "./core/tables";
import { GameManager, type Repository } from "./dungeon";
import { kvGet, kvSet } from "./store";
import { isHeroGender, type HeroGender } from "./art";
import { mergeWords } from "./core/backup";
import { applyOps, cleanOps, compactOps, deletedWords, sameOps, unionOps, type EditField, type Op } from "./core/ops";
import { unionAdditions, type SyncData } from "./core/cloud";
import { ProgressTracker } from "./core/progress";
import { deriveTables, withAdditions } from "./core/derive";
import { DEFAULT_DECK, languageInfo, userSlug } from "./core/languages";
import { checkAndMerge, emptyDeck, languageOf, textKeys, type Counts, type DeckData, type Json } from "./core/newwords";
import { decksOf, loadRepoTables, repoCards, seedCards, templateDecks } from "./repo";
import { CloudSync, type SyncHost } from "./sync";

export interface Settings { theme: "system" | "light" | "dark"; englishFirst: boolean; showExamples: boolean; showGrammar: boolean; user: string; deck: string }
export const DEFAULT_SETTINGS: Settings = { theme: "system", englishFirst: false, showExamples: true, showGrammar: true, user: "", deck: "" };
export interface Meta { lastBackup: number | null; changes: number }

export const NUDGE_AFTER_CHANGES = 40;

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
  /** Folder (on the site) the word tables come from. */
  source = "";
  /** True when the repository has a word list of its own for this name and language (not just the starter deck). */
  inRepo = false;
  /** Which hero (female/male) this name chose the first time in the dungeon; final. */
  hero: HeroGender | null = null;
  /** The dungeon save (same schema as the desktop dungeon_progress.json); stays on this phone. */
  dungeonSave: unknown = null;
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
    save: (state) => { const copy = JSON.parse(JSON.stringify(state)); this.dungeonSave = copy; this.chain(() => kvSet(this.ns("dungeon"), copy)); },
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
    this.chain(() => kvSet(this.ns("dungeon"), save));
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
    if (app.settings.user.trim()) await app.openUser(app.settings.user, false);
    return app;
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
  syncCloud(): Promise<void> { return this.sync.run(); }

  /** SyncHost: what this phone has right now. */
  snapshot(): SyncData {
    return { additions: this.additions, ops: this.ops, progress: this.tracker.snapshot(this.deck.words) };
  }

  /** SyncHost: take what came from online and put it together with what is here (this phone may have changed meanwhile). */
  adopt(data: SyncData): void {
    const progressChanged = this.tracker.merge(this.deck.words, data.progress);
    const additions = unionAdditions(data.additions, this.additions);
    const ops = compactOps(unionOps(this.ops, data.ops));
    if (additions.length !== this.additions.length || !sameOps(ops, this.ops)) this.adoptAdditions(additions, ops);
    else if (progressChanged) this.saveWords();
    this.saveStamps();
    this.emit();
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

  /** The languages that have a starter deck (users/_template/<deck>), for a name the repository doesn't know. */
  templateDecks(): Promise<string[]> { return templateDecks(); }

  /**
   * Load this name's cards and progress. "missing": the repo has no folder for this name (call again with
   * useStarter to begin with the starter deck); "offline": nothing stored yet and the site could not be reached;
   * "choose": the name has several languages and none was picked.
   */
  async openUser(name: string, useStarter: boolean, deck?: string): Promise<"ok" | "missing" | "offline" | "choose"> {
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
      this.availableDecks = [this.deckId];
    }
    this.inRepo = !!listed && listed.includes(this.deckId);
    this.settings.deck = this.deckId;
    let stored = await kvGet<Record<string, unknown>[]>(this.ns("words"));
    let base = (await kvGet<string>(this.ns("source"))) ?? `users/${slug}/${this.deckId}`;
    if (!stored) {
      const seed = await seedCards(slug, this.deckId, useStarter);
      if (typeof seed === "string") return seed;
      stored = seed.cards; base = seed.base;
      await kvSet(this.ns("words"), stored);
      await kvSet(this.ns("source"), base);
    }
    this.source = base;
    this.deck = new FlashcardDeck(parseWords(stored));
    this.deck.onSave = (words) => this.saveWords(words);
    this.stats = (await kvGet<Stats>(this.ns("stats"))) ?? {};
    this.meta = { ...this.meta, ...((await kvGet<Meta>(this.ns("meta"))) ?? {}) };
    this.dungeonSave = (await kvGet<unknown>(this.ns("dungeon"))) ?? null;
    const hero = await kvGet<unknown>(`u/${slug}/hero`);
    this.hero = isHeroGender(hero) ? hero : null;
    this.additions = (await kvGet<Json[]>(this.ns("additions"))) ?? [];
    this.ops = cleanOps(await kvGet<unknown>(this.ns("ops")));
    const stamps = (await kvGet<Record<string, number>>(this.ns("pt"))) ?? {};
    this.tracker = new ProgressTracker(this.deck.words, stamps);
    await this.loadTables(base);
    return "ok";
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

  saveSettings(): void { const s = { ...this.settings }; this.chain(() => kvSet("settings", s)); this.applyTheme(); this.emit(); }
  saveMeta(): void { const m = { ...this.meta }; this.chain(() => kvSet(this.ns("meta"), m)); this.emit(); }

  recordSession(total: number, known: number, unknown: number): void {
    this.stats = updateSession(this.stats, total, known, unknown);
    const s = { ...this.stats };
    this.chain(() => kvSet(this.ns("stats"), s));
  }

  setStats(stats: Stats) { this.stats = stats; const s = { ...stats }; this.chain(() => kvSet(this.ns("stats"), s)); }

  applyTheme(): void {
    const t = this.settings.theme;
    if (t === "system") document.documentElement.removeAttribute("data-theme");
    else document.documentElement.setAttribute("data-theme", t);
    const dark = t === "dark" || (t === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dark ? "#15171c" : "#f6f4ef");
  }

  /** True when a backup is worth suggesting. */
  get needsBackup(): boolean {
    if (this.meta.changes < NUDGE_AFTER_CHANGES) return false;
    return true;
  }

  emit() { this.listeners.forEach((f) => f()); }

  /** What a backup keeps besides the cards (see core/backup.ts). */
  backupExtras(): { deck: string; hero: string | null; additions: Json[]; ops: Op[] } {
    return { deck: this.deckId, hero: this.hero, additions: this.additions, ops: this.ops };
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

  /** Delete a card (its grammar tables go with it). Returns a function that puts it back. */
  deleteCard(id: number): (() => void) | null {
    if (this.deck.words.length <= 1) return null; // a deck needs at least one card
    const removed = this.deck.removeWord(id);
    this.ops = [...this.ops, { t: Date.now(), op: "del", word: removed.word.word }];
    this.saveOps();
    this.applyTables();
    this.emit();
    void this.syncCloud();
    return () => {
      this.deck.restoreWord(removed);
      this.ops = [...this.ops, { t: Math.max(Date.now(), this.ops[this.ops.length - 1]?.t + 1 || 0), op: "restore", word: removed.word.word }];
      this.saveOps();
      this.applyTables();
      this.emit();
      void this.syncCloud();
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
