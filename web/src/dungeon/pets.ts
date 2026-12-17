// Pet care: a companion gets hungry, has a mood, likes or dislikes being petted and fed in its own way.
// Nothing here is shown as a number: the screen only has words, and the player works out what each pet likes.
// Pure rules (no UI, no clock of its own): the manager passes the time in.

export type Tier = "thriving" | "content" | "grumpy" | "sulking";
export type When = "any" | "night" | "morning" | "day";

export interface PetSpec {
  key: string;
  blurb: string;                    // a hint of its behaviour, never its needs spelled out
  decay: number;                    // how hungry it gets: a fight costs 0.4 x this much satiety (time costs nothing)
  tolerance: number;                // above this satiety it is stuffed (some pets take a big meal well)
  likes: string[]; dislikes: string[];   // food keys
  min: number; max: number;         // taps it enjoys within TAP_WINDOW (more than max annoys it)
  when: When;                       // the time of day it likes to be petted
  treats: string[];                 // favourite treats (rare drops)
}

export const FOODS = ["pet_seeds", "pet_fish", "pet_meat", "pet_greens", "pet_nectar"];
export const TREATS = ["pet_honeycomb", "pet_moonfish", "pet_jerky", "pet_sunleaf"];   // rare monster drops
export const LEVEL_AT = [0, 25, 70, 140, 250];                  // bond needed for level 1..5
export const LEVEL_MULT = [1, 1.15, 1.3, 1.45, 1.6];           // the companion's bonus grows with its level
export const BOND_WORDS = ["Wary", "Familiar", "Friendly", "Devoted", "Inseparable"];
export const CENTER_FEE = 10, CENTER_MAX_DAYS = 7;              // coins per started day, charged for 7 days at most
export const NAME_MAX = 14;
export const GIFT_HOURS = 12, GIFT_HOURS_THRIVING = 8;          // a pet in good shape leaves a gift this often
export const validName = (n: string): boolean => n.length >= 1 && n.length <= NAME_MAX && /^[\p{L}\p{N}][\p{L}\p{N} '\-]*$/u.test(n);
export const BOND_PER_DAY = 25;                                // care counts for this much bond a day at most
export const petLevel = (bond: number): number => LEVEL_AT.reduce((lv, need, i) => (bond >= need ? i + 1 : lv), 1);
export const FOOD_SATIETY = 30, DISLIKED_SATIETY = 15, MAX_SATIETY = 160, START_SATIETY = 70, TAP_WINDOW = 10 * 60_000;
const MAX_HOURS = 72;               // a long break makes it hungry, never worse than that

export const PETS: Record<string, PetSpec> = {
  pixie: { key: "pixie", blurb: "A restless sprite that hates being ignored. It sparkles when it is the centre of attention.",
    decay: 10, tolerance: 115, likes: ["pet_nectar"], dislikes: ["pet_meat", "pet_fish"], min: 3, max: 8, when: "any", treats: ["pet_honeycomb"] },
  hawk: { key: "hawk", blurb: "Proud and sharp-eyed. It tolerates a quick pat in the daylight and not much more.",
    decay: 8, tolerance: 115, likes: ["pet_meat"], dislikes: ["pet_greens", "pet_nectar"], min: 1, max: 2, when: "day", treats: ["pet_jerky"] },
  owl: { key: "owl", blurb: "Sleepy and wise. It comes alive when the day is just beginning.",
    decay: 6, tolerance: 115, likes: ["pet_seeds"], dislikes: ["pet_nectar"], min: 1, max: 3, when: "morning", treats: ["pet_sunleaf"] },
  shadow_cat: { key: "shadow_cat", blurb: "Aloof by day. Something changes in it when the lights go out.",
    decay: 7, tolerance: 115, likes: ["pet_fish"], dislikes: ["pet_greens", "pet_nectar"], min: 2, max: 4, when: "night", treats: ["pet_moonfish"] },
  stone_turtle: { key: "stone_turtle", blurb: "Slow, shy and patient. It would rather be left in peace, and it never turns down a meal.",
    decay: 4, tolerance: 150, likes: ["pet_greens"], dislikes: ["pet_meat", "pet_fish"], min: 1, max: 1, when: "any", treats: ["pet_sunleaf"] },
  baby_dragon: { key: "baby_dragon", blurb: "Clumsy, loud and always hungry. It loves rough play.",
    decay: 9, tolerance: 140, likes: ["pet_meat"], dislikes: ["pet_greens"], min: 3, max: 10, when: "day", treats: ["pet_honeycomb"] },
};

export interface PetRecord {
  satiety: number; mood: number; updated: number;   // mood -100..100, `updated` = ms timestamp of the last calculation
  taps: number[];                                   // timestamps of recent pats
  notes: string[];                                  // what the player has found out (see noteText in the UI)
  on: boolean;                                      // is it with the player (time passes only then)
  bond: number; bondDay: string; bondToday: number; // the bond grows with care (at most BOND_PER_DAY a day)
  name: string;                                     // the name the player gave it ("" = none)
  center: number;                                   // ms timestamp it was left at the care center (0 = not there)
  giftAt: number; gifts: number;                    // when it can leave its next gift (0 = not set yet) and how many it has left
}
export const newRecord = (now: number): PetRecord => ({ satiety: START_SATIETY, mood: 10, updated: now, taps: [], notes: [], on: true, bond: 0, bondDay: "", bondToday: 0, name: "", center: 0, giftAt: now + GIFT_HOURS * 3_600_000, gifts: 0 });

// ---------------------------------------------------------------- words for the screen
/** The satiety a fight costs a companion that is with the player. */
export const fightHunger = (spec: PetSpec): number => Math.round(spec.decay * 4) / 10;

export const hungerWord = (satiety: number, tolerance: number): string =>
  satiety < 10 ? "Starving" : satiety < 30 ? "Hungry" : satiety < 55 ? "Peckish" : satiety < 85 ? "Well fed" : satiety <= tolerance ? "Full" : "Stuffed";
export const moodWord = (mood: number): string =>
  mood >= 60 ? "Delighted" : mood >= 40 ? "Happy" : mood >= 0 ? "Calm" : mood >= -30 ? "Restless" : "Sulking";
export const tierOf = (mood: number): Tier => (mood >= 40 ? "thriving" : mood >= 0 ? "content" : mood >= -30 ? "grumpy" : "sulking");
export const TIER_NOTE: Record<Tier, string> = {
  thriving: "Bonus boosted", content: "Bonus active", grumpy: "Bonus reduced", sulking: "Sulking: no bonus, and fights pay 10% less",
};

export function period(now: number): Exclude<When, "any"> {
  const h = new Date(now).getHours();
  return h >= 21 || h < 5 ? "night" : h < 9 ? "morning" : "day";
}

/** Where its mood is heading for a given belly: hungry or stuffed pets sour. */
const baseline = (satiety: number, spec: PetSpec, bond: number): number =>
  satiety < 10 ? -60 : satiety < 30 ? -30 : satiety < 55 ? 0 : satiety <= spec.tolerance ? 25 + 4 * (petLevel(bond) - 1) : -40;

/** Bring a record up to `now`: its mood drifts towards its belly. Hunger does not change with time, only in fights. */
export function advance(rec: PetRecord, spec: PetSpec, now: number): void {
  const hours = Math.min(MAX_HOURS, Math.max(0, (now - rec.updated) / 3_600_000));
  rec.updated = now;
  if (hours <= 0) return;
  const target = baseline(rec.satiety, spec, rec.bond);
  const step = 10 * hours;
  rec.mood = rec.mood < target ? Math.min(target, rec.mood + step) : Math.max(target, rec.mood - step);
  rec.taps = rec.taps.filter((t) => now - t <= TAP_WINDOW);
}

export interface Reaction { kind: "love" | "like" | "meh" | "ignore" | "flinch" | "enough" | "refuse"; message: string; bond: number }
const MESSAGES: Record<Reaction["kind"], string> = {
  love: "{} loves it!", like: "{} seems to enjoy it.", meh: "{} puts up with it.", ignore: "{} barely notices you.",
  flinch: "{} flinches away.", enough: "{} has had enough!", refuse: "{} sniffs it and turns away.",
};
const noteOnce = (rec: PetRecord, note: string): void => { if (!rec.notes.includes(note)) rec.notes.push(note); };

/** One pat. */
export function pat(rec: PetRecord, spec: PetSpec, now: number): Reaction {
  advance(rec, spec, now);
  rec.taps.push(now);
  const n = rec.taps.length;
  const timeOk = spec.when === "any" || period(now) === spec.when;
  let delta: number;
  let kind: Reaction["kind"];
  if (n > spec.max) {
    delta = -12;
    kind = n === spec.max + 1 ? "flinch" : "enough";
    noteOnce(rec, "over");
  } else {
    const base = n >= spec.min ? 9 : 4;
    delta = Math.round(base * (timeOk ? 1.5 : 0.2));
    kind = !timeOk ? "ignore" : delta >= 12 ? "love" : delta >= 6 ? "like" : "meh";
    if (timeOk && spec.when !== "any" && delta >= 6) noteOnce(rec, "time:" + spec.when);
    if (n >= 5 && delta >= 6) noteOnce(rec, "attention");
  }
  rec.mood = Math.max(-100, Math.min(100, rec.mood + delta));
  return { kind, message: MESSAGES[kind], bond: kind === "love" ? 2 : kind === "like" ? 1 : 0 };
}

/** One meal. */
export function feed(rec: PetRecord, spec: PetSpec, food: string, now: number): Reaction {
  advance(rec, spec, now);
  const liked = spec.likes.includes(food), disliked = spec.dislikes.includes(food);
  const wasStuffed = rec.satiety > spec.tolerance;
  rec.satiety = Math.min(MAX_SATIETY, rec.satiety + (disliked ? DISLIKED_SATIETY : FOOD_SATIETY));
  let delta = liked ? 15 : disliked ? -15 : 0;
  if (liked) noteOnce(rec, "likes:" + food);
  if (disliked) noteOnce(rec, "dislikes:" + food);
  if (rec.satiety > spec.tolerance) {
    delta -= wasStuffed ? 15 : 10;
    noteOnce(rec, "stuffed");
  } else if (rec.satiety > 115) noteOnce(rec, "robust");
  rec.mood = Math.max(-100, Math.min(100, rec.mood + delta));
  const kind: Reaction["kind"] = wasStuffed ? "refuse" : liked ? "love" : disliked ? "refuse" : "like";
  return { kind, message: MESSAGES[kind], bond: wasStuffed || disliked || rec.satiety > spec.tolerance ? 0 : liked ? 3 : 1 };
}

/** A rare treat: a little food, a lot of joy, and more still if it is the pet's favourite. */
export function treat(rec: PetRecord, spec: PetSpec, food: string, now: number): Reaction {
  advance(rec, spec, now);
  const fav = spec.treats.includes(food);
  rec.satiety = Math.min(MAX_SATIETY, rec.satiety + 10);
  rec.mood = Math.max(-100, Math.min(100, rec.mood + (fav ? 35 : 20)));
  if (fav) noteOnce(rec, "treat:" + food);
  return { kind: fav ? "love" : "like", message: MESSAGES[fav ? "love" : "like"], bond: fav ? 10 : 5 };
}

/** A fight is over: winning cheers a pet that is in a good state, losing upsets it. Returns the bond earned. */
export function fightEnded(rec: PetRecord, spec: PetSpec, won: boolean, now: number): number {
  advance(rec, spec, now);
  rec.satiety = Math.max(0, rec.satiety - fightHunger(spec));
  if (!won) { rec.mood = Math.max(-100, rec.mood - 6); return 0; }
  const good = rec.mood >= 0;
  rec.mood = Math.min(100, rec.mood + 3);
  return good ? 1 : 0;
}

/** Add bond (capped per day). Returns true when the pet went up a level. */
export function addBond(rec: PetRecord, amount: number, day: string): boolean {
  if (rec.bondDay !== day) { rec.bondDay = day; rec.bondToday = 0; }
  const gain = Math.max(0, Math.min(amount, BOND_PER_DAY - rec.bondToday));
  if (gain <= 0) return false;
  const before = petLevel(rec.bond);
  rec.bondToday += gain;
  rec.bond += gain;
  return petLevel(rec.bond) > before;
}

/** The companion's bonuses, changed by how it feels. Returns the numbers the fights use. */
export interface PetBonus { heal_on_correct: number; bonus_damage: number; dodge_pct: number; xp_pct: number; coin_pct: number; start_ward: boolean }
export function adjust(b: PetBonus, tier: Tier, level = 1): PetBonus {
  const lm = LEVEL_MULT[Math.max(1, Math.min(5, level)) - 1];
  const scale = (f: number) => (n: number) => Math.round(n * f * lm);
  if (tier === "content") return level <= 1 ? b : { ...b, heal_on_correct: scale(1)(b.heal_on_correct), bonus_damage: scale(1)(b.bonus_damage), dodge_pct: scale(1)(b.dodge_pct), xp_pct: scale(1)(b.xp_pct), coin_pct: scale(1)(b.coin_pct) };
  if (tier === "thriving") {
    const up = scale(1.25);
    return { ...b, heal_on_correct: up(b.heal_on_correct), bonus_damage: up(b.bonus_damage), dodge_pct: up(b.dodge_pct), xp_pct: up(b.xp_pct), coin_pct: up(b.coin_pct) };
  }
  if (tier === "grumpy") {
    const half = scale(0.5);
    return { heal_on_correct: half(b.heal_on_correct), bonus_damage: half(b.bonus_damage), dodge_pct: half(b.dodge_pct), xp_pct: half(b.xp_pct), coin_pct: half(b.coin_pct), start_ward: false };
  }
  return { heal_on_correct: 0, bonus_damage: 0, dodge_pct: 0, xp_pct: -10, coin_pct: -10, start_ward: false };
}

/** What staying at the care center costs after `ms` milliseconds (every started day counts, up to a cap). */
export function centerFee(ms: number): { days: number; fee: number } {
  const days = Math.max(1, Math.ceil(Math.max(0, ms) / 86_400_000));
  return { days, fee: Math.min(days, CENTER_MAX_DAYS) * CENTER_FEE };
}

/** A gift is waiting when the time has come and the pet is content, fed and not stuffed. */
export const giftReady = (rec: PetRecord, spec: PetSpec, now: number): boolean =>
  rec.giftAt > 0 && now >= rec.giftAt && rec.mood >= 0 && rec.satiety >= 30 && rec.satiety <= spec.tolerance;

/** Back from the care center: fed and calm, but not thriving. */
export function collect(rec: PetRecord, now: number): void {
  rec.center = 0; rec.on = false; rec.updated = now; rec.taps = [];
  rec.satiety = Math.max(rec.satiety, 70);
  rec.mood = 10;
}

/** Saved records, cleaned. */
export function cleanPets(data: unknown): Record<string, PetRecord> {
  const out: Record<string, PetRecord> = {};
  if (typeof data !== "object" || data === null) return out;
  const num = (v: unknown, lo: number, hi: number, d: number) => (typeof v === "number" && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d);
  for (const [k, v] of Object.entries(data as Record<string, unknown>)) {
    if (!Object.hasOwn(PETS, k) || typeof v !== "object" || v === null) continue;
    const r = v as Record<string, unknown>;
    out[k] = {
      satiety: num(r.satiety, 0, MAX_SATIETY, START_SATIETY), mood: num(r.mood, -100, 100, 0), updated: num(r.updated, 0, 8.64e15, 0),
      taps: Array.isArray(r.taps) ? r.taps.filter((x): x is number => typeof x === "number").slice(-20) : [],
      notes: Array.isArray(r.notes) ? r.notes.filter((x): x is string => typeof x === "string").slice(0, 30) : [], on: r.on === true,
      bond: num(r.bond, 0, 1e6, 0), bondDay: typeof r.bondDay === "string" ? r.bondDay.slice(0, 10) : "", bondToday: num(r.bondToday, 0, BOND_PER_DAY, 0),
      name: typeof r.name === "string" && validName(r.name) ? r.name : "", center: num(r.center, 0, 8.64e15, 0), giftAt: num(r.giftAt, 0, 8.64e15, 0), gifts: num(r.gifts, 0, 1e6, 0),
    };
  }
  return out;
}
