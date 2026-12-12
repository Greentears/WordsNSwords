import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseWords } from "../src/core/deck";
import { loadExamples } from "../src/core/tables";
import { GameError, GameManager, MemoryRepository, DUNGEONS, ITEMS } from "../src/dungeon";
import * as ev from "../src/dungeon/events";

const read = (p: string) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const words = parseWords(read("../../tests/fixtures/pl-en/words.json"));
words.forEach((w) => { w.level = 1; });
const examples = loadExamples(read("../../tests/fixtures/pl-en/examples.json"));

function game(state: Record<string, unknown> = {}) {
  const m = new GameManager({ words }, examples, new MemoryRepository({ version: 2, player: { level: 15, coins: 500, max_hp: 100, hp: 100 }, ...state }), () => 0.5, () => "2026-01-15");
  m.treatRng = () => 0.99;
  return m;
}
const roll = (m: GameManager, dungeon: string, rooms: number) => (m as unknown as { rollEvent(d: unknown, n: number): void }).rollEvent(DUNGEONS[dungeon], rooms);
const seq = (...v: number[]) => { let i = 0; return () => v[Math.min(i++, v.length - 1)]; };

test("events appear only in the harder dungeons, after a fight, by chance", () => {
  const m = game();
  m.eventRng = () => 0;                                          // the dice always say yes
  for (const easy of ["cellar", "forest", "library", "citadel"]) { roll(m, easy, 3); assert.equal(m.event, null, easy); }
  roll(m, "cathedral", 3);
  assert.notEqual(m.event, null);
  m.event = null; m.eventRng = () => 0.5;
  roll(m, "cathedral", 3);
  assert.equal(m.event, null, "0.5 misses the 12% chance");
  m.eventRng = () => 0;
  roll(m, "tower", 5); assert.equal(m.event, null, "not on the first floors of the tower");
  m.event = null; m.eventRng = () => 0.1;
  roll(m, "cathedral", 3); assert.notEqual(m.event, null, "0.1 is inside the 12% chance");
  m.event = null; m.eventRng = () => 0.15;
  roll(m, "cathedral", 3); assert.equal(m.event, null, "0.15 is outside it");
  m.eventRng = () => 0;
  roll(m, "tower", 12); assert.notEqual(m.event, null);
});

test("a waiting event blocks the next room until you deal with it", () => {
  const m = game();
  m.select_dungeon("cellar");
  m.event = { kind: "shrine", stock: [], word: -1, reverse: false };
  assert.throws(() => m.enter_room(), /in the way/);
  m.eventChoose("leave");
  assert.equal(m.event, null);
  assert.equal(m.enter_room(), null);
});

test("merchant: three discounted potions, bought once, with coin and carry limits", () => {
  const m = game();
  m.eventRng = seq(0, 0.0, 0.1, 0.2, 0.3, 0.4);                 // yes, merchant, then the picks
  roll(m, "cathedral", 3);
  const v = m.eventView()!;
  assert.equal(v.kind, "merchant");
  const buys = v.options.filter((o) => o.id.startsWith("buy:"));
  assert.equal(buys.length, 3);
  for (const b of buys) assert.equal(b.number, Math.round(ITEMS[b.id.slice(4)].price * 0.75));
  const first = buys[0];
  const before = m.player.coins;
  const lines = m.eventChoose(first.id);
  assert.equal(m.player.coins, before - first.number);
  assert.equal(m.inventory.count(first.id.slice(4)), 1);
  assert.match(lines[0], /^Bought /);
  assert.throws(() => m.eventChoose(first.id), GameError, "sold");
  m.player.coins = 0;
  assert.throws(() => m.eventChoose(buys[1].id), /Not enough coins/);
  assert.equal(m.eventView()!.options.find((o) => o.id === buys[1].id)!.disabled, true);
});

test("shrine: HP for XP, or coins for a full heal", () => {
  const m = game();
  m.event = { kind: "shrine", stock: [], word: -1, reverse: false };
  const xp0 = m.player.xp, lvl = m.player.level;
  const lines = m.eventChoose("blood");
  assert.equal(m.player.hp, 75);
  assert.match(lines[0], /takes 25 HP and gives you \d+ XP/);
  assert.ok(m.player.xp > xp0 || m.player.level > lvl);
  m.event = { kind: "shrine", stock: [], word: -1, reverse: false };
  const coins = m.player.coins;
  const l2 = m.eventChoose("coins");
  assert.equal(m.player.hp, m.player.max_hp);
  assert.equal(m.player.coins, coins - 10 * m.player.level);
  assert.match(l2[0], /heals you for/);
  m.event = { kind: "shrine", stock: [], word: -1, reverse: false };
  assert.equal(m.eventView()!.options.find((o) => o.id === "coins")!.disabled, true, "nothing to heal");
  m.player.hp = 2;
  assert.equal(m.eventView()!.options.find((o) => o.id === "blood")!.disabled, true, "too weak to give blood");
  assert.throws(() => m.eventChoose("blood"), GameError);
});

test("chest: a right answer opens it, a wrong one springs a trap that never kills", () => {
  const m = game();
  m.event = { kind: "chest", stock: [], word: -1, reverse: false };
  assert.deepEqual(m.eventChoose("open"), []);
  const q = m.eventView()!.question!;
  assert.ok(q.prompt);
  const w = words[m.event!.word];
  const expected = m.event!.reverse ? w.word : w.translation;
  const coins = m.player.coins;
  const res = m.eventAnswer(expected.split("/")[0].trim());
  assert.equal(res.correct, true);
  assert.equal(m.player.coins, coins + ev.chestCoins(15));
  assert.equal(m.event, null);

  const m2 = game();
  m2.event = { kind: "chest", stock: [], word: -1, reverse: false };
  m2.eventChoose("open");
  m2.player.hp = 5;
  const bad = m2.eventAnswer("definitely wrong ¤");
  assert.equal(bad.correct, false);
  assert.ok(m2.player.hp >= 1, "a trap leaves you alive");
  assert.match(bad.lines[0], /A trap!/);
  assert.equal(m2.missed.has(words[0].word) || m2.missed.size > 0, true, "the word goes on the missed list");
});

test("an event survives a reload and bad saved data is dropped", () => {
  const m = game();
  m.event = { kind: "merchant", stock: [{ key: "big_potion", price: 50 }], word: -1, reverse: false };
  m.save();
  const again = new GameManager({ words }, examples, (m as unknown as { repo: MemoryRepository }).repo, () => 0.5, () => "2026-01-15");
  assert.deepEqual(again.event, m.event);
  assert.equal(ev.cleanEvent({ kind: "dragon" }), null);
  assert.equal(ev.cleanEvent("x"), null);
  assert.deepEqual(ev.cleanEvent({ kind: "chest", word: "x", stock: [{ key: 5 }] }), { kind: "chest", stock: [], word: -1, reverse: false });
});
