// The List Boss (the web app only): a fight about the words of a word list the player chooses.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseWords } from "../src/core/deck";
import { loadExamples } from "../src/core/tables";
import { addToList } from "../src/core/wordlists";
import { ACTIVE, VICTORY, GameManager, MemoryRepository } from "../src/dungeon";
import { LIST_BOSS_KEY, LIST_BOSS_MAX } from "../src/dungeon/listboss";

const read = (p: string) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const examples = loadExamples(read("../../tests/fixtures/pl-en/examples.json"));
const seeded = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };

function game(listIds: number[], state: Record<string, unknown> = {}) {
  const words = parseWords(read("../../tests/fixtures/pl-en/words.json"));
  addToList(words, listIds, "Unit 5");
  const repo = new MemoryRepository({ player: { level: 10, max_hp: 2000, hp: 2000, coins: 100 }, ...state });
  return { words, repo, m: new GameManager({ words }, examples, repo, seeded(7)) };
}
const ids = (n: number, from = 0) => Array.from({ length: n }, (_, i) => from + i);
const start = (m: GameManager, name = "Unit 5") => { m.select_list_boss(name); m.enter_room(); };
const ask = (m: GameManager) => m.next_question()!;

test("the boss asks every word of the list once before any comes back, and only words of the list", () => {
  const { m } = game(ids(8));
  start(m);
  assert.equal(m.dungeon!.key, LIST_BOSS_KEY);
  assert.equal(m.list_boss_size, 8);
  const asked: number[] = [];
  for (let i = 0; i < 8 && m.battle!.state === ACTIVE; i++) { const q = ask(m); asked.push(q.word_id); m.answer(q.answer); }
  assert.equal(new Set(asked).size, asked.length, "no word twice in the first round");
  assert.ok(asked.every((i) => i < 8), "nothing from outside the list");
  assert.ok(asked.length >= 6, "the fight lasts about one answer per word");
});

test("one right answer per word: the boss goes down after about as many answers as the list has words, and pays nothing", () => {
  const { m } = game(ids(10));
  const coins = m.player.coins, xp = m.player.xp;
  start(m);
  let n = 0;
  while (m.battle!.state === ACTIVE && n < 40) { const q = ask(m); m.answer(q.answer); n++; }
  assert.equal(m.battle!.state, VICTORY);
  assert.ok(n >= 7 && n <= 16, `answers: ${n}`);
  assert.equal(m.player.coins, coins, "no coins");
  assert.equal(m.player.xp, xp, "no XP");
  assert.equal(m.bestiary.review_guru, undefined, "no kill is counted");
  assert.deepEqual(m.inventory.to_dict().items, {}, "nothing dropped");
});

test("a word answered wrong comes back soon and is listed at the end", () => {
  const { m } = game(ids(12));
  start(m);
  const first = ask(m);
  const r = m.answer("definitely wrong answer");
  assert.equal(r.correct, false);
  assert.deepEqual(m.review_failed_words.map(([w]) => w), [m.deck.words[first.word_id].word]);
  const next: number[] = [];
  for (let i = 0; i < 5 && m.battle!.state === ACTIVE; i++) { const q = ask(m); next.push(q.word_id); m.answer(q.answer); }
  assert.ok(next.includes(first.word_id), "the missed word was asked again within a few cards");
});

test("a list longer than the limit asks only that many words in a fight", () => {
  const { m } = game(ids(LIST_BOSS_MAX + 15));
  start(m);
  assert.equal(m.list_boss_size, LIST_BOSS_MAX);
  const asked = new Set<number>();
  for (let i = 0; i < LIST_BOSS_MAX && m.battle!.state === ACTIVE; i++) { const q = ask(m); asked.add(q.word_id); m.answer(q.answer); }
  assert.ok(asked.size <= LIST_BOSS_MAX);
});

test("a list needs at least three cards; the List Boss is not in the normal dungeon list", () => {
  const { m } = game(ids(2));
  assert.throws(() => m.select_list_boss("Unit 5"), /at least 3 cards/);
  assert.throws(() => m.select_list_boss("No such list"), /at least 3 cards/);
  assert.ok(!m.dungeons().some((d) => d.key === LIST_BOSS_KEY));
  assert.equal(m.list_boss_status().kind, "listboss");
  assert.equal(m.list_boss_status().unavailable, null, "with no list chosen the card is open: the screen asks which list");
});

test("a fight left half way is saved with its list and resumes with the same boss health", () => {
  const { words, repo, m } = game(ids(10));
  start(m);
  for (let i = 0; i < 3; i++) { const q = ask(m); m.answer(q.answer); }
  const hp = m.battle!.monster.hp;
  assert.ok(hp > 0 && hp < m.battle!.monster.max_hp);
  const again = new GameManager({ words }, examples, repo, seeded(9));
  assert.equal(again.list_boss_resume, "Unit 5");
  again.select_list_boss("Unit 5");
  again.enter_room();
  assert.equal(again.battle!.monster.hp, hp, "resumed where it was");
  assert.equal(again.selector.only_list!.size, 10);
  // another list, or a fresh start, begins again
  assert.equal(new GameManager({ words }, examples, new MemoryRepository(null), seeded(1)).list_boss_resume, null);
});

test("other dungeons are not affected: the selector leaves list mode", () => {
  const { m } = game(ids(10));
  start(m);
  assert.ok(m.selector.only_list);
  m.select_dungeon("cellar");
  assert.equal(m.selector.only_list, null);
});
