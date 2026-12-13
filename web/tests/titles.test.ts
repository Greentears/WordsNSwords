import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseWords } from "../src/core/deck";
import { loadExamples } from "../src/core/tables";
import { GameError, GameManager, MemoryRepository, TITLES, ITEMS, cleanTitles, daily } from "../src/dungeon";

const read = (p: string) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const words = parseWords(read("../../tests/fixtures/pl-en/words.json"));
const examples = loadExamples(read("../../tests/fixtures/pl-en/examples.json"));
const game = (state: unknown, day = { v: "2026-01-15" }) => ({ m: new GameManager({ words }, examples, new MemoryRepository(state), () => 0.5, () => day.v), day });
const dailyState = (last_done: string, streak: number, freezes = 0, date = "2026-01-01") => ({
  version: 2, dungeons: { daily: { room: 0, completed: false, times: 0, best: 0, date, last_done, tier: 2, streak, best_streak: streak } },
  inventory: { items: freezes ? { streak_freeze: freezes } : {} },
});

test("weeks start on Monday and days are counted", () => {
  assert.equal(daily.weekStart("2026-01-15"), "2026-01-12");     // a Thursday
  assert.equal(daily.weekStart("2026-01-12"), "2026-01-12");
  assert.equal(daily.weekStart("2026-01-18"), "2026-01-12");     // the Sunday
  assert.equal(daily.weekStart("2026-01-19"), "2026-01-19");
  assert.equal(daily.daysBetween("2026-01-10", "2026-01-13"), 3);
  assert.equal(daily.daysBetween("2025-12-30", "2026-01-02"), 3);
});

test("titles: a fresh hero has only the first one, achievements add more, the choice is kept", () => {
  const { m } = game(null);
  assert.deepEqual(m.titles.earned, ["novice"]);
  assert.equal(m.title, "Novice");
  assert.deepEqual(m.takeNewTitles(), []);
  assert.throws(() => m.selectTitle("knight"), GameError);

  const repo = new MemoryRepository({ version: 2, player: { level: 10 }, stats: { monsters_defeated: 60 }, dungeons: { cellar: { room: 8, completed: true, times: 1, best: 0 }, tower: { room: 12, completed: false, times: 0, best: 12 }, ...dailyState("2026-01-14", 6).dungeons } });
  const g = new GameManager({ words }, examples, repo, () => 0.5, () => "2026-01-15");
  assert.deepEqual(g.titles.earned, ["novice", "squire", "knight", "steadfast", "cellar_cleaner", "monster_hunter", "tower_climber"]);
  assert.deepEqual(g.takeNewTitles(), ["squire", "knight", "steadfast", "cellar_cleaner", "monster_hunter", "tower_climber"], "announced once");
  assert.deepEqual(g.takeNewTitles(), []);
  g.selectTitle("knight");
  const again = new GameManager({ words }, examples, repo, () => 0.5, () => "2026-01-15");
  assert.equal(again.title, "Knight", "the chosen title is saved");
  assert.deepEqual(again.takeNewTitles(), [], "nothing is announced twice");
  const list = again.titleList();
  assert.equal(list.length, TITLES.length);
  assert.deepEqual(list.find((t) => t.key === "relentless"), { key: "relentless", name: "Relentless", how: "Keep a daily streak of {} days", need: 10, have: 6, earned: false, selected: false, isNew: false });
});

test("titles: rubbish in the save is cleaned", () => {
  assert.deepEqual(cleanTitles({ earned: ["knight", "nonsense", 5], selected: "champion" }), { earned: ["novice", "knight"], selected: "novice", seen: ["novice"] });
  assert.deepEqual(cleanTitles("x"), { earned: ["novice"], selected: "novice", seen: ["novice"] });
});

test("Streak Freeze: one for every missed day keeps the streak, and they are used up", () => {
  // 3 days since the last win = 2 missed days
  const ok = game(dailyState("2026-01-12", 4, 2));
  assert.equal(ok.m.dailyStreak(), 4, "still alive with 2 freezes");
  assert.match(ok.m.dungeons().find((d) => d.key === "daily")!.note, /Streak: 4 days \(a Streak Freeze will save it\)/);
  (ok.m as any).finishDaily(ok.m.progress.daily);
  assert.equal(ok.m.progress.daily.streak, 5);
  assert.equal(ok.m.inventory.count("streak_freeze"), 0, "both used");

  const short = game(dailyState("2026-01-12", 4, 1));
  assert.equal(short.m.dailyStreak(), 0, "one freeze cannot cover two days");
  (short.m as any).finishDaily(short.m.progress.daily);
  assert.equal(short.m.progress.daily.streak, 1);
  assert.equal(short.m.inventory.count("streak_freeze"), 1, "not wasted");

  const yesterdayWin = game(dailyState("2026-01-14", 4, 3));
  (yesterdayWin.m as any).finishDaily(yesterdayWin.m.progress.daily);
  assert.equal(yesterdayWin.m.progress.daily.streak, 5);
  assert.equal(yesterdayWin.m.inventory.count("streak_freeze"), 3, "nothing missed: nothing used");
});

test("Streak Freeze: once a week, at most 3, never used in a fight", () => {
  const { m, day } = game({ version: 2, player: { coins: 5000, level: 5 } });
  const item = ITEMS.streak_freeze;
  assert.equal(item.weekly, true);
  assert.equal(m.shop().find((e) => e.item.key === "streak_freeze")!.problem, null);
  m.buy("streak_freeze");
  assert.equal(m.inventory.count("streak_freeze"), 1);
  assert.throws(() => m.buy("streak_freeze"), /Already bought this week/);
  assert.equal(m.shop().find((e) => e.item.key === "streak_freeze")!.problem, "Already bought this week");
  day.v = "2026-01-18"; assert.throws(() => m.buy("streak_freeze"), /Already bought this week/, "Sunday is still the same week");
  day.v = "2026-01-19"; m.buy("streak_freeze");
  day.v = "2026-01-26"; m.buy("streak_freeze");
  assert.equal(m.inventory.count("streak_freeze"), 3);
  day.v = "2026-02-02";
  assert.throws(() => m.buy("streak_freeze"), /You can't carry more/);
  assert.deepEqual(m.usable_items().map(([i]) => i.key), [], "not a fight item");
  assert.deepEqual(m.carried_items().map(([i, n]) => [i.key, n]), [["streak_freeze", 3]], "but it is in the bag");
  assert.equal(m.use_item("streak_freeze").ok, false);
  assert.equal(m.inventory.count("streak_freeze"), 3, "not consumed");
  const again = new GameManager({ words }, examples, (m as any).repo, () => 0.5, () => "2026-01-26");
  assert.throws(() => again.buy("streak_freeze"), /Already bought this week|You can't carry more/, "the weekly limit is saved");
});

test("titles: an earned title is new until the list is opened or the title is worn", () => {
  const { m: g } = game({ version: 2, player: { name: "T", level: 20, xp: 0, coins: 0, hp: 50, max_hp: 50 } });
  g.save();
  assert.ok(g.titleList().some((t) => t.isNew), "a title earned by level 20 is new");
  const n = g.newTitleCount;
  assert.ok(n >= 1);
  const key = g.titleList().find((t) => t.isNew)!.key;
  g.selectTitle(key);
  assert.equal(g.newTitleCount, n - 1, "wearing a title counts as having seen it");
  g.markTitlesSeen();
  assert.equal(g.newTitleCount, 0, "opening the list clears the rest");
  assert.deepEqual(cleanTitles({ earned: ["knight"], seen: ["knight", "ghost", 3] }).seen, ["novice", "knight"], "seen is cleaned like earned");
  assert.deepEqual(cleanTitles({ earned: ["knight"], seen: ["champion"] }).seen, ["novice"], "a title that is not earned cannot be seen");
});
