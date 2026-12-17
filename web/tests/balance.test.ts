import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseWords } from "../src/core/deck";
import { loadExamples } from "../src/core/tables";
import { GameError, GameManager, MemoryRepository, ITEMS, MONSTERS, DUNGEONS, tower } from "../src/dungeon";

const read = (p: string) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const words = parseWords(read("../../tests/fixtures/pl-en/words.json"));
const examples = loadExamples(read("../../tests/fixtures/pl-en/examples.json"));
const game = (level: number) => new GameManager({ words }, examples, new MemoryRepository({ version: 2, player: { level, max_hp: 30 + 10 * (level - 1), hp: 30 + 10 * (level - 1), coins: 0 },
  inventory: { items: {}, owned: ["tower_blade", "tower_mail"], equipped: { weapon: "tower_blade", armor: "tower_mail" } } }), () => 0.5, () => "2026-01-15");

test("tower trophies need a level to wear: a low-level player keeps them in the bag", () => {
  const m = game(6);
  assert.equal(m.inventory.is_equipped("tower_blade"), false, "taken off a player below level 14 when the gear is applied");
  assert.throws(() => m.equip("tower_blade"), (e: unknown) => e instanceof GameError && /Requires level 14/.test(e.message));
  const high = game(14);
  high.equip("tower_blade"); high.equip("tower_mail");
  assert.equal(high.player.gear_attack, 26);
});

test("balance numbers: first boss softened, late dungeons tougher, tower pays more per floor, new prices", () => {
  assert.equal(MONSTERS.dust_moth.max_hp, 130); assert.equal(MONSTERS.dust_moth.damage, 6);
  for (const k of ["ember_forge", "crystal_caverns", "void_observatory"]) { assert.equal(DUNGEONS[k].hp_scale, 1.1); assert.equal(DUNGEONS[k].damage_scale, 1.15); }
  assert.equal(DUNGEONS.cathedral.hp_scale, 1);
  assert.equal(ITEMS.phoenix_feather.price, 600); assert.equal(ITEMS.baby_dragon.price, 5900); assert.equal(ITEMS.dragon_fang.price, 2100);
  const f = tower.monsterFor(1), g = tower.monsterFor(61);
  assert.ok(g.xp / f.xp > 1.05 * 4, "tower XP grows 5% per floor");
});
