// Events between fights in the harder dungeons: a merchant, a shrine, a chest that wants a word.
// They are a layer on top of the shared dungeon data (the PC game does not know them), with their own dice.
import { ARCHIVED, type Word } from "../core/deck";

export type EventKind = "merchant" | "shrine" | "chest";
export const EVENT_KINDS: EventKind[] = ["merchant", "shrine", "chest"];

export const EVENT_MIN_LEVEL = 12;         // story dungeons from this level on (the Cathedral and up) have events
export const EVENT_CHANCE = 0.12;          // after a fight room (about 1 in 8)
export const TOWER_EVENT_FROM = 10, TOWER_EVENT_CHANCE = 0.07;   // the Endless Tower, from this floor
export const MERCHANT_DISCOUNT = 0.75;
export const BLOOD_HP_FRACTION = 0.25;     // the shrine's price in current HP, and the XP it gives
export const TRAP_HP_FRACTION = 0.15;      // a wrong answer at the chest
export const shrineXp = (level: number): number => 40 + 8 * level;
export const shrineCost = (level: number): number => 10 * level;
export const chestCoins = (level: number): number => 20 + 4 * level;

export interface EventState {
  kind: EventKind;
  stock: { key: string; price: number }[];     // merchant: what is left to buy
  word: number;                                // chest: the card that opens it (-1 = not asked yet)
  reverse: boolean;
}

export function cleanEvent(data: unknown): EventState | null {
  if (typeof data !== "object" || data === null || Array.isArray(data)) return null;
  const d = data as Record<string, unknown>;
  if (typeof d.kind !== "string" || !EVENT_KINDS.includes(d.kind as EventKind)) return null;
  const stock = Array.isArray(d.stock)
    ? d.stock.filter((s): s is { key: string; price: number } => typeof s === "object" && s !== null && typeof (s as { key: unknown }).key === "string"
        && Number.isInteger((s as { price: unknown }).price) && (s as { price: number }).price >= 0).slice(0, 5).map((s) => ({ key: s.key, price: s.price }))
    : [];
  const word = typeof d.word === "number" && Number.isInteger(d.word) && d.word >= -1 ? d.word : -1;
  return { kind: d.kind as EventKind, stock, word, reverse: d.reverse === true };
}

/** The question of a chest: what is shown and what is expected. */
export function chestQuestion(w: Word, reverse: boolean): { prompt: string; answer: string } {
  return reverse ? { prompt: w.translation, answer: w.word } : { prompt: w.word, answer: w.translation };
}
export const usableCard = (w: Word): boolean => w.level !== ARCHIVED && !!w.word.trim() && !!w.translation.trim();
