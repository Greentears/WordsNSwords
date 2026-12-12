import { test } from "node:test";
import assert from "node:assert/strict";
import { dailyPending, journey, route, todo, towerRoute } from "../src/core/dungeonmap";
import type { DungeonStatus } from "../src/dungeon/manager";

const d = (key: string, o: Partial<DungeonStatus> = {}): DungeonStatus => ({
  key, name: key, description: "", room: 0, total_rooms: 8, completed: false, times: 0, in_progress: false, min_level: 1, locked: false,
  kind: "story", endless: false, best: 0, unavailable: null, note: "", ...o,
});
const list = [
  d("cellar", { completed: true, room: 8 }),
  d("forest", { room: 3, in_progress: true, min_level: 4 }),
  d("library", { locked: true, min_level: 6, unavailable: "Requires level 6" }),
  d("citadel", { locked: true, min_level: 8, unavailable: "Clear The Library first" }),
  d("daily", { kind: "daily", total_rooms: 1 }),
  d("review", { kind: "review", total_rooms: 1 }),
  d("tower", { kind: "tower", endless: true, total_rooms: 0, best: 12, room: 12 }),
];

test("the journey has the story dungeons in order; the first one not cleared is where the hero stands", () => {
  const j = journey(list);
  assert.deepEqual(j.nodes.map((n) => [n.key, n.state]), [["cellar", "done"], ["forest", "current"], ["library", "locked"], ["citadel", "locked"]]);
  assert.equal(j.frontier, "forest");
  assert.deepEqual([j.done, j.total], [1, 4]);
  assert.equal(j.nodes[1].progress, "3 / 8");
  assert.equal(j.nodes[0].progress, "✓");
  assert.equal(j.nodes[2].why, "Requires level 6");
  assert.equal(journey([d("a", { completed: true }), d("b", { completed: true })]).frontier, null, "everything cleared");
  assert.equal(journey([d("a"), d("b")]).nodes[1].state, "open", "an open dungeon after the current one");
});

test("the route marks done rooms, the next room and the rooms to come", () => {
  const rooms = [{ kind: "monster", title: "a" }, { kind: "rest", title: "b" }, { kind: "boss", title: "c" }];
  assert.deepEqual(route(rooms, { room: 1, completed: false }).map((s) => s.state), ["done", "current", "todo"]);
  assert.deepEqual(route(rooms, { room: 0, completed: false }).map((s) => s.state), ["current", "todo", "todo"]);
  assert.deepEqual(route(rooms, { room: 3, completed: true }).map((s) => s.state), ["done", "done", "done"], "a cleared dungeon");
});

test("the tower shows the next floors with every tenth floor a boss", () => {
  const steps = towerRoute({ room: 8 }, 4);
  assert.deepEqual(steps.map((s) => [s.floor, s.boss, s.state]), [[9, false, "current"], [10, true, "todo"], [11, false, "todo"], [12, false, "todo"]]);
});

test("the to-do line: what is in progress, missed words and the next goal (the daily challenge has its own dot)", () => {
  const items = todo(list, 5);
  assert.deepEqual(items.map((i) => i.kind), ["continue", "review"]);
  assert.deepEqual(items[0], { kind: "continue", key: "forest", tpl: "Continue {}: room {} of {}", args: ["forest", "4", "8"] });
  assert.deepEqual(todo(list, 0).map((i) => i.kind), ["continue"], "no missed words, no review item");
  assert.equal(dailyPending(list), true, "the daily challenge is open: dot on");
  assert.equal(dailyPending(list.map((x) => (x.kind === "daily" ? { ...x, completed: true } : x))), false, "done today: dot off");
  assert.equal(dailyPending(list.map((x) => (x.kind === "daily" ? { ...x, locked: true } : x))), false, "locked: no dot");
  const stuck = [d("cellar", { completed: true }), d("forest", { locked: true, min_level: 4, unavailable: "Requires level 4" })];
  assert.deepEqual(todo(stuck, 0).map((i) => [i.kind, i.args]), [["goal", ["4", "forest"]]]);
  assert.deepEqual(todo([d("a", { completed: true })], 0), []);
});

import { layoutText, parseLayout, tapPercent } from "../src/core/worldmap";

test("the map layout file is checked and kept inside the picture", () => {
  assert.equal(parseLayout(null), null);
  assert.equal(parseLayout({ nodes: {} }), null, "no dungeon placed");
  assert.equal(parseLayout({ image: "world.webp" }), null);
  const l = parseLayout({ image: "../evil.webp", nodes: { cellar: [12.5, 80], forest: [150, -5], bad: [1], worse: ["a", 2] } })!;
  assert.equal(l.image, "world.webp", "an image name with a path is ignored");
  assert.deepEqual(l.nodes, { cellar: [12.5, 80], forest: [100, 0] }, "clamped, and broken entries dropped");
  assert.equal(parseLayout({ image: "map.png", nodes: { a: [1, 2] } })!.image, "map.png");
});

test("a tap becomes a position in % of the picture, and the layout text can be pasted back", () => {
  const box = { left: 10, top: 100, width: 400, height: 200 };
  assert.deepEqual(tapPercent(210, 200, box), [50, 50]);
  assert.deepEqual(tapPercent(110, 250, box), [25, 75]);
  assert.deepEqual(tapPercent(-50, 999, box), [0, 100], "outside the picture is clamped");
  const text = layoutText({ cellar: [12.5, 80], forest: [30, 62.3] });
  assert.deepEqual(parseLayout(JSON.parse(text))?.nodes, { cellar: [12.5, 80], forest: [30, 62.3] });
  assert.ok(text.includes('"cellar": [12.5, 80]'), "one dungeon per line");
});
