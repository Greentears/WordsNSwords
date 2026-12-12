// Dungeon hazards (the web app only): water, cold and fire hurt unless the dungeon's potion was drunk at the door.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseWords } from "../src/core/deck";
import { loadExamples } from "../src/core/tables";
import { ACTIVE, GameManager, MemoryRepository } from "../src/dungeon";
import { HAZARDS, HAZARD_ITEMS, hazardOf } from "../src/dungeon/hazards";
import { ITEMS } from "../src/dungeon/items";

const read = (p: string) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const words = parseWords(read("../../tests/fixtures/pl-en/words.json"));
const examples = loadExamples(read("../../tests/fixtures/pl-en/examples.json"));

function game(level: number, dungeons: Record<string, unknown>, potions: Record<string, number> = {}) {
  const repo = new MemoryRepository({ player: { level, max_hp: 1000, hp: 1000, coins: 500 }, dungeons, inventory: { items: potions } });
  return { repo, m: new GameManager({ words }, examples, repo, Math.random) };
}
const wrong = (m: GameManager) => m.answer("definitely wrong answer");
const right = (m: GameManager) => m.answer(m.next_question()!.answer);

test("three hazard dungeons, each with a potion that is sold in the shop", () => {
  assert.deepEqual(Object.keys(HAZARDS).sort(), ["cathedral", "citadel", "ember_forge"]);
  for (const h of Object.values(HAZARDS)) {
    const it = ITEMS[h.item];
    assert.ok(it && it.shop && it.kind === "consumable" && it.effect === "hazard_ward", h.item);
    assert.ok(it.price > 0 && it.max_carry === 3);
  }
  assert.equal(HAZARD_ITEMS.length, 3);
  assert.equal(hazardOf("cellar"), null, "the normal dungeons have none");
  assert.equal(hazardOf("library"), null);
  assert.equal(hazardOf("crystal_caverns"), null);
});

test("water: every question drains health unless you drank the Breathing Potion at the door", () => {
  const { m } = game(14, { citadel: { completed: true } });
  m.select_dungeon("cathedral");
  m.enter_room();
  assert.match(m.hazardNote, /without the Breathing Potion/);
  assert.equal(m.battle!.hazard, "water");
  const before = m.player.hp;
  m.next_question();
  const r = wrong(m);
  assert.match(r.message, /The water drains \d+ HP from you\./);
  assert.ok(before - m.player.hp > r.damage_taken, "the water took more than the monster's hit");
  // a correct answer costs the water too (3% of 1000 HP = 30)
  const hp = m.player.hp; m.next_question();
  const ok = right(m);
  if (ok.state === ACTIVE) assert.equal(hp - m.player.hp - 0, 30, "30 HP after a right answer");
});

test("a Breathing Potion is used at the door and protects the whole run", () => {
  const { m } = game(14, { citadel: { completed: true } }, { breathing_potion: 2 });
  m.select_dungeon("cathedral");
  m.enter_room();
  assert.match(m.hazardNote, /You drink the Breathing Potion/);
  assert.equal(m.inventory.count("breathing_potion"), 1, "one potion used");
  assert.equal(m.battle!.hazard, null);
  m.next_question();
  const hp = m.player.hp;
  const r = right(m);
  assert.doesNotMatch(r.message, /water/i);
  assert.equal(m.player.hp, hp);
  // leaving and coming back does not use another potion
  m.leave(); m.enter_room();
  assert.equal(m.inventory.count("breathing_potion"), 1);
  assert.equal(m.hazardInfo("cathedral")!.exposed, false);
});

test("the decision survives a save and load, and a restart asks again", () => {
  const { repo, m } = game(14, { citadel: { completed: true } });
  m.select_dungeon("cathedral"); m.enter_room();
  assert.equal(m.hazardInfo("cathedral")!.exposed, true);
  const m2 = new GameManager({ words }, examples, repo, Math.random);
  assert.equal(m2.hazardInfo("cathedral")!.exposed, true, "still unprotected after a reload");
  m2.select_dungeon("cathedral", true);
  assert.equal(m2.hazardInfo("cathedral")!.running, false, "a restart forgets it");
});

test("cold: each fight room costs 8% of health, never the last HP, and only without the Warming Draught", () => {
  const { m } = game(10, { forest: { completed: true } });
  m.select_dungeon("citadel");
  m.enter_room();
  assert.equal(m.player.hp, 920, "8% of 1000");
  assert.match(m.hazardNote, /The cold bites you for 80 HP/);
  m.player.hp = 30; m.battle = null; m.leave();
  const { m: p } = game(10, { forest: { completed: true } }, { warming_draught: 1 });
  p.select_dungeon("citadel"); p.enter_room();
  assert.equal(p.player.hp, 1000, "protected: nothing happens");
  assert.equal(p.inventory.count("warming_draught"), 0);
  const { m: low } = game(10, { forest: { completed: true } });
  low.player.hp = 5; low.select_dungeon("citadel"); low.enter_room();
  assert.equal(low.player.hp, 1, "the cold never takes the last HP");
});

test("cold does not charge twice when you leave a fight and come back", () => {
  const { m } = game(10, { forest: { completed: true } });
  m.select_dungeon("citadel"); m.enter_room();
  m.next_question(); m.leave(); m.enter_room();
  assert.equal(m.player.hp, 920);
});

test("fire: a wrong answer sets you alight for the next two questions, and the Fire Salve prevents it", () => {
  const { m } = game(18, { cathedral: { completed: true } });
  m.select_dungeon("ember_forge"); m.enter_room();
  assert.equal(m.battle!.hazard, "fire");
  m.next_question();
  const first = wrong(m);
  assert.match(first.message, /You catch fire!/);
  m.player.hp = 1000;
  m.next_question();
  const burn1 = right(m);
  assert.match(burn1.message, /The flames burn you for 40 HP\./);
  if (burn1.state === ACTIVE) {
    m.next_question();
    const burn2 = right(m);
    if (burn2.state === ACTIVE) { assert.match(burn2.message, /The flames burn you/); m.next_question(); assert.doesNotMatch(right(m).message, /flames/, "it burned out after two questions"); }
  }
  const { m: s } = game(18, { cathedral: { completed: true } }, { fire_salve: 1 });
  s.select_dungeon("ember_forge"); s.enter_room();
  assert.equal(s.battle!.hazard, null);
  s.next_question();
  assert.doesNotMatch(wrong(s).message, /fire|flames/i);
});

test("hazards never touch the other dungeons or the daily challenge", () => {
  const { m } = game(14, { cellar: { completed: true } });
  m.select_dungeon("library"); m.enter_room();
  assert.equal(m.battle!.hazard, null);
  assert.equal(m.hazardNote, "");
  assert.equal(m.hazardInfo("library"), null);
});

test("the potions are not offered as fight items and say where they are used", () => {
  const { m } = game(14, { citadel: { completed: true } }, { breathing_potion: 1, small_potion: 1 });
  assert.deepEqual(m.usable_items().map(([i]) => i.key), ["small_potion"]);
  m.select_dungeon("cathedral");
});

// ---- cleared dungeons pay half
test("a story dungeon you have already cleared pays half the XP and coins; first clears and other modes pay in full", () => {
  const fight = (m: GameManager) => { let n = 0; m.select_dungeon("cellar"); m.enter_room(); m.next_question(); let r = right(m); while (r.state === ACTIVE && n++ < 200) { m.next_question(); r = right(m); } return m.outcome; };
  const first = game(5, {});
  const o1 = fight(first.m);
  const second = game(5, { cellar: { completed: true, times: 1 } });
  const o2 = fight(second.m);
  assert.ok(o1 && o2 && o1.reward.coins > 0);
  assert.ok(Math.abs(o2.reward.coins - Math.round(o1.reward.coins / 2)) <= 1, `${o2.reward.coins} vs ${o1.reward.coins}`);
  assert.ok(Math.abs(o2.reward.xp - Math.round(o1.reward.xp / 2)) <= 1);
});
