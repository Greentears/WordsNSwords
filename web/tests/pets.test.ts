import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseWords } from "../src/core/deck";
import { loadExamples } from "../src/core/tables";
import * as pets from "../src/dungeon/pets";
import { GameError, GameManager, MemoryRepository, PETS, FOODS, ITEMS } from "../src/dungeon";

const read = (p: string) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const words = parseWords(read("../../tests/fixtures/pl-en/words.json"));
const examples = loadExamples(read("../../tests/fixtures/pl-en/examples.json"));
const H = 3_600_000;
/** 2026-01-15 at the given local hour. */
const at = (hour: number, extra = 0) => new Date(2026, 0, 15, hour, 0, 0).getTime() + extra;
function game(companion: string | null, food: Record<string, number> = {}, state: Record<string, unknown> = {}) {
  const clock = { now: at(12) };
  const inv = { items: { ...food }, owned: companion ? [companion] : [], equipped: companion ? { companion } : {} };
  const m = new GameManager({ words }, examples, new MemoryRepository({ version: 2, inventory: inv, ...state }), () => 0.5, () => "2026-01-15");
  m.clock = () => clock.now;
  return { m, clock };
}

test("every companion has care rules and every food exists", () => {
  for (const c of Object.values(ITEMS).filter((i) => i.slot === "companion")) assert.ok(PETS[c.key], c.key);
  for (const f of FOODS) assert.equal(ITEMS[f].effect, "pet_food");
  for (const p of Object.values(PETS)) for (const f of [...p.likes, ...p.dislikes]) assert.ok(FOODS.includes(f));
});

test("a pet nobody looked after keeps its old bonus; without a companion there is no pet screen", () => {
  assert.equal(game(null).m.petView(), null);
  const { m, clock } = game("shadow_cat");
  clock.now += 100 * H;
  assert.equal(m.pets["shadow_cat"], undefined);
});

test("hunger does not grow with time, only in fights, and the words change", () => {
  const { m, clock } = game("owl");
  assert.equal(m.petView()!.hunger, "Well fed");
  clock.now += 500 * H;
  assert.equal(m.petView()!.hunger, "Well fed", "time alone never makes it hungry");
  assert.equal(pets.fightHunger(pets.PETS.owl), 2.4, "a fight costs 0.4 x its appetite");
  const rec = m.pets["owl"];
  rec.satiety = 70;
  for (let i = 0; i < 7; i++) pets.fightEnded(rec, pets.PETS.owl, i % 2 === 0, clock.now);   // won or lost, it gets hungrier
  assert.ok(Math.abs(rec.satiety - 53.2) < 1e-9);
  assert.equal(m.petView()!.hunger, "Peckish");
  for (let i = 0; i < 40; i++) pets.fightEnded(rec, pets.PETS.owl, true, clock.now);
  assert.equal(rec.satiety, 0, "never below zero");
  assert.equal(m.petView()!.hunger, "Starving");
});

test("feeding: a liked food pleases, a disliked one does not, an eaten-up pet can be overfed", () => {
  const { m, clock } = game("shadow_cat", { pet_fish: 5, pet_greens: 5 });
  m.petView();
  m.pets["shadow_cat"].satiety = 28;        // hunger only comes from fights: set it by hand
  assert.equal(m.petView()!.hunger, "Hungry");
  const liked = m.feedPet("pet_fish");
  assert.equal(liked.kind, "love");
  assert.equal(m.inventory.count("pet_fish"), 4);
  assert.ok(m.petView()!.notes.includes("likes:pet_fish"));
  const bad = m.feedPet("pet_greens");
  assert.equal(bad.kind, "refuse");
  assert.ok(m.petView()!.notes.includes("dislikes:pet_greens"));
  for (let i = 0; i < 3; i++) m.feedPet("pet_fish");
  assert.equal(m.petView()!.hunger, "Stuffed");
  assert.ok(m.petView()!.notes.includes("stuffed"));
  assert.throws(() => m.feedPet("pet_seeds"), GameError);
});

test("a turtle and a dragon take a big meal better than a cat", () => {
  const cat = game("shadow_cat", { pet_fish: 9 }), turtle = game("stone_turtle", { pet_greens: 9 });
  cat.m.petView(); turtle.m.petView();
  for (let i = 0; i < 3; i++) { cat.m.feedPet("pet_fish"); turtle.m.feedPet("pet_greens"); }   // 70 + 90 = 160 vs the 115 / 150 limits
  assert.equal(cat.m.petView()!.hunger, "Stuffed");
  assert.equal(turtle.m.petView()!.hunger, "Stuffed");          // 160 > 150 too
  const t2 = game("stone_turtle", { pet_greens: 9 }); t2.m.petView();
  for (let i = 0; i < 2; i++) t2.m.feedPet("pet_greens");       // 130: stuffed for others, fine for a turtle
  assert.equal(t2.m.petView()!.hunger, "Full");
  const c2 = game("shadow_cat", { pet_fish: 9 }); c2.m.petView();
  for (let i = 0; i < 2; i++) c2.m.feedPet("pet_fish");
  assert.equal(c2.m.petView()!.hunger, "Stuffed");
});

test("petting: the right time of day and the right amount make it happy, too much annoys it", () => {
  const night = game("shadow_cat"); night.clock.now = at(23); night.m.petView();
  assert.equal(night.m.patPet().kind, "like");                  // cat at night: the first pat is a short one
  assert.equal(night.m.patPet().kind, "love");                  // the second is what it wants
  assert.ok(night.m.petView()!.notes.includes("time:night"));
  const day = game("shadow_cat"); day.clock.now = at(14); day.m.petView();
  assert.equal(day.m.patPet().kind, "ignore");                  // the same pet at noon
  const turtle = game("stone_turtle"); turtle.m.petView();
  assert.notEqual(turtle.m.patPet().kind, "flinch");
  assert.equal(turtle.m.patPet().kind, "flinch");               // a turtle likes one pat
  assert.equal(turtle.m.patPet().kind, "enough");
  assert.ok(turtle.m.petView()!.notes.includes("over"));
  turtle.clock.now += 20 * 60_000;                              // a quiet while later it is fine again
  assert.notEqual(turtle.m.patPet().kind, "flinch");
});

test("mood sets the tier: an annoyed pet is grumpy or sulking, and it recovers by itself", () => {
  const { m, clock } = game("stone_turtle");
  m.petView();
  for (let i = 0; i < 8; i++) m.patPet();                       // far too much
  const v = m.petView()!;
  assert.equal(v.mood, "Sulking");
  assert.equal(m.petView()!.tier, "sulking");
  clock.now += 5 * H;
  assert.equal(m.petView()!.tier, "grumpy", "time heals it");
});

test("tiers change the companion's bonus; a sulking pet costs XP and coins", () => {
  const b = { heal_on_correct: 3, bonus_damage: 5, dodge_pct: 20, xp_pct: 15, coin_pct: 15, start_ward: true };
  assert.deepEqual(pets.adjust(b, "content"), b);
  assert.deepEqual(pets.adjust(b, "thriving"), { heal_on_correct: 4, bonus_damage: 6, dodge_pct: 25, xp_pct: 19, coin_pct: 19, start_ward: true });
  assert.deepEqual(pets.adjust(b, "grumpy"), { heal_on_correct: 2, bonus_damage: 3, dodge_pct: 10, xp_pct: 8, coin_pct: 8, start_ward: false });
  assert.deepEqual(pets.adjust(b, "sulking"), { heal_on_correct: 0, bonus_damage: 0, dodge_pct: 0, xp_pct: -10, coin_pct: -10, start_ward: false });
});

test("time passes only for the pet that is with you", () => {
  const { m, clock } = game("owl", {}, {});
  m.inventory.owned.add("pixie"); m.inventory.counts = m.inventory.counts ?? {};
  m.petView();
  m.equip("pixie");
  clock.now += 40 * H;
  m.petView();                                                  // pixie: 70 - 400 -> starving
  m.equip("owl");
  assert.equal(m.petView()!.hunger, "Well fed", "the owl waited in the bag");
});

test("pet records are saved and cleaned", () => {
  const { m } = game("owl", { pet_seeds: 2 });
  m.petView(); m.feedPet("pet_seeds");
  const repo = (m as unknown as { repo: MemoryRepository }).repo;
  const again = new GameManager({ words }, examples, repo, () => 0.5, () => "2026-01-15");
  assert.ok(again.pets["owl"].notes.includes("likes:pet_seeds"));
  assert.deepEqual(pets.cleanPets({ owl: { satiety: "x", mood: 999, notes: [1, "a"] }, nobody: {} }).owl.mood, 100);
  assert.deepEqual(Object.keys(pets.cleanPets({ nobody: {} })), []);
});

test("pet food is for pets: not usable in a fight, not listed among the fight items", () => {
  const { m } = game("owl", { pet_seeds: 3 });
  assert.equal(m.usable_items().length, 0);
  assert.equal(m.use_item("pet_seeds").ok, false);
});

// ------------------------------------------------------------------------------------------ phase 2
test("levels: the bond decides the level and the level raises the bonus", () => {
  assert.deepEqual([0, 24, 25, 69, 70, 139, 140, 249, 250, 9999].map(pets.petLevel), [1, 1, 2, 2, 3, 3, 4, 4, 5, 5]);
  const b = { heal_on_correct: 3, bonus_damage: 10, dodge_pct: 20, xp_pct: 15, coin_pct: 15, start_ward: true };
  assert.deepEqual(pets.adjust(b, "content", 1), b);
  assert.deepEqual(pets.adjust(b, "content", 5), { heal_on_correct: 5, bonus_damage: 16, dodge_pct: 32, xp_pct: 24, coin_pct: 24, start_ward: true });
  assert.equal(pets.adjust(b, "thriving", 5).bonus_damage, 20);                      // 10 * 1.25 * 1.6
  assert.equal(pets.adjust(b, "grumpy", 5).bonus_damage, 8);
  assert.equal(pets.adjust(b, "sulking", 5).bonus_damage, 0, "a sulking pet gives nothing, however loved");
});

test("bond grows with care, at most 25 a day, and the level-up is announced once", () => {
  const { m, clock } = game("pixie", { pet_nectar: 9 });
  m.petView();
  assert.equal(m.petView()!.level, 1);
  const rec = m.pets["pixie"];
  rec.bond = 20; rec.bondDay = "2026-01-15"; rec.bondToday = 0;
  m.feedPet("pet_nectar");                                   // liked: +3
  m.patPet(); m.patPet(); m.patPet();                        // pixie wants 3 or more pats: each worth a point or two
  assert.equal(m.petView()!.level, 2);
  assert.deepEqual(m.takePetLevelUps(), [{ name: "Pixie", level: 2 }]);
  assert.deepEqual(m.takePetLevelUps(), []);
  rec.bondToday = 25;
  const before = rec.bond;
  clock.now += 60_000;
  m.patPet();
  assert.equal(rec.bond, before, "the daily cap is reached");
});

test("treats: a favourite raises mood and bond most, and it is a small meal", () => {
  const { m } = game("owl", { pet_sunleaf: 1, pet_jerky: 1 });
  m.petView();
  const rec = m.pets["owl"];
  rec.mood = -50; rec.satiety = 20;
  const fav = m.feedPet("pet_sunleaf");
  assert.equal(fav.kind, "love");
  assert.equal(rec.bond, 10);
  assert.equal(rec.mood, -15);
  assert.equal(rec.satiety, 30);
  assert.ok(m.petView()!.notes.includes("treat:pet_sunleaf"));
  const other = m.feedPet("pet_jerky");
  assert.equal(other.kind, "like");
  assert.equal(rec.bond, 15);
  assert.equal(m.petView()!.treats.length, 0, "the treats are used up");
});

test("a pet that is looked after cheers when you win and sulks when you lose", () => {
  const { m } = game("hawk");
  m.petView();
  const rec = m.pets["hawk"];
  rec.mood = 0;
  (m as unknown as { petFightEnded(w: boolean): void }).petFightEnded(true);
  assert.equal(rec.mood, 3); assert.equal(rec.bond, 1);
  (m as unknown as { petFightEnded(w: boolean): void }).petFightEnded(false);
  assert.equal(rec.mood, -3);
  rec.mood = -20;
  (m as unknown as { petFightEnded(w: boolean): void }).petFightEnded(true);
  assert.equal(rec.bond, 1, "a restless pet does not bond over a win");
});

test("treat drops: only for a pet that is looked after, on their own dice", () => {
  const none = game("owl");
  const drop = (g: ReturnType<typeof game>, boss: boolean) => (g.m as unknown as { treatDrop(b: boolean): string | null }).treatDrop(boss);
  none.m.treatRng = () => 0;
  assert.equal(drop(none, true), null, "nobody opened the pet screen yet");
  none.m.petView();
  none.m.treatRng = () => 0.5;
  assert.equal(drop(none, false), null, "the normal chance is small");
  assert.ok(drop(none, true) === null, "0.5 misses the boss chance too");
  const seq = (...v: number[]) => { let i = 0; none.m.treatRng = () => v[i++ % v.length]; };
  seq(0.01, 0.1);                                                // a find, and the favourite wins the coin flip
  assert.equal(drop(none, false), "Rare treat found: Sunleaf!");
  assert.equal(none.m.inventory.count("pet_sunleaf"), 1);
  seq(0.01, 0.9, 0.5);                                           // a find, no favourite, the dice pick the third kind
  assert.equal(drop(none, false), "Rare treat found: Dragon Jerky!");
  none.m.inventory.counts.pet_jerky = 5; seq(0.01, 0.9, 0.5);
  assert.equal(drop(none, false), null, "a full stack takes no more");
});

test("old pet saves load: bond and the day counter are filled in", () => {
  const c = pets.cleanPets({ owl: { satiety: 50, mood: 3, updated: 5, on: true } });
  assert.equal(c.owl.bond, 0); assert.equal(c.owl.bondToday, 0); assert.equal(c.owl.bondDay, "");
});

// ------------------------------------------------------------------------------------------ phase 3
test("care center: the pet is taken off, its needs stand still, and collecting costs coins (capped)", () => {
  const { m, clock } = game("owl");
  m.petView();
  m.player.coins = 1000;
  m.leaveAtCenter("owl");
  assert.equal(m.petKey, null, "it is no longer your companion");
  assert.equal(m.centerList()[0].where, "center");
  assert.throws(() => m.equip("owl"), GameError);
  assert.throws(() => m.sell("owl"), GameError);
  clock.now += 30 * H;                                           // a day and a bit: two started days
  assert.deepEqual([m.centerList()[0].days, m.centerList()[0].fee], [2, 20]);
  clock.now += 40 * 24 * H;                                      // a long holiday: the fee stops growing
  assert.equal(m.centerList()[0].fee, 70);
  assert.equal(m.collectFromCenter("owl"), 70);
  assert.equal(m.player.coins, 930);
  assert.equal(m.centerList()[0].where, "stash");
  m.equip("owl");
  const v = m.petView()!;
  assert.equal(v.hunger, "Well fed");
  assert.equal(v.mood, "Calm", "calm and fed, not thriving");
});

test("care center: not enough coins, and a pet that is not there", () => {
  const { m } = game("pixie");
  m.petView();
  m.leaveAtCenter("pixie");
  m.player.coins = 5;
  assert.throws(() => m.collectFromCenter("pixie"), /Not enough coins/);
  assert.throws(() => m.collectFromCenter("owl"), GameError);
  assert.throws(() => m.leaveAtCenter("pixie"), GameError);
  assert.throws(() => m.leaveAtCenter("hawk"), GameError, "you do not own it");
});

test("a pet in the stash or the center keeps its bond and name", () => {
  const { m } = game("hawk", {}, {});
  m.petView();
  m.pets["hawk"].bond = 80; m.pets["hawk"].name = "Sky";
  m.leaveAtCenter("hawk");
  m.player.coins = 100;
  m.collectFromCenter("hawk");
  m.equip("hawk");
  assert.equal(m.petView()!.level, 3);
  assert.equal(m.petView()!.custom, "Sky");
  assert.equal(m.centerList()[0].name, "Sky");
});

test("name tag: needs a tag, a valid name, and is used up", () => {
  const { m } = game("shadow_cat", { name_tag: 2 });
  assert.throws(() => m.namePet("shadow_cat", ""), GameError);
  assert.throws(() => m.namePet("shadow_cat", "x".repeat(15)), GameError);
  assert.throws(() => m.namePet("shadow_cat", "<b>"), GameError);
  assert.equal(m.inventory.count("name_tag"), 2, "a refused name costs nothing");
  m.namePet("shadow_cat", "  Mochi  ");
  assert.equal(m.inventory.count("name_tag"), 1);
  assert.equal(m.petView()!.custom, "Mochi");
  m.namePet("shadow_cat", "Zażółć-1");                            // letters of any language, digits, - and spaces; a second tag renames
  assert.equal(m.petView()!.custom, "Zażółć-1");
  assert.throws(() => m.namePet("shadow_cat", "Mochi"), /Name Tag/);
  assert.throws(() => m.namePet("hawk", "Sky"), GameError, "not your pet");
  assert.equal(pets.validName("O'Neil"), true);
  assert.equal(pets.validName(" a"), false);
});

test("a named pet is announced by its name and the name tag is for sale", () => {
  const { m } = game("pixie", { name_tag: 1 });
  m.namePet("pixie", "Tink");
  m.petView();
  m.pets["pixie"].bond = 24; m.pets["pixie"].bondDay = "2026-01-15"; m.pets["pixie"].bondToday = 0;
  m.pets["pixie"].mood = 0;
  (m as unknown as { earnBond(k: string, n: number): void }).earnBond("pixie", 3);
  assert.deepEqual(m.takePetLevelUps(), [{ name: "Tink", level: 2 }]);
  assert.ok(m.shop().some((e) => e.item.key === "name_tag"));
  assert.equal(m.usable_items().length, 0);
});

test("name tag drops: very rare, only for a pet that is looked after", () => {
  const g = game("owl");
  const drop = (boss: boolean) => (g.m as unknown as { nameTagDrop(b: boolean): string | null }).nameTagDrop(boss);
  g.m.treatRng = () => 0;
  assert.equal(drop(true), null, "not looked after yet");
  g.m.petView();
  assert.equal(drop(false), "Rare find: Name Tag!");
  g.m.treatRng = () => 0.01;
  assert.equal(drop(false), null);                               // 1% misses the 0.5% chance
  assert.equal(drop(true), "Rare find: Name Tag!");              // and meets the boss's 3%
});

test("old pet saves get a name and a center field", () => {
  const c = pets.cleanPets({ owl: { satiety: 50, mood: 3, updated: 5, on: true, name: "<x>" } });
  assert.equal(c.owl.name, ""); assert.equal(c.owl.center, 0);
});

// ------------------------------------------------------------------------------------------ phase 4
test("gifts: a pet in good shape leaves one every 12 hours (8 when thriving), never when hungry or upset", () => {
  const { m, clock } = game("owl", { pet_seeds: 3 });
  m.petView();
  assert.equal(m.petView()!.gift, false, "not on the first visit");
  clock.now += 11 * H;
  m.pets["owl"].satiety = 4; m.pets["owl"].mood = -40;         // starving and unhappy (hunger only comes from fights)
  m.feedPet("pet_seeds");                                       // a meal helps
  clock.now += 1 * H;                                           // 12 hours, but still only peckish and unhappy
  assert.equal(m.petView()!.gift, false);
  m.pets["owl"].satiety = 70; m.pets["owl"].mood = 10;
  assert.equal(m.petView()!.gift, true);
  m.treatRng = () => 0.9;                                       // coins
  m.player.coins = 0;
  const g = m.collectGift();
  assert.deepEqual(g, { coins: 15, food: null });
  assert.equal(m.player.coins, 15);
  assert.equal(m.pets["owl"].gifts, 1);
  assert.equal(m.petView()!.gift, false);
  assert.throws(() => m.collectGift(), GameError);
  m.pets["owl"].mood = 70;                                      // thriving: sooner, and more
  clock.now += 9 * H; m.petView(); m.pets["owl"].satiety = 70; m.pets["owl"].mood = 70;
  m.pets["owl"].giftAt = clock.now - 1;                         // (it was set after the 12h gift: force it for the next one)
  assert.equal(m.collectGift().coins, 23);                      // 15 * 1.5 rounded
  assert.equal(m.pets["owl"].giftAt - clock.now, 8 * H);
});

test("gifts: sometimes food (the favourite when thriving), coins when the bag is full", () => {
  const { m, clock } = game("owl");
  m.petView();
  clock.now += 13 * H;
  m.petView();
  Object.assign(m.pets["owl"], { satiety: 70, mood: 70, giftAt: clock.now - 1 });
  let n = 0; m.treatRng = () => (n++ === 0 ? 0.1 : 0.5);
  assert.deepEqual(m.collectGift(), { coins: 0, food: "pet_seeds" });
  assert.equal(m.inventory.count("pet_seeds"), 1);
  m.pets["owl"].giftAt = clock.now - 1; m.inventory.counts.pet_seeds = 10; n = 0;
  assert.equal(m.collectGift().food, null, "a full stack gives coins");
});

test("a pet that was away gets its first gift a few hours after it comes back, not at once", () => {
  const { m, clock } = game("owl");
  m.petView();
  m.inventory.owned.add("pixie");
  m.equip("pixie");
  clock.now += 100 * H;
  m.equip("owl");
  assert.equal(m.pets["owl"].giftAt >= clock.now + 4 * H, true);
});

test("the stable: several pets, each with its own state; take one along and the others wait", () => {
  const { m, clock } = game("owl");
  m.petView();
  m.inventory.owned.add("hawk");
  assert.deepEqual(m.centerList().map((e) => [e.key, e.where]).sort(), [["hawk", "stash"], ["owl", "with you"]]);
  m.equip("hawk");
  assert.equal(m.petKey, "hawk");
  clock.now += 20 * H;
  assert.equal(m.centerList().find((e) => e.key === "owl")!.where, "stash");
});

test("pet titles: levels, a name, a collection and gifts", async () => {
  const { TITLES, earnedTitles } = await import("../src/dungeon/titles");
  const ctx = { level: 1, stats: {}, best_streak: 0, completed: () => false, tower_best: 0, pet_level: 1, named: false, companions: 0, gifts: 0, bestiary: 0 };
  const has = (c: typeof ctx) => earnedTitles(c).filter((k) => ["pet_friend", "beastmaster", "name_giver", "collector", "gift_receiver"].includes(k));
  assert.deepEqual(has(ctx), []);
  assert.deepEqual(has({ ...ctx, pet_level: 3 }), ["pet_friend"]);
  assert.deepEqual(has({ ...ctx, pet_level: 5, named: true, companions: 3, gifts: 10 }), ["pet_friend", "beastmaster", "name_giver", "collector", "gift_receiver"]);
  assert.equal(TITLES.length, 24);
  const { m } = game("owl", { name_tag: 1 });
  m.namePet("owl", "Hoot");
  assert.ok(m.titles.earned.includes("name_giver"));
  assert.ok(m.takeNewTitles().includes("name_giver"));
});
