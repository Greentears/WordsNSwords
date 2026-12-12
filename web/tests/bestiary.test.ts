import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseWords } from "../src/core/deck";
import { loadExamples } from "../src/core/tables";
import { GameManager, MemoryRepository, MONSTERS, ITEMS } from "../src/dungeon";
import { cleanBestiary, entries, habitats, KINDS, stars, traits } from "../src/dungeon/bestiary";
import { LOOT_CARRY, LOOT_CHANCE, LOOT_ITEMS } from "../src/dungeon/manager";
import { earnedTitles } from "../src/dungeon/titles";

const read = (p: string) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const words = parseWords(read("../../tests/fixtures/pl-en/words.json"));
const examples = loadExamples(read("../../tests/fixtures/pl-en/examples.json"));
const game = (state: Record<string, unknown> = {}) =>
  new GameManager({ words }, examples, new MemoryRepository({ version: 2, player: { level: 12, max_hp: 2000, hp: 2000, coins: 0 }, ...state }), () => 0.5, () => "2026-01-15");

test("the bestiary knows every monster, orders them by dungeon and says where they live", () => {
  const list = entries({});
  assert.equal(list.length, KINDS.length);
  assert.equal(list[0].key, "book_mimic", "the first monster of the first dungeon comes first");
  assert.ok(list.every((e) => e.where.length > 0), "every monster lives somewhere");
  assert.ok(habitats()["wolf"].includes("The Endless Tower"));
  assert.deepEqual(list.filter((e) => e.found), []);
});

test("saved kills are cleaned, and stars come at 1, 10 and 50 wins", () => {
  assert.deepEqual(cleanBestiary({ wolf: 3.7, nonsense: 5, bat: -1, dragon: "x", treant: 0, witch: Infinity }), { wolf: 3 });
  assert.deepEqual(cleanBestiary("junk"), {});
  assert.deepEqual([0, 1, 9, 10, 49, 50, 500].map(stars), [0, 1, 1, 2, 2, 3, 3]);
  const e = entries({ wolf: 12 }).find((x) => x.key === "wolf")!;
  assert.deepEqual([e.found, e.kills, e.stars], [true, 12, 2]);
});

test("a monster's abilities are listed in words", () => {
  assert.deepEqual(traits(MONSTERS["book_mimic"]), []);
  const all = new Set(Object.values(MONSTERS).flatMap(traits));
  assert.ok(all.size > 5, "the special monsters have abilities to read about");
  for (const m of Object.values(MONSTERS)) if (m.enrage) assert.ok(traits(m).includes("Enrages when hurt"));
});

test("winning a fight adds to the bestiary and it is saved", () => {
  const m = game();
  m.select_dungeon("cellar");
  m.enter_room();
  const monster = m.battle!.monster.spec.key;
  while (m.battle!.state === "active") m.answer(m.next_question()!.answer);
  assert.equal(m.bestiary[monster], 1);
  assert.equal(m.bestiaryList().find((e) => e.key === monster)!.found, true);
  assert.equal((m.repo as MemoryRepository).data && ((m.repo as MemoryRepository).data as { bestiary: Record<string, number> }).bestiary[monster], 1, "saved with the game");
  const again = game({ bestiary: { [monster]: 4 } });
  assert.equal(again.bestiary[monster], 4, "and loaded again");
});

test("the bestiary titles come with the number of kinds met", () => {
  const ctx = { level: 1, stats: {}, best_streak: 0, completed: () => false, tower_best: 0, pet_level: 1, named: false, companions: 0, gifts: 0, bestiary: 0 };
  const has = (n: number) => earnedTitles({ ...ctx, bestiary: n }).filter((k) => ["naturalist", "beast_scholar", "bestiary_master"].includes(k));
  assert.deepEqual([has(9), has(10), has(25), has(KINDS.length)], [[], ["naturalist"], ["naturalist", "beast_scholar"], ["naturalist", "beast_scholar", "bestiary_master"]]);
});

test("small loot: rare, only the cheapest items, and never a full hand", () => {
  assert.ok(LOOT_CHANCE <= 0.05 && LOOT_CARRY <= 3);
  assert.ok(LOOT_ITEMS.every((k) => ITEMS[k].kind === "consumable" && ITEMS[k].price <= 25), "only cheap consumables");
  const m = game();
  m.treatRng = () => 0.5;
  assert.equal(m.monsterLoot(), null, "usually nothing");
  m.treatRng = () => 0;
  const first = m.monsterLoot();
  assert.ok(first && first.startsWith("Found: "), "a lucky roll gives something");
  for (let i = 0; i < 40; i++) m.monsterLoot();
  for (const k of LOOT_ITEMS) assert.ok(m.inventory.count(k) <= LOOT_CARRY, `${k}: at most ${LOOT_CARRY} carried`);
  assert.equal(m.monsterLoot(), null, "with every kind at its limit nothing more drops");
  m.inventory.counts[LOOT_ITEMS[0]] = 0;
  assert.ok(m.monsterLoot()!.includes(ITEMS[LOOT_ITEMS[0]].name), "spending one makes room for it");
});
