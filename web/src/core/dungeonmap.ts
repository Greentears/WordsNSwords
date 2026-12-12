// The dungeon map: what the journey (all story dungeons), the route (rooms of one dungeon) and the to-do line show.
// Pure functions over the dungeon list, so they are tested without a screen. The drawing is in ui/dungeonmap.ts.
import type { DungeonStatus } from "../dungeon/manager";
import type { GatedStatus } from "./dungeonwords";

export type NodeState = "done" | "current" | "open" | "locked";
export interface JourneyNode {
  key: string; name: string; index: number; state: NodeState;
  progress: string;      // "3 / 8" while it is being played, "✓" when cleared, otherwise ""
  why: string | null;    // why it is closed ("Requires level 8", "Clear X first"), null when open
}
export interface Journey { nodes: JourneyNode[]; frontier: string | null; done: number; total: number }

/** The story dungeons in order. The first one that is not cleared is the "current" one: that is where the hero stands. */
export function journey(list: DungeonStatus[]): Journey {
  const story = list.filter((d) => d.kind === "story");
  const frontier = story.find((d) => !d.completed)?.key ?? null;
  const nodes = story.map((d, index): JourneyNode => {
    const state: NodeState = d.completed ? "done" : d.key === frontier ? "current" : d.locked ? "locked" : "open";
    const progress = d.completed ? "✓" : d.total_rooms > 0 && d.room > 0 && d.room < d.total_rooms ? `${d.room} / ${d.total_rooms}` : "";
    return { key: d.key, name: d.name, index, state, progress, why: d.locked ? d.unavailable : null };
  });
  return { nodes, frontier, done: nodes.filter((n) => n.state === "done").length, total: nodes.length };
}

export type StepState = "done" | "current" | "todo";
export interface RouteStep { kind: string; title: string; state: StepState }
/** The rooms of one dungeon in order, with the next one marked. */
export function route(rooms: { kind: string; title: string }[], d: Pick<DungeonStatus, "room" | "completed">): RouteStep[] {
  return rooms.map((r, i): RouteStep => ({
    kind: r.kind, title: r.title,
    state: i < d.room || (d.completed && d.room >= rooms.length) ? "done" : i === d.room && !d.completed ? "current" : "todo",
  }));
}

export interface TowerStep { floor: number; boss: boolean; state: "current" | "todo" }
/** The Tower never ends: show the next floors, the boss floors (every 10th) marked. */
export function towerRoute(d: Pick<DungeonStatus, "room">, count = 6): TowerStep[] {
  return Array.from({ length: count }, (_, i): TowerStep => {
    const floor = d.room + 1 + i;
    return { floor, boss: floor % 10 === 0, state: i === 0 ? "current" : "todo" };
  });
}

export interface TodoItem {
  kind: "continue" | "review" | "goal"; key: string;
  /** The English template with "{}" gaps and what goes in them (names are translated by the screen, then filled in). */
  tpl: string; args: string[];
}
const item = (kind: TodoItem["kind"], key: string, tpl: string, ...args: (string | number)[]): TodoItem => ({ kind, key, tpl, args: args.map(String) });
/** True while today's daily challenge can be played and has not been done (it gets a dot on the Challenges tab and its card). */
export function dailyPending(list: DungeonStatus[]): boolean {
  return list.some((d) => d.kind === "daily" && !d.completed && !d.locked);
}
/** What is waiting, most useful first: a dungeon in progress, missed words, the next thing to unlock. */
export function todo(list: DungeonStatus[], missed: number): TodoItem[] {
  const items: TodoItem[] = [];
  const cont = list.find((d) => d.in_progress && !d.locked && d.kind === "story") ?? list.find((d) => d.in_progress && !d.locked && d.endless);
  if (cont) items.push(cont.endless ? item("continue", cont.key, "Continue {}: floor {}", cont.name, cont.room + 1) : item("continue", cont.key, "Continue {}: room {} of {}", cont.name, cont.room + 1, cont.total_rooms));
  const review = list.find((d) => d.kind === "review");
  if (review && missed > 0) items.push(item("review", review.key, "Missed words to review: {}", missed));
  const next = journey(list).nodes.find((n) => n.state === "current");
  const nextDef = next && list.find((d) => d.key === next.key);
  const gated = nextDef as Partial<GatedStatus> | undefined;
  if (gated?.words_short && !gated.level_short) items.push(item("goal", gated.key!, "Next goal: {} words for {}", gated.words_needed!, gated.name!));
  else if (nextDef?.locked && nextDef.min_level > 1) items.push(item("goal", nextDef.key, "Next goal: level {} for {}", nextDef.min_level, nextDef.name));
  return items;
}
