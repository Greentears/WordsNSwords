// The bestiary: every monster kind, how many you have beaten, and what it can do. (The web app only.)
import { MONSTERS, type MonsterSpec } from "./config";
import { DUNGEONS } from "./dungeons";
import data from "./data.json";
import { isDict } from "./util";

export const KINDS: string[] = Object.keys(MONSTERS);
export const MILESTONES = [1, 10, 50] as const;     // kills for 1, 2 and 3 stars

/** { monster key: kills }, only known monsters with a positive whole number of kills. */
export function cleanBestiary(raw: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (isDict(raw)) for (const [k, v] of Object.entries(raw)) if (Object.hasOwn(MONSTERS, k) && typeof v === "number" && Number.isFinite(v) && v >= 1) out[k] = Math.floor(v);
  return out;
}

export const stars = (kills: number): number => MILESTONES.filter((m) => kills >= m).length;

/** What a monster can do, in the words the fights use. */
export function traits(m: MonsterSpec): string[] {
  const out: string[] = [];
  if (m.armor > 0) out.push(`Armor ${m.armor}`);
  if (m.regen > 0) out.push(`Regenerates ${m.regen} HP each time you answer wrong`);
  if (m.enrage) out.push("Enrages when hurt");
  if (m.lifesteal) out.push("Heals itself by half the damage it deals");
  if (m.combo) out.push("Hits harder in a row");
  if (m.poison > 0) out.push("Poisons");
  if (m.curse) out.push("Curses your healing");
  if (m.silence) out.push("Silences items");
  if (m.thief > 0) out.push("Steals coins");
  if (m.pierce) out.push("Pierces armor");
  if (m.unavoidable) out.push("Can't be dodged");
  if (m.percent_damage > 0) out.push("Hits for a share of your HP");
  if (m.reverse_chance > 0) out.push("Asks the question the other way");
  if (m.cloze_chance > 0) out.push("Asks fill-in-the-gap questions");
  if (m.time_limit > 0) out.push(`Time to answer: ${m.time_limit} s`);
  return out;
}

export interface BestiaryEntry { key: string; name: string; boss: boolean; kills: number; stars: number; found: boolean; spec: MonsterSpec; where: string[] }

/** Where each monster lives: the dungeons whose rooms have it, and the Endless Tower. */
export function habitats(): Record<string, string[]> {
  const where: Record<string, string[]> = {};
  const add = (monster: string, place: string) => { const l = (where[monster] ??= []); if (!l.includes(place)) l.push(place); };
  for (const d of Object.values(DUNGEONS)) for (const r of d.rooms) if (r.monster) add(r.monster, d.name);
  const tower = data.tower as { monster_order: string[]; boss_order: string[] };
  for (const k of [...tower.monster_order, ...tower.boss_order]) add(k, "The Endless Tower");
  return where;
}

/** Every monster kind in the order of the dungeons (first place it appears), with its record. */
export function entries(bestiary: Record<string, number>): BestiaryEntry[] {
  const where = habitats();
  const order = new Map<string, number>();
  Object.values(DUNGEONS).forEach((d, di) => d.rooms.forEach((r, ri) => { if (r.monster && !order.has(r.monster)) order.set(r.monster, di * 100 + ri); }));
  const rank = (k: string) => order.get(k) ?? 10_000 + KINDS.indexOf(k);
  return [...KINDS].sort((a, b) => rank(a) - rank(b)).map((key) => {
    const kills = bestiary[key] ?? 0;
    return { key, name: MONSTERS[key].name, boss: MONSTERS[key].boss, kills, stars: stars(kills), found: kills > 0, spec: MONSTERS[key], where: where[key] ?? [] };
  });
}
