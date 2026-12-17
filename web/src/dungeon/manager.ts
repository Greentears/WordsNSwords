// GameManager: the single entry point the interface talks to. Port of dungeon/manager.py.
// It owns the player, inventory, dungeon progress and the current fight, saves after every action
// and never modifies the vocabulary deck.
import * as config from "./config";
import * as items from "./items";
import { ACTIVE, DEFEAT, VICTORY, Battle, type AnswerResult, type Question } from "./battle";
import { ClozeSource } from "./cloze";
import { DAILY_KEY, DAILY_MAX_TIER, buildDaily, daysBetween, streakBonus, tierFor, weekStart, yesterday } from "./daily";
import { DUNGEONS } from "./dungeons";
import { Inventory } from "./inventory";
import { ITEMS, ITEM_LIST, isEquipment, type Item } from "./items";
import { Monster, Player, TREASURE, dungeonEndless, dungeonRoom, dungeonRoomCount, isFight, type Dungeon, type Room } from "./models";
import { SCHEMA_VERSION, mergeState, type Repository } from "./repository";
import { cleanBestiary, entries as bestiaryEntries, type BestiaryEntry } from "./bestiary";
import { TUNING } from "./hazards";
import { LIST_BOSS, LIST_BOSS_KEY, LIST_BOSS_MAX, LIST_BOSS_MIN, isRevisionKind } from "./listboss";
import { COLD_FRACTION, hazardOf, type Hazard } from "./hazards";
import { RUN_KEYS, STAT_KEYS, RewardManager, cleanCounters, type Reward } from "./rewards";
import { TITLES, TITLE_BY_KEY, cleanTitles, earnedTitles, type TitleState } from "./titles";
import { MissedWords, VocabularySelector, type DeckLike } from "./selector";
import type { Example } from "../core/tables";
import * as statRules from "./stats";
import * as pets from "./pets";
import * as ev from "./events";
import { check as checkAnswer } from "./answers";
import { CENTER_MAX_DAYS, centerFee, validName, NAME_MAX, FOODS, TREATS, BOND_WORDS, PETS, TIER_NOTE, petLevel, advance, hungerWord, moodWord, newRecord, tierOf, cleanPets, type PetRecord, type Reaction, type Tier } from "./pets";
import type { GearTotals } from "./inventory";
import { fold } from "../core/text";
import { GameError, isDict, isInt, pyRound, type Rng } from "./util";

export interface DungeonStatus {
  key: string; name: string; description: string;
  room: number;             // index of the next room to play
  total_rooms: number; completed: boolean; times: number; in_progress: boolean;
  min_level: number; locked: boolean; kind: string; endless: boolean;
  best: number;             // tower: highest floor cleared
  unavailable: string | null;  // why it can't be entered right now (null = open)
  note: string;                // daily challenge: your streak
}

export interface RoomOutcome {
  kind: string; title: string; reward: Reward; dungeon_completed: boolean; final_reward: Reward | null;
  run: Record<string, number>;   // totals, for the completion screen
  loot: string | null;           // a boss drop, e.g. "Loot: Sword of the Tower!"
}
/** All messages of an outcome, in the order the desktop shows them. */
export function outcomeMessages(o: RoomOutcome): string[] {
  const msgs = [...o.reward.messages];
  if (o.loot) msgs.push(o.loot);
  if (o.final_reward) msgs.push(...o.final_reward.messages);
  return msgs;
}

export interface EventOption { id: string; name: string; number: number; gain?: number; disabled: boolean }
export interface EventView { kind: ev.EventKind; level: number; options: EventOption[]; question?: { prompt: string; reverse: boolean } | null }
export interface CenterEntry { key: string; name: string; species: string; where: "center" | "with you" | "stash"; days: number; fee: number; capped: boolean; level: number }
export interface PetView {
  key: string; name: string; custom: string; blurb: string; hunger: string; mood: string; tier: Tier; tierNote: string; notes: string[];
  foods: { key: string; name: string; count: number }[];
  treats: { key: string; name: string; count: number }[];
  level: number; bond: string; tags: number; gift: boolean;
}
export interface ShopEntry { item: Item; count: number; owned: boolean; equipped: boolean; problem: string | null; price: number }
export interface SellEntry { item: Item; count: number; value: number; equipped: boolean }
export interface ItemUse { ok: boolean; message: string; state: string; hint: string | null; result: AnswerResult | null }
const itemUse = (ok: boolean, message: string): ItemUse => ({ ok, message, state: ACTIVE, hint: null, result: null });

interface Progress {
  room: number; completed: boolean; times: number; best: number;
  date?: string; last_done?: string; tier?: number; streak?: number; best_streak?: number;    // daily challenge only
}
interface SavedFight { dungeon: unknown; room: unknown; monster_hp: unknown }

export const LOOT_ITEMS = ["letter_scroll", "count_rune", "small_potion"];
export const LOOT_CHANCE = 0.05, LOOT_CARRY = 3;

export class GameManager {
  player: Player;
  inventory: Inventory;
  stats: Record<string, number>;
  run: Record<string, number>;
  missed: MissedWords;
  selector: VocabularySelector;
  cloze: ClozeSource;
  rewards: RewardManager;
  progress: Record<string, Progress> = {};
  /** A tower duel runs on a copy of the hero that is never saved: the tower is open and nothing waits between floors. */
  duelMode = false;
  /** The dungeons of today (the daily one changes with the date). */
  defs: Record<string, Dungeon> = {};
  /** The language being learned, for texts (the interface sets it). */
  language = "Polish";
  private today: () => string;
  dungeon: Dungeon | null = null;
  battle: Battle | null = null;
  outcome: RoomOutcome | null = null;
  saved_fight: SavedFight | null;
  /** Review fight: card word -> meaning, in order of the first miss. */
  review_failed = new Map<string, string>();
  titles: TitleState;
  /** Titles earned since the interface last asked (it shows "New title!"). */
  private fresh: string[] = [];
  /** Items with a weekly purchase limit: item key -> the Monday of the week it was bought. */
  limits: Record<string, string> = {};
  pets: Record<string, PetRecord> = {};
  bestiary: Record<string, number> = {};                 // kills per monster kind (the web app only)
  hazardRun: { dungeon: string; exposed: boolean } | null = null;   // set when a hazard dungeon run starts: did you bring the potion? (the web app only)
  /** The word list of the List Boss fight (the card words are looked up when the fight starts). */
  list_boss = "";
  hazardNote = "";                                       // what just happened at the door, for the screen to show once
  event: ev.EventState | null = null;            // an event waiting between two rooms (the web app only)
  eventRng: () => number = () => Math.random();   // its own dice, so the fights stay the same
  clock: () => number = () => Date.now();
  treatRng: () => number = () => Math.random();     // treat drops use their own dice, so the fights stay the same
  private petLevelUps: { name: string; level: number }[] = [];        // the time for the pets (tests set their own)

  constructor(public deck: DeckLike, examples: Record<string, Example[]>, public repo: Repository, public rng: Rng,
    today?: () => string) {
    this.today = today ?? (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; });
    const state = mergeState(repo.load()) as unknown as Record<string, unknown>;
    this.player = Player.from_dict(state.player);
    this.inventory = new Inventory(state.inventory);
    this.stats = cleanCounters(state.stats, STAT_KEYS);
    this.run = cleanCounters(state.run, RUN_KEYS);
    this.missed = new MissedWords(state.missed);
    this.selector = new VocabularySelector(deck, this.missed, rng);
    this.cloze = new ClozeSource(deck, examples, rng);
    this.rewards = new RewardManager(this.player, this.stats, this.run);
    if (this.inventory.refund) {          // equipment that was removed from the game
      this.player.coins += this.inventory.refund;
      this.inventory.refund = 0;
    }
    this.titles = cleanTitles(state.titles);
    this.pets = cleanPets(state.pets);
    this.bestiary = cleanBestiary(state.bestiary);
    const hz = state.hazard as { dungeon?: unknown; exposed?: unknown } | null;
    if (isDict(hz) && typeof hz.dungeon === "string" && hazardOf(hz.dungeon)) this.hazardRun = { dungeon: hz.dungeon, exposed: hz.exposed === true };
    this.event = ev.cleanEvent(state.event);
    this.list_boss = typeof state.listboss === "string" ? state.listboss : "";
    this.progress[LIST_BOSS_KEY] = GameManager.cleanProgress(state.dungeons, LIST_BOSS_KEY, 1);
    if (isDict(state.limits)) for (const [k, v] of Object.entries(state.limits)) if (Object.hasOwn(ITEMS, k) && typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v)) this.limits[k] = v;
    this.progress[DAILY_KEY] = GameManager.cleanProgress(state.dungeons, DAILY_KEY, 6);
    for (const [key, dungeon] of Object.entries(DUNGEONS)) {
      this.progress[key] = GameManager.cleanProgress(state.dungeons, key, dungeonRoomCount(dungeon));
    }
    this.saved_fight = isDict(state.fight) ? (state.fight as unknown as SavedFight) : null;
    this.refreshDaily();
    this.awardTitles();
    this.applyGear();
    if (!this.player.is_alive) {          // saved while dead: come back healthy, fight restarts
      this.player.hp = this.player.max_hp;
      this.saved_fight = null;
    }
  }

  // -- loading helpers ---------------------------------------------------------------------------
  private static cleanProgress(saved: unknown, key: string, rooms: number | null): Progress {
    const entry = isDict(saved) && isDict(saved[key]) ? (saved[key] as Record<string, unknown>) : {};
    const count = (name: string, high: number) => {
      const v = entry[name];
      return isInt(v) ? Math.max(0, Math.min(high, v)) : 0;
    };
    const out: Progress = { room: count("room", rooms === null ? 1e6 : rooms), completed: entry.completed === true,
      times: count("times", 1e6), best: count("best", 1e6) };
    if (key === DAILY_KEY) {
      const day = (name: string): string => {
        const v = entry[name];
        return typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) ? v : "";
      };
      Object.assign(out, { date: day("date"), last_done: day("last_done"), tier: count("tier", DAILY_MAX_TIER),
        streak: count("streak", 1e6), best_streak: count("best_streak", 1e6) });
    }
    return out;
  }

  /** Make the daily challenge the one of today's date (a new day starts a fresh run). */
  private refreshDaily(): void {
    const today = this.today();
    const p = this.progress[DAILY_KEY];
    if (p.date !== today) {
      Object.assign(p, { date: today, room: 0, completed: false, tier: 0 });
      if (this.saved_fight && this.saved_fight.dungeon === DAILY_KEY) this.saved_fight = null;
    }
    if ((p.room === 0 && !p.completed) || !p.tier) p.tier = tierFor(this.player.level);   // the strength is fixed once the run starts
    const built = buildDaily(today, p.tier as number);
    this.defs = { [DAILY_KEY]: built, ...DUNGEONS, [LIST_BOSS_KEY]: LIST_BOSS };
    if (this.dungeon && this.dungeon.key === DAILY_KEY) this.dungeon = built;
  }

  /** Streak Freezes in the bag. */
  get freezes(): number { return this.inventory.count(items.STREAK_FREEZE); }

  /** Days since the challenge was last finished (null: never). */
  private daysSinceDaily(): number | null {
    const last = this.progress[DAILY_KEY].last_done;
    return last ? daysBetween(last, this.today()) : null;
  }

  /** The streak is only saved by Freezes when days were missed: one Freeze for each day. */
  private freezesNeeded(): number { const gap = this.daysSinceDaily(); return gap === null ? 0 : Math.max(0, gap - 1); }

  /** Days in a row the challenge was finished, counting up to yesterday or today (0 once it is broken, unless Streak Freezes save it). */
  dailyStreak(): number {
    const gap = this.daysSinceDaily();
    if (gap === null || gap < 0) return 0;
    return gap <= 1 || this.freezesNeeded() <= this.freezes ? (this.progress[DAILY_KEY].streak as number) : 0;
  }

  private dailyNote(): string {
    const streak = this.dailyStreak();
    const bonus = !this.progress[DAILY_KEY].completed ? pyRound(streakBonus(streak + 1) * 100) : 0;
    const saved = streak > 0 && this.freezesNeeded() > 0;
    return `Streak: ${streak} day${streak !== 1 ? "s" : ""}` + (saved ? " (a Streak Freeze will save it)" : "") + (bonus ? ` (today's reward +${bonus}%)` : "");
  }

  /** Streak Freezes the last finished challenge used up (for its message). */
  private freezesUsed = 0;

  /** Count today's win in the streak; returns the streak's extra share of the reward. */
  private finishDaily(p: Progress): number {
    const today = this.today();
    const need = this.freezesNeeded();
    this.freezesUsed = 0;
    if (p.last_done === yesterday(today)) p.streak = (p.streak as number) + 1;
    else if (need > 0 && p.streak && need <= this.freezes) {
      for (let i = 0; i < need; i++) this.inventory.consume(items.STREAK_FREEZE);
      this.freezesUsed = need;
      p.streak = (p.streak as number) + 1;
    } else p.streak = 1;
    p.best_streak = Math.max(p.best_streak as number, p.streak);
    p.last_done = today;
    return streakBonus(p.streak);
  }

  /** Bring the player's stats in line with what is equipped. */
  private applyGear(): void {
    for (const [slot, key] of Object.entries(this.inventory.equipped)) if (!ITEMS[key].shop && ITEMS[key].level > this.player.level) this.inventory.unequip(slot);   // gear above your level stays in the bag
    const t = this.inventory.totals();
    const p = this.player;
    const delta = t.hp - p.gear_hp;
    p.max_hp = Math.max(1, p.max_hp + delta);
    p.gear_hp = t.hp;
    if (delta > 0 && p.is_alive) p.hp += delta;
    p.hp = Math.min(p.hp, p.max_hp);
    p.gear_attack = t.attack;
    p.gear_reduction = t.reduction;
    const extra = p.effects.hp - p.stat_hp;      // Constitution works like gear HP
    p.max_hp = Math.max(1, p.max_hp + extra);
    p.stat_hp = p.effects.hp;
    if (extra > 0 && p.is_alive) p.hp += extra;
    p.hp = Math.min(p.hp, p.max_hp);
  }

  // -- queries ----------------------------------------------------------------------------------
  get missed_count(): number { return this.missed.size; }
  get has_words(): boolean { return this.selector.candidates().length > 0; }

  /** True while the dungeon that must be cleared first is not cleared. */
  private gated(d: Dungeon): boolean { return !!d.requires && !this.progress[d.requires]?.completed; }

  /** Why a dungeon can't be entered right now (null = it can). */
  unavailable_reason(key: string): string | null {
    if (this.duelMode && key === "tower") return null;
    this.refreshDaily();
    const d = this.defs[key];
    if (this.player.level < d.min_level) return `Requires level ${d.min_level}`;
    if (this.gated(d)) return `Clear ${this.defs[d.requires!].name} first`;
    const p = this.progress[key];
    if (d.kind === "daily" && p.completed) return "Done today. Come back tomorrow!";
    const inProgress = 0 < p.room && p.room < (dungeonRoomCount(d) ?? 0);
    if (d.kind === "review" && !this.missed.size && !inProgress) return "No missed words to review";
    if (d.kind === "listboss" && this.list_boss && this.listBossWords().size < LIST_BOSS_MIN) return `The list needs at least ${LIST_BOSS_MIN} cards`;
    return null;
  }

  private statusOf(key: string, d: Dungeon): DungeonStatus {
    const p = this.progress[key];
    const count = dungeonRoomCount(d);
    const started = p.room > 0 && (count === null || p.room < count);
    return { key, name: d.name, description: d.description, room: p.room, total_rooms: count ?? 0, completed: p.completed,
      times: p.times, in_progress: started, min_level: d.min_level, locked: this.player.level < d.min_level || this.gated(d), kind: d.kind,
      endless: dungeonEndless(d), best: p.best, unavailable: this.unavailable_reason(key),
      note: d.kind === "daily" ? this.dailyNote() : "" };
  }

  /** The story dungeons, the tower, the daily challenge and the Review Guru. (The List Boss is separate: `list_boss_status`.) */
  dungeons(): DungeonStatus[] {
    this.refreshDaily();
    return Object.entries(this.defs).filter(([key]) => key !== LIST_BOSS_KEY).map(([key, d]) => this.statusOf(key, d));
  }

  /** The List Boss as a card of the challenges list. */
  list_boss_status(): DungeonStatus {
    this.refreshDaily();
    return this.statusOf(LIST_BOSS_KEY, LIST_BOSS);
  }

  /** A List Boss fight that was left half way (so the card can offer to continue it): its list, or null. */
  get list_boss_resume(): string | null {
    return this.saved_fight !== null && this.saved_fight.dungeon === LIST_BOSS_KEY && this.list_boss && this.listBossWords().size >= LIST_BOSS_MIN ? this.list_boss : null;
  }

  /** The next room to play in the selected dungeon; null when it is finished. */
  current_room(): Room | null {
    if (this.dungeon === null) return null;
    return dungeonRoom(this.dungeon, this.progress[this.dungeon.key].room);
  }
  get room_index(): number { return this.dungeon ? this.progress[this.dungeon.key].room : 0; }

  // -- dungeon selection ------------------------------------------------------------------------
  /** Choose a dungeon. A finished dungeon (or `restart`) starts again from room 1. */
  select_dungeon(key: string, restart = false): void {
    const reason = this.unavailable_reason(key);
    const dungeon = this.defs[key];
    if (reason) throw new GameError(`${dungeon.name}: ${reason}`);
    const p = this.progress[key];
    const count = dungeonRoomCount(dungeon);
    if (restart || (count !== null && p.room >= count)) {
      p.room = 0;
      this.run = cleanCounters({}, RUN_KEYS);
      this.rewards.run = this.run;
      this.hazardRun = null;
      this.saved_fight = null;
      this.review_failed = new Map();
    } else if (this.saved_fight && this.saved_fight.dungeon !== key) this.saved_fight = null;
    if (isRevisionKind(dungeon.kind) && !this.saved_fight) this.review_failed = new Map();   // a fresh review
    this.dungeon = dungeon;
    this.selector.only_missed = dungeon.kind === "review";
    this.selector.only_list = dungeon.kind === "listboss" ? this.listBossWords() : null;
    this.selector.startListRound();
    this.battle = null;
    this.outcome = null;
    this.save();
  }

  // -- rooms ------------------------------------------------------------------------------------
  /** Enter the current room. Fight rooms start (or resume) a battle and return null; treasure and rest resolve at once. */
  enter_room(): RoomOutcome | null {
    if (this.event) throw new GameError("Something is in the way.");
    const room = this.current_room();
    if (room === null) throw new GameError("no room to enter");
    this.outcome = null;
    this.hazardNote = "";
    const hazard = hazardOf(this.dungeon!.key);
    if (hazard && this.hazardRun?.dungeon !== this.dungeon!.key) this.atTheDoor(hazard);
    if (isFight(room)) {
      const resuming = !!this.saved_fight && this.saved_fight.dungeon === this.dungeon!.key && this.saved_fight.room === this.room_index;
      if (hazard?.kind === "cold" && this.hazardRun?.exposed && !resuming && this.player.hp > 1) {
        const lost = this.player.take_damage(Math.min(this.player.hp - 1, Math.max(1, pyRound(this.player.max_hp * COLD_FRACTION))));
        if (lost) this.hazardNote = `The cold bites you for ${lost} HP.`;
      }
      this.battle = this.newBattle(room);
      return null;
    }
    this.battle = null;
    const reward = room.kind === TREASURE ? this.rewards.treasure(room) : this.rewards.rest(room);
    return this.roomCleared(room, reward);
  }

  /** The first room of a hazard dungeon: drink the protecting potion if you carry one, otherwise go in unprotected. */
  private atTheDoor(hazard: Hazard): void {
    const key = this.dungeon!.key;
    if (this.room_index > 0) { this.hazardRun = { dungeon: key, exposed: false }; return; }   // a run begun before hazards existed
    if (this.inventory.count(hazard.item) > 0) {
      this.inventory.consume(hazard.item);
      this.hazardRun = { dungeon: key, exposed: false };
      this.hazardNote = `You drink the ${ITEMS[hazard.item].name}. You are protected for this run.`;
    } else {
      this.hazardRun = { dungeon: key, exposed: true };
      this.hazardNote = `You go in without the ${ITEMS[hazard.item].name}. This place will hurt you.`;
    }
    this.save();   // the potion is gone and the decision is made: a reload must not undo that
  }

  /** What a hazard dungeon asks of you, and how many protecting potions you carry. Null for the other dungeons. */
  hazardInfo(dungeonKey: string): { hazard: Hazard; have: number; running: boolean; exposed: boolean; atDoor: boolean } | null {
    const hazard = hazardOf(dungeonKey);
    if (!hazard) return null;
    const running = this.hazardRun?.dungeon === dungeonKey;
    const p = this.progress[dungeonKey], count = dungeonRoomCount(this.defs[dungeonKey]);
    const atDoor = !running && (p.room === 0 || (count !== null && p.room >= count));   // a new run would start now
    return { hazard, have: this.inventory.count(hazard.item), running, exposed: running && this.hazardRun!.exposed, atDoor };
  }

  private newBattle(room: Room, fresh = false): Battle {
    let spec = room.spec ?? config.MONSTERS[room.monster as string];
    const d = this.dungeon!;
    if (d.hp_scale !== 1.0 || d.damage_scale !== 1.0) {
      spec = { ...spec, max_hp: Math.max(1, pyRound(spec.max_hp * d.hp_scale)), damage: Math.max(1, pyRound(spec.damage * d.damage_scale)) };
    }
    if (d.kind === "review") spec = { ...spec, max_hp: this.reviewHp() };
    if (d.kind === "listboss") spec = { ...spec, name: "The Examiner", max_hp: this.listBossHp(), xp: 0, coins: 0 };
    let hp: number | null = null;
    const fight = this.saved_fight;
    this.saved_fight = null;
    this.outcome = null;
    if (!this.player.is_alive) {   // came back after a defeat: heal, fresh monster
      this.player.hp = this.player.max_hp;
      fresh = true;
    }
    if (!fresh && fight && fight.dungeon === d.key && fight.room === this.room_index && isInt(fight.monster_hp)) hp = fight.monster_hp;
    const battle = new Battle(this.player, Monster.spawn(spec, hp), this.selector, this.rng);
    battle.language = this.language;
    const gear = this.gearTotals();
    battle.phoenix = gear.phoenix;
    battle.time_bonus = gear.time + this.player.effects.time_bonus;
    battle.cloze_source = (id) => this.cloze.call(id);
    battle.ward = gear.start_ward;
    battle.companion = this.activePet()?.name || gear.companion;
    battle.heal_on_correct = gear.heal_on_correct;
    battle.bonus_damage = gear.bonus_damage;
    battle.dodge_pct = gear.dodge_pct;
    const hz = hazardOf(d.key);
    if (hz && this.hazardRun?.dungeon === d.key && this.hazardRun.exposed && (hz.kind === "water" || hz.kind === "fire")) battle.hazard = hz.kind;
    return battle;
  }

  private needBattle(): Battle {
    if (!this.battle) throw new GameError("no fight in progress");
    return this.battle;
  }

  next_question(): Question | null { return this.battle ? this.battle.next_question() : null; }
  answer(text: string): AnswerResult { return this.afterAnswer(this.needBattle().submit(text)); }
  skip(): AnswerResult {
    this.stats.skips += 1;
    return this.afterAnswer(this.needBattle().skip());
  }
  /** The question's time limit ran out. */
  timeout(): AnswerResult { return this.afterAnswer(this.needBattle().timeout()); }

  private meaning(word: string): string {
    return this.deck.words.find((w) => w.word === word)?.translation ?? "";
  }

  /** Every word failed during the current review, as [Polish, English], first miss first. */
  get review_failed_words(): [string, string][] { return [...this.review_failed.entries()]; }

  /** HP of the Review Guru: about one correct answer per missed word (5 to 10 of them). */
  private reviewHp(): number {
    const words = Math.min(config.REVIEW_MAX_WORDS, Math.max(config.REVIEW_MIN_WORDS, this.missed.size));
    const perHit = this.player.attack_power + this.gearTotals().bonus_damage;
    return Math.max(1, perHit * words);
  }

  /** The card words of the chosen list that can be asked (empty when no list is chosen or it was deleted). */
  private listBossWords(): Set<string> {
    const out = new Set<string>();
    if (!this.list_boss) return out;
    const key = fold(this.list_boss);
    for (const w of this.deck.words) {
      const lists = Array.isArray(w.extra?.lists) ? (w.extra.lists as unknown[]) : [];
      if (lists.some((l) => typeof l === "string" && fold(l) === key) && w.word.trim() && w.translation.trim()) out.add(w.word);
    }
    return out;
  }

  /** The number of words one List Boss fight asks (the whole list, up to LIST_BOSS_MAX). */
  get list_boss_size(): number { return Math.min(LIST_BOSS_MAX, this.listBossWords().size); }

  /** HP of the List Boss: one right answer per word of the list. */
  private listBossHp(): number {
    const perHit = this.player.attack_power + this.gearTotals().bonus_damage;
    return Math.max(1, perHit * Math.max(LIST_BOSS_MIN, this.list_boss_size));
  }

  /** Start the List Boss on a word list; fighting the same list again where it was left resumes the fight. */
  select_list_boss(name: string, restart = false): void {
    const resume = !restart && this.list_boss === name && this.saved_fight !== null && this.saved_fight.dungeon === LIST_BOSS_KEY;
    const before = this.list_boss;
    this.list_boss = name;
    try { this.select_dungeon(LIST_BOSS_KEY, !resume); } catch (e) { this.list_boss = before; throw e; }   // a list that cannot be fought is not kept
  }

  private afterAnswer(result: AnswerResult): AnswerResult {
    if (result.free) { /* neither right nor wrong */ }
    else if (result.correct) { this.stats.correct_answers += 1; this.run.correct += 1; }
    else {
      this.stats.wrong_answers += 1; this.run.wrong += 1;
      if (this.dungeon !== null && isRevisionKind(this.dungeon.kind) && result.word && !this.review_failed.has(result.word)) {
        this.review_failed.set(result.word, this.meaning(result.word));
      }
      if (this.dungeon?.kind === "listboss" && result.word) this.selector.requeue(result.word);
    }
    if (result.cleared_from_missed) { this.stats.words_cleared += 1; this.run.cleared += 1; }
    if (result.state === DEFEAT) { this.stats.deaths += 1; this.petFightEnded(false); }
    this.finishIfWon();
    this.save();
    return result;
  }

  /** A story dungeon you have already cleared pays only part of the XP and coins (boss drops are unchanged). */
  private replayShare(d: Dungeon): number { return d.kind === "story" && this.progress[d.key].times > 0 ? TUNING.replayShare : 1; }

  /** Pay out the monster's rewards once, the moment it is dead. */
  private finishIfWon(): void {
    if (this.battle === null || this.battle.state !== VICTORY || this.outcome !== null) return;
    const gear = this.gearTotals();
    const d = this.dungeon!;
    const fx = this.player.effects;
    const b = this.battle;
    let wisdom = 0.0;       // extra XP for answers on words you are still learning (not in the replayable review)
    if (!isRevisionKind(d.kind) && b.correct_count) wisdom = (fx.wisdom_xp_pct * b.hard_correct) / b.correct_count;
    const replay = this.replayShare(d);
    const reward = this.rewards.monster_defeated(
      b.monster.spec,
      (1 + (gear.xp_pct + wisdom) / 100) * b.xp_mult * d.reward_scale * replay,
      (1 + (gear.coin_pct + fx.coin_pct) / 100) * b.coin_mult * d.reward_scale * replay,
    );
    if (b.stolen) {
      this.player.coins += b.stolen;
      reward.messages.push(`You take back the ${b.stolen} stolen coins.`);
    }
    if (fx.victory_heal_pct) {
      const healed = this.player.heal(pyRound((this.player.max_hp * fx.victory_heal_pct) / 100));
      if (healed) reward.messages.push(`You recover ${healed} HP.`);
    }
    if (d.kind !== "listboss") {      // the List Boss is for revising: no kill counted, no pet XP, nothing dropped
      this.bestiary[b.monster.spec.key] = (this.bestiary[b.monster.spec.key] ?? 0) + 1;
      this.petFightEnded(true);
      const found = this.treatDrop(!!b.monster.spec.boss);
      if (found) reward.messages.push(found);
      const tag = this.nameTagDrop(!!b.monster.spec.boss);
      if (tag) reward.messages.push(tag);
      const spoil = this.monsterLoot();
      if (spoil) reward.messages.push(spoil);
    }
    this.outcome = this.roomCleared(this.current_room()!, reward);
  }

  private roomCleared(room: Room, reward: Reward): RoomOutcome {
    const d = this.dungeon!;
    const p = this.progress[d.key];
    this.rewards.room_cleared();
    p.room += 1;
    this.saved_fight = null;
    const outcome: RoomOutcome = { kind: room.kind, title: room.title, reward, dungeon_completed: false, final_reward: null, run: {}, loot: null };
    if (dungeonEndless(d)) p.best = Math.max(p.best, p.room);
    if (room.drop) outcome.loot = this.giveLoot(room);
    this.event = null;
    const count = dungeonRoomCount(d);
    if (count !== null && p.room >= count) {
      const replay = this.replayShare(d);   // before this clear is counted
      p.completed = true;
      p.times += 1;
      this.hazardRun = null;
      outcome.dungeon_completed = true;
      const share = d.kind === "daily" ? 1 + this.finishDaily(p) : 1;
      outcome.final_reward = this.rewards.dungeon_completed(pyRound(d.complete_xp * d.reward_scale * share * replay), pyRound(d.complete_coins * d.reward_scale * share * replay));
      if (d.kind === "daily") {
        const streak = p.streak as number;
        outcome.final_reward.messages.push(`Daily streak: ${streak} day${streak !== 1 ? "s" : ""}` + (share > 1 ? ` (+${pyRound((share - 1) * 100)}% reward)` : ""));
        if (this.freezesUsed) outcome.final_reward.messages.push(`Streak Freeze used: ${this.freezesUsed}`);
      }
      outcome.run = { ...this.run };
    }
    else if (isFight(room)) this.rollEvent(d, p.room);
    this.save();
    return outcome;
  }

  /** Hand over a boss drop. Gear you already own is sold at the normal sell price. */
  private giveLoot(room: Room): string {
    const item = ITEMS[room.drop as string];
    if (isEquipment(item) && this.inventory.has(item.key)) {
      const coins = this.inventory.sell_value(item, this.sell_fraction);
      this.rewards.bonus_coins(coins);
      return `Loot: ${item.name} (you already own it: sold for ${coins} coins)`;
    }
    this.inventory.give(item.key, room.drop_count);
    this.applyGear();
    const times = room.drop_count > 1 ? ` x${room.drop_count}` : "";
    return `Loot: ${item.name}${times}!`;
  }

  /** After a defeat: heal fully and face the same room again with a fresh monster. */
  retry(): void {
    if (this.battle === null || this.battle.state !== DEFEAT) throw new GameError("not defeated");
    this.player.hp = this.player.max_hp;
    this.battle = this.newBattle(this.current_room()!, true);
    this.save();
  }

  /** Leave the fight (back to the map). The fight is saved and resumes later. */
  leave(): void {
    if (this.battle !== null && this.battle.state === ACTIVE && this.dungeon !== null) {
      this.saved_fight = { dungeon: this.dungeon.key, room: this.room_index, monster_hp: this.battle.monster.hp };
    }
    this.battle = null;
    this.save();
  }

  // -- items ------------------------------------------------------------------------------------
  /** One-time items the player carries, with their counts. */
  usable_items(): [Item, number][] { return this.carried_items().filter(([it]) => it.effect !== items.STREAK_FREEZE && it.effect !== items.PET_FOOD && it.effect !== items.PET_TREAT && it.effect !== items.NAME_TAG && it.effect !== items.HAZARD_WARD); }
  /** Everything of this kind in the bag, also what is not used in a fight (the Streak Freeze). */
  carried_items(): [Item, number][] { return Object.entries(this.inventory.counts).map(([k, n]) => [ITEMS[k], n]); }

  /** Use a one-time item in the current fight. Unusable items are not consumed. */
  use_item(key: string): ItemUse {
    const item = Object.hasOwn(ITEMS, key) ? ITEMS[key] : undefined;
    if (item && item.effect === items.STREAK_FREEZE) return itemUse(false, "It is used by itself when you miss a day.");
    if (item && item.effect === items.NAME_TAG) return itemUse(false, "Use it from the pet screen.");
    if (item && item.effect === items.HAZARD_WARD) return itemUse(false, "It is used at the door of its dungeon.");
    if (item && (item.effect === items.PET_FOOD || item.effect === items.PET_TREAT)) return itemUse(false, "Feed it to your companion from the pet screen.");
    const battle = this.battle;
    if (!item || isEquipment(item)) return itemUse(false, "That can't be used.");
    if (battle === null || battle.state !== ACTIVE) return itemUse(false, "You can only use items during a fight.");
    if (this.inventory.count(key) <= 0) return itemUse(false, `You have no ${item.name}.`);
    if (battle.monster.spec.silence) return itemUse(false, `The ${battle.monster.name} silences you: no items in this fight.`);
    const q = battle.question;
    const eff = item.effect;
    const use = itemUse(true, "");

    if (eff === items.HEAL || eff === items.HEAL_FULL) {
      const p = this.player;
      if (p.hp >= p.max_hp) return itemUse(false, "You are already at full health.");
      const amount = eff === items.HEAL_FULL ? p.max_hp : pyRound((p.max_hp * item.value * (100 + p.effects.item_pct)) / 100);
      use.message = `You drink the ${item.name} and recover ${battle.heal_player(amount)} HP.`;
    } else if (eff === items.DAMAGE) {
      const dealt = battle.monster.take_damage(Math.trunc((item.value * (100 + this.player.effects.item_pct)) / 100));
      use.message = `The ${item.name} hits the ${battle.monster.name} for ${dealt} damage!`;
      if (!battle.monster.is_alive) use.message += ` The ${battle.monster.name} is defeated!`;
    } else if (eff === items.FIRST_LETTER || eff === items.LETTER_COUNT || eff === items.FULL_HINT) {
      if (q === null) return itemUse(false, "There is no word to reveal right now.");
      const first = eff === items.FIRST_LETTER || eff === items.FULL_HINT;
      const count = eff === items.LETTER_COUNT || eff === items.FULL_HINT;
      if ((!first || q.show_first) && (!count || q.show_count)) return itemUse(false, "That is already revealed.");
      use.hint = battle.reveal(first, count);
      use.message = `You use the ${item.name}.`;
    } else if (eff === items.WARD) {
      if (battle.ward) return itemUse(false, "A ward is already active.");
      battle.ward = true;
      use.message = "A shimmering ward surrounds you. The next hit is absorbed.";
    } else if (eff === items.FREE_SKIP) {
      if (q === null) return itemUse(false, "There is no word to skip right now.");
      use.result = battle.free_skip();
      use.message = use.result.message;
    } else if (eff === items.XP_BOOST) {
      if (battle.xp_mult > 1) return itemUse(false, "Already active for this fight.");
      battle.xp_mult = item.value;
      use.message = "Your mind sharpens: double XP if you win this fight.";
    } else if (eff === items.COIN_BOOST) {
      if (battle.coin_mult > 1) return itemUse(false, "Already active for this fight.");
      battle.coin_mult = item.value;
      use.message = "The idol glows: double coins if you win this fight.";
    } else return itemUse(false, "Nothing happens.");

    this.inventory.consume(key);
    this.stats.items_used += 1;
    use.state = battle.state;
    this.finishIfWon();
    this.save();
    return use;
  }

  // -- shop -------------------------------------------------------------------------------------
  shop(): ShopEntry[] {
    const out: ShopEntry[] = [];
    for (const item of ITEM_LIST) {
      if (!item.shop && !this.inventory.has(item.key)) continue;   // loot-only gear appears once you have found it
      out.push({ item, count: this.inventory.count(item.key), owned: this.inventory.has(item.key),
        equipped: isEquipment(item) && this.inventory.is_equipped(item.key), problem: this.inventory.buy_problem(item, this.player, this.price(item)) ?? this.weeklyProblem(item), price: this.price(item) });
    }
    return out;
  }

  /** Why `item` cannot be bought this week (null: it can). */
  weeklyProblem(item: Item): string | null { return item.weekly && this.limits[item.key] === weekStart(this.today()) ? "Already bought this week" : null; }

  /** What `item` costs this hero: Charisma gives a discount. */
  price(item: Item): number { return Math.max(1, pyRound((item.price * (100 - this.player.effects.discount_pct)) / 100)); }

  /** The share of an item's price you get when selling it (Charisma raises it). */
  get sell_fraction(): number { return config.SELL_FRACTION + this.player.effects.sell_bonus_pct / 100; }

  /** Buy an item; throws a GameError (with the reason) if that isn't possible. */
  buy(key: string): string {
    const item = ITEMS[key];
    const price = this.price(item);
    const weekly = this.weeklyProblem(item);
    if (weekly) throw new GameError(weekly);
    this.inventory.buy(item, this.player, price);
    if (item.weekly) this.limits[item.key] = weekStart(this.today());
    this.stats.items_bought += 1;
    this.stats.coins_spent += price;
    this.applyGear();
    this.save();
    return `Bought ${item.name} for ${price} coins.`;
  }

  /** [weapon, armor, charm] item keys the hero is wearing, for drawing him. */
  hero_look(): [string | null, string | null, string | null] {
    const eq = this.inventory.equipped;
    return [eq.weapon ?? null, eq.armor ?? null, eq.charm ?? null];
  }

  /** Everything the player could sell, with its sell value. */
  sellable(): SellEntry[] {
    const out: SellEntry[] = [];
    for (const item of ITEM_LIST) {
      if (this.inventory.sell_problem(item) === null) {
        out.push({ item, count: this.inventory.count(item.key), value: this.inventory.sell_value(item, this.sell_fraction),
          equipped: isEquipment(item) && this.inventory.is_equipped(item.key) });
      }
    }
    return out;
  }

  /** Sell one item (equipment is unequipped); throws a GameError if not possible. */
  sell(key: string): string {
    const item = ITEMS[key];
    if (this.pets[key]?.center) throw new GameError("It is at the care center. Collect it first.");
    const coins = this.inventory.sell(item, this.player, this.sell_fraction);
    this.stats.items_sold += 1;
    this.applyGear();
    this.save();
    return `Sold ${item.name} for ${coins} coins.`;
  }

  equip(key: string): void {
    const it = ITEMS[key];
    if (it && !it.shop && this.inventory.has(key) && it.level > this.player.level) throw new GameError(`Requires level ${it.level}, you are level ${this.player.level}`);
    if (this.pets[key]?.center) throw new GameError("It is at the care center. Collect it first."); this.syncPet(); this.inventory.equip(key); this.applyGear(); this.syncPet(); this.save(); }
  unequip(slot: string): void { this.syncPet(); this.inventory.unequip(slot); this.applyGear(); this.syncPet(); this.save(); }

  // -- stats ------------------------------------------------------------------------------------
  private checkCanChangeStats(): void {
    if (this.battle !== null && this.battle.state === ACTIVE) throw new GameError("You can't change your stats during a fight.");
  }

  /** Put `count` unspent points into `stat`; throws a GameError if that isn't possible. */
  spend_point(stat: string, count = 1): void {
    this.checkCanChangeStats();
    if (!(statRules.STAT_KEYS as readonly string[]).includes(stat)) throw new GameError("Unknown stat.");
    if (count < 1 || count > this.player.stat_points) throw new GameError("You don't have that many points.");
    this.player.stat_points -= count;
    this.player.stats[stat as statRules.StatKey] += count;
    this.applyGear();
    this.save();
  }

  get respec_cost(): number { return statRules.respecCost(this.player.level, this.player.respecs); }

  /** Take every point back (the first time free, then for coins). Returns the coins paid. */
  respec(): number {
    this.checkCanChangeStats();
    const cost = this.respec_cost;
    if (cost > this.player.coins) throw new GameError(`A respec costs ${cost} coins.`);
    const spent = Object.values(this.player.stats).reduce((a, b) => a + b, 0);
    if (spent === 0) throw new GameError("You have no points to take back.");
    this.player.coins -= cost;
    this.player.stat_points += spent;
    this.player.stats = statRules.emptyStats();
    this.player.respecs += 1;
    this.applyGear();
    this.save();
    return cost;
  }

  // -- titles -----------------------------------------------------------------------------------
  private titleContext() {
    const progress = this.progress;
    return { level: this.player.level, stats: this.stats, best_streak: (progress[DAILY_KEY].best_streak as number) || 0,
      completed: (key: string) => (progress[key]?.times ?? 0) > 0, tower_best: progress.tower?.best ?? 0,
      bestiary: Object.keys(this.bestiary).length,
      pet_level: Math.max(1, ...Object.values(this.pets).map((r) => petLevel(r.bond))), named: Object.values(this.pets).some((r) => r.name !== ""),
      companions: [...this.inventory.owned].filter((k) => Object.hasOwn(PETS, k)).length, gifts: Object.values(this.pets).reduce((n, r) => n + r.gifts, 0) };
  }

  /** Give the titles that have just been earned (they are remembered for "New title!"). */
  awardTitles(): void {
    const now = new Set(earnedTitles(this.titleContext()));
    const fresh = TITLES.map((t) => t.key).filter((k) => now.has(k) && !this.titles.earned.includes(k));
    if (!fresh.length) return;
    this.titles.earned = TITLES.map((t) => t.key).filter((k) => now.has(k) || this.titles.earned.includes(k));
    this.fresh.push(...fresh);
  }

  /** The titles earned since the last call, to announce them. */
  takeNewTitles(): string[] { const out = this.fresh; this.fresh = []; return out; }

  /** The title shown under the hero's name. */
  get title(): string { return TITLE_BY_KEY[this.titles.selected].name; }

  selectTitle(key: string): void {
    if (!this.titles.earned.includes(key)) throw new GameError("You have not earned that title yet.");
    this.titles.selected = key;
    if (!this.titles.seen.includes(key)) this.titles.seen.push(key);
    this.save();
  }

  /** Earned titles the player has not looked at yet (they get a dot until the list is opened). */
  get newTitleCount(): number { return this.titles.earned.filter((k) => !this.titles.seen.includes(k)).length; }
  /** The list of titles was opened: nothing is new any more. */
  markTitlesSeen(): void {
    if (!this.newTitleCount) return;
    this.titles.seen = [...this.titles.earned];
    this.save();
  }

  /** Every title with where the player stands: for the list of titles. */
  titleList(): { key: string; name: string; how: string; need: number; have: number; earned: boolean; selected: boolean; isNew: boolean }[] {
    const c = this.titleContext();
    return TITLES.map((t) => ({ key: t.key, name: t.name, how: t.how, need: t.need, have: Math.min(t.need, t.have(c)),
      earned: this.titles.earned.includes(t.key), selected: this.titles.selected === t.key,
      isNew: this.titles.earned.includes(t.key) && !this.titles.seen.includes(t.key) }));
  }


  // -- pets -------------------------------------------------------------------------------------
  /** The equipped companion's key (null: none, or one without care rules). */
  get petKey(): string | null {
    const k = this.inventory.equipped[items.COMPANION];
    return k && Object.hasOwn(PETS, k) ? k : null;
  }

  /** Bring the records up to date: time passes only for the pet that is with the player. */
  private syncPet(): void {
    const now = this.clock();
    const eq = this.petKey;
    for (const [k, rec] of Object.entries(this.pets)) {
      if (k === eq) continue;
      if (rec.on) { advance(rec, PETS[k], now); rec.on = false; }
    }
    if (!eq) return;
    const rec = this.pets[eq] ?? (this.pets[eq] = newRecord(now));
    if (!rec.on) { rec.on = true; rec.updated = now; rec.giftAt = Math.max(rec.giftAt, now + 4 * 3_600_000); } else advance(rec, PETS[eq], now);
    if (rec.giftAt === 0) rec.giftAt = now + pets.GIFT_HOURS * 3_600_000;
  }

  /** The record of the companion that is with the player, once the player has looked after it (null before). */
  private activePet(): PetRecord | null {
    const eq = this.petKey;
    const rec = eq ? this.pets[eq] : undefined;
    if (!eq || !rec || !rec.on) return null;
    advance(rec, PETS[eq], this.clock());
    return rec;
  }

  /** Gear totals with the companion's mood applied. A companion nobody has looked after yet works as it always did. */
  private gearTotals(): GearTotals {
    const t = this.inventory.totals();
    const rec = this.activePet();
    const comp = this.petKey ? ITEMS[this.petKey] : null;
    if (!rec || !comp) return t;
    // only the companion's own share changes; the rest of the gear stays as it is
    const b = pets.adjust({ heal_on_correct: comp.heal_on_correct, bonus_damage: comp.bonus_damage, dodge_pct: comp.dodge_pct,
      xp_pct: comp.xp_pct, coin_pct: comp.coin_pct, start_ward: comp.start_ward }, tierOf(rec.mood), petLevel(rec.bond));
    const otherWard = Object.values(this.inventory.equipped).some((k) => k !== comp.key && ITEMS[k].start_ward);
    return { ...t, heal_on_correct: t.heal_on_correct - comp.heal_on_correct + b.heal_on_correct,
      bonus_damage: t.bonus_damage - comp.bonus_damage + b.bonus_damage, dodge_pct: t.dodge_pct - comp.dodge_pct + b.dodge_pct,
      xp_pct: t.xp_pct - comp.xp_pct + b.xp_pct, coin_pct: t.coin_pct - comp.coin_pct + b.coin_pct, start_ward: otherWard || b.start_ward };
  }

  /** What the pet screen shows (null without a companion). Opening it starts the pet's care. */
  petView(): PetView | null {
    const key = this.petKey;
    if (!key) return null;
    this.syncPet();
    const rec = this.pets[key];
    const spec = PETS[key];
    const tier = tierOf(rec.mood);
    return { key, name: ITEMS[key].name, custom: rec.name, blurb: spec.blurb, hunger: hungerWord(rec.satiety, spec.tolerance), mood: moodWord(rec.mood),
      tier, tierNote: TIER_NOTE[tier], notes: [...rec.notes], foods: FOODS.map((f) => ({ key: f, name: ITEMS[f].name, count: this.inventory.count(f) })),
      treats: TREATS.map((f) => ({ key: f, name: ITEMS[f].name, count: this.inventory.count(f) })).filter((x) => x.count > 0),
      level: petLevel(rec.bond), bond: BOND_WORDS[petLevel(rec.bond) - 1], tags: this.inventory.count(items.NAME_TAG), gift: pets.giftReady(rec, spec, this.clock()) };
  }

  /** Give the companion a meal from the bag. */
  feedPet(food: string): Reaction {
    const key = this.petKey;
    if (!key) throw new GameError("You have no companion.");
    if (!(FOODS.includes(food) || TREATS.includes(food)) || this.inventory.count(food) < 1) throw new GameError("You have none of that food.");
    this.syncPet();
    this.inventory.consume(food);
    const rec = this.pets[key];
    const r = TREATS.includes(food) ? pets.treat(rec, PETS[key], food, this.clock()) : pets.feed(rec, PETS[key], food, this.clock());
    this.earnBond(key, r.bond);
    this.save();
    return r;
  }



  // -- events between fights ---------------------------------------------------------------------
  /** Maybe something waits on the way to the next room (only the harder dungeons, only after a fight). */
  private rollEvent(d: Dungeon, roomsDone: number): void {
    if (this.duelMode) return;       // a tower duel has no events between floors
    const chance = dungeonEndless(d) ? (roomsDone >= ev.TOWER_EVENT_FROM ? ev.TOWER_EVENT_CHANCE : 0)
      : d.kind === "story" && d.min_level >= ev.EVENT_MIN_LEVEL ? ev.EVENT_CHANCE : 0;
    if (chance <= 0 || this.eventRng() >= chance) return;
    const kind = ev.EVENT_KINDS[Math.min(ev.EVENT_KINDS.length - 1, Math.floor(this.eventRng() * ev.EVENT_KINDS.length))];
    const state: ev.EventState = { kind, stock: [], word: -1, reverse: false };
    if (kind === "merchant") {
      const pool = Object.values(ITEMS).filter((i) => i.kind === "consumable" && i.shop && !["streak_freeze", "pet_food", "pet_treat", "name_tag"].includes(i.effect ?? ""));
      while (state.stock.length < 3 && pool.length) {
        const it = pool.splice(Math.min(pool.length - 1, Math.floor(this.eventRng() * pool.length)), 1)[0];
        state.stock.push({ key: it.key, price: Math.max(1, Math.round(it.price * ev.MERCHANT_DISCOUNT)) });
      }
    }
    this.event = state;
  }

  /** What the event screen shows (null: nothing is waiting). Numbers are for the texts; the choices are by id. */
  eventView(): EventView | null {
    const e = this.event;
    if (!e) return null;
    const lvl = this.player.level;
    if (e.kind === "merchant") {
      return { kind: e.kind, level: lvl, options: [...e.stock.map((s) => ({ id: "buy:" + s.key, name: ITEMS[s.key].name, number: s.price, disabled: this.player.coins < s.price || this.inventory.count(s.key) >= this.inventory.carry_limit(ITEMS[s.key]) })),
        { id: "leave", name: "", number: 0, disabled: false }] };
    }
    if (e.kind === "shrine") {
      const hp = Math.max(1, Math.floor(this.player.hp * ev.BLOOD_HP_FRACTION));
      return { kind: e.kind, level: lvl, options: [
        { id: "blood", name: "", number: hp, gain: ev.shrineXp(lvl), disabled: this.player.hp <= hp + 1 },
        { id: "coins", name: "", number: ev.shrineCost(lvl), disabled: this.player.coins < ev.shrineCost(lvl) || this.player.hp >= this.player.max_hp },
        { id: "leave", name: "", number: 0, disabled: false }] };
    }
    const q = e.word >= 0 && this.deck.words[e.word] ? ev.chestQuestion(this.deck.words[e.word], e.reverse) : null;
    return { kind: e.kind, level: lvl, question: q ? { prompt: q.prompt, reverse: e.reverse } : null,
      options: q ? [] : [{ id: "open", name: "", number: 0, disabled: !this.has_words }, { id: "leave", name: "", number: 0, disabled: false }] };
  }

  /** Pick one of the event's choices. Returns the lines to show. */
  eventChoose(id: string): string[] {
    const e = this.event;
    if (!e) throw new GameError("Nothing is waiting for you.");
    const out: string[] = [];
    if (id === "leave") { this.event = null; this.save(); return ["You walk on."]; }
    if (e.kind === "merchant" && id.startsWith("buy:")) {
      const key = id.slice(4);
      const entry = e.stock.find((s) => s.key === key);
      if (!entry) throw new GameError("The merchant does not have that.");
      if (this.player.coins < entry.price) throw new GameError(`Not enough coins: ${entry.price} needed, you have ${this.player.coins}`);
      if (this.inventory.count(key) >= this.inventory.carry_limit(ITEMS[key])) throw new GameError("You can't carry more");
      this.player.coins -= entry.price;
      this.inventory.give(key, 1);
      e.stock = e.stock.filter((s) => s.key !== key);
      out.push(`Bought ${ITEMS[key].name} for ${entry.price} coins.`);
      if (!e.stock.length) { this.event = null; out.push("The merchant is sold out and moves on."); }
    } else if (e.kind === "shrine" && id === "blood") {
      const hp = Math.max(1, Math.floor(this.player.hp * ev.BLOOD_HP_FRACTION));
      if (this.player.hp <= hp + 1) throw new GameError("You are too weak for that.");
      this.player.take_damage(hp);
      const xp = ev.shrineXp(this.player.level);
      const levels = this.player.add_xp(xp);
      out.push(`The shrine takes ${hp} HP and gives you ${xp} XP.`);
      if (levels) out.push(`You reach level ${this.player.level}!`);
      this.event = null;
    } else if (e.kind === "shrine" && id === "coins") {
      const cost = ev.shrineCost(this.player.level);
      if (this.player.coins < cost) throw new GameError(`Not enough coins: ${cost} needed, you have ${this.player.coins}`);
      this.player.coins -= cost;
      const healed = this.player.heal(this.player.max_hp);
      out.push(`You leave ${cost} coins and the shrine heals you for ${healed} HP.`);
      this.event = null;
    } else if (e.kind === "chest" && id === "open") {
      const card = this.selector.pick();
      if (card === null) throw new GameError("No cards to fight with yet. Add some words first.");
      e.word = card; e.reverse = this.eventRng() < 0.5;
      this.save();
      return [];
    } else throw new GameError("That is not possible here.");
    this.applyGear();
    this.save();
    return out;
  }

  /** Answer the chest's question. */
  eventAnswer(text: string): { correct: boolean; lines: string[] } {
    const e = this.event;
    if (!e || e.kind !== "chest" || e.word < 0) throw new GameError("There is no question.");
    const w = this.deck.words[e.word];
    const q = ev.chestQuestion(w, e.reverse);
    const [ok] = checkAnswer(text, q.answer, e.reverse);
    const lines: string[] = [];
    if (ok) {
      const coins = ev.chestCoins(this.player.level);
      this.rewards.bonus_coins(coins);
      lines.push(`The lock opens! Inside: ${coins} coins.`);
      this.missed.correct(w.word);
      if (this.eventRng() < 0.35 && Object.hasOwn(ITEMS, "big_potion") && this.inventory.count("big_potion") < this.inventory.carry_limit(ITEMS["big_potion"])) {
        this.inventory.give("big_potion", 1);
        lines.push(`And a ${ITEMS["big_potion"].name}!`);
      }
    } else {
      const hurt = this.player.take_damage(Math.min(Math.max(1, Math.round(this.player.max_hp * ev.TRAP_HP_FRACTION)), this.player.hp - 1));
      this.missed.miss(w.word);
      lines.push(`A trap! You lose ${hurt} HP. The answer was: ${q.answer}`);
    }
    this.event = null;
    this.save();
    return { correct: ok, lines };
  }

  // -- name tag and care center --------------------------------------------------------------------
  /** Every companion the player owns, where it is, and what collecting it would cost. */
  centerList(): CenterEntry[] {
    const now = this.clock();
    return [...this.inventory.owned].filter((k) => Object.hasOwn(PETS, k)).map((k) => {
      const rec = this.pets[k];
      const away = !!rec && rec.center > 0;
      const stay = away ? centerFee(now - rec.center) : { days: 0, fee: 0 };
      return { key: k, name: rec?.name || ITEMS[k].name, species: ITEMS[k].name, where: away ? "center" : this.inventory.is_equipped(k) ? "with you" : "stash",
        days: stay.days, fee: stay.fee, capped: stay.days > CENTER_MAX_DAYS, level: petLevel(rec?.bond ?? 0) };
    });
  }

  /** Leave a companion at the care center: it is taken off, and its needs stand still until you collect it. */
  leaveAtCenter(key: string): void {
    if (!this.inventory.has(key) || !Object.hasOwn(PETS, key)) throw new GameError("You do not have that companion.");
    if (this.pets[key]?.center) throw new GameError("It is at the care center already.");
    this.syncPet();
    if (this.inventory.is_equipped(key)) { this.inventory.unequip(items.COMPANION); this.applyGear(); }
    const rec = this.pets[key] ?? (this.pets[key] = newRecord(this.clock()));
    advance(rec, PETS[key], this.clock());
    rec.on = false; rec.center = this.clock();
    this.syncPet();
    this.save();
  }

  /** Pay for the stay and take the companion back (to the stash). Returns what was paid. */
  collectFromCenter(key: string): number {
    const rec = this.pets[key];
    if (!rec || !rec.center) throw new GameError("It is not at the care center.");
    const { fee } = centerFee(this.clock() - rec.center);
    if (this.player.coins < fee) throw new GameError(`Not enough coins: ${fee} needed, you have ${this.player.coins}`);
    this.player.coins -= fee;
    pets.collect(rec, this.clock());
    this.save();
    return fee;
  }

  /** Take the gift the companion left (coins, or sometimes food). */
  collectGift(): { coins: number; food: string | null } {
    const key = this.petKey;
    if (!key) throw new GameError("You have no companion.");
    this.syncPet();
    const rec = this.pets[key], spec = PETS[key], now = this.clock();
    if (!pets.giftReady(rec, spec, now)) throw new GameError("It has nothing for you right now.");
    const thriving = tierOf(rec.mood) === "thriving";
    let food: string | null = null, coins = 0;
    if (this.treatRng() < 0.4) {
      food = thriving ? spec.likes[0] : FOODS[Math.min(FOODS.length - 1, Math.floor(this.treatRng() * FOODS.length))];
      if (this.inventory.count(food) >= this.inventory.carry_limit(ITEMS[food])) food = null;   // a full bag gets coins instead
    }
    if (food) this.inventory.give(food, 1);
    else { coins = Math.round(15 * petLevel(rec.bond) * (thriving ? 1.5 : 1)); this.player.coins += coins; }
    rec.giftAt = now + (thriving ? pets.GIFT_HOURS_THRIVING : pets.GIFT_HOURS) * 3_600_000;
    rec.gifts += 1;
    this.save();
    return { coins, food };
  }

  /** Give a companion its name (uses one Name Tag). */
  namePet(key: string, name: string): void {
    const n = name.trim().replace(/\s+/g, " ");
    if (!this.inventory.has(key) || !Object.hasOwn(PETS, key)) throw new GameError("You do not have that companion.");
    if (!validName(n)) throw new GameError(`Pick a name of 1 to ${NAME_MAX} letters, numbers, spaces, - or '.`);
    if (this.inventory.count(items.NAME_TAG) < 1) throw new GameError("You need a Name Tag.");
    this.inventory.consume(items.NAME_TAG);
    const rec = this.pets[key] ?? (this.pets[key] = { ...newRecord(this.clock()), on: false });
    rec.name = n;
    this.save();
  }

  /** A very rare Name Tag (a companion that is looked after; the dice are the treats' own). */
  private nameTagDrop(boss: boolean): string | null {
    if (!this.activePet()) return null;
    if (this.treatRng() >= (boss ? 0.03 : 0.005)) return null;
    if (this.inventory.count(items.NAME_TAG) >= this.inventory.carry_limit(ITEMS[items.NAME_TAG])) return null;
    this.inventory.give(items.NAME_TAG, 1);
    return `Rare find: ${ITEMS[items.NAME_TAG].name}!`;
  }

  private earnBond(key: string, amount: number): void {
    if (pets.addBond(this.pets[key], amount, this.today())) this.petLevelUps.push({ name: this.pets[key].name || ITEMS[key].name, level: petLevel(this.pets[key].bond) });
  }

  /** Pets that grew a level since the last call, to be announced once. */
  takePetLevelUps(): { name: string; level: number }[] { const out = this.petLevelUps; this.petLevelUps = []; return out; }

  /** A fight ended: the companion that is being looked after cheers or sulks. */
  private petFightEnded(won: boolean): void {
    const key = this.petKey;
    const rec = this.activePet();
    if (!key || !rec) return;
    this.earnBond(key, pets.fightEnded(rec, PETS[key], won, this.clock()));
  }

  /** A rare treat for a companion that is looked after (the dice are separate from the fight's). */
  private treatDrop(boss: boolean): string | null {
    if (!this.activePet()) return null;
    if (this.treatRng() >= (boss ? 0.25 : 0.04)) return null;
    const fav = PETS[this.petKey as string]?.treats ?? [];
    const key = fav.length && this.treatRng() < 0.5 ? fav[0] : TREATS[Math.min(TREATS.length - 1, Math.floor(this.treatRng() * TREATS.length))];   // half of the finds are its favourite
    if (this.inventory.count(key) >= this.inventory.carry_limit(ITEMS[key])) return null;
    this.inventory.give(key, 1);
    return `Rare treat found: ${ITEMS[key].name}!`;
  }

  /**
   * A small find after a fight: rarely one of the cheapest consumables. Kept small on purpose so the shop still matters:
   * a low chance, and nothing drops while you already carry LOOT_CARRY of that kind.
   */
  monsterLoot(): string | null {
    if (this.treatRng() >= LOOT_CHANCE) return null;
    const pool = LOOT_ITEMS.filter((k) => ITEMS[k] && this.inventory.count(k) < Math.min(LOOT_CARRY, this.inventory.carry_limit(ITEMS[k])));
    if (!pool.length) return null;
    const key = pool[Math.min(pool.length - 1, Math.floor(this.treatRng() * pool.length))];
    this.inventory.give(key, 1);
    return `Found: ${ITEMS[key].name}!`;
  }

  /** Every monster kind with its record, in the order of the dungeons. */
  bestiaryList(): BestiaryEntry[] { return bestiaryEntries(this.bestiary); }

  /** Pat the companion. */
  patPet(): Reaction {
    const key = this.petKey;
    if (!key) throw new GameError("You have no companion.");
    this.syncPet();
    const r = pets.pat(this.pets[key], PETS[key], this.clock());
    this.earnBond(key, r.bond);
    this.save();
    return r;
  }

  // -- persistence ------------------------------------------------------------------------------
  save(): void {
    this.awardTitles();
    let fight: unknown = null;
    if (this.battle !== null && this.battle.state === ACTIVE && this.dungeon !== null) {
      fight = { dungeon: this.dungeon.key, room: this.room_index, monster_hp: this.battle.monster.hp };
    } else if (this.saved_fight) fight = this.saved_fight;
    try {
      this.repo.save({
        version: SCHEMA_VERSION, player: this.player.to_dict(), dungeons: this.progress, run: this.run, stats: this.stats,
        missed: this.missed.to_dict(), inventory: this.inventory.to_dict(), fight, titles: this.titles, limits: this.limits, pets: this.pets, event: this.event, bestiary: this.bestiary, hazard: this.hazardRun, listboss: this.list_boss,
      });
    } catch { /* a failed save must never crash the game */ }
  }
}
