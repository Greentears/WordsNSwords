// Dungeon hazards (the web app only): three dungeons have an environment that hurts unless you brought the right potion.
// One potion protects for one whole run. It is used at the door when the run starts.
import type { Item } from "./items";

// what a cleared story dungeon pays again (XP and coins). The Python playthrough tests have no such rule, so they set it to 1.
export const TUNING = { replayShare: 0.5 };

export type HazardKind = "water" | "cold" | "fire";
export interface Hazard {
  kind: HazardKind;
  item: string;        // the potion that protects
  title: string;
  intro: string;       // what happens without it (shown on the dungeon page)
}

export const WATER_FRACTION = 0.03;     // of max HP, after every question
export const COLD_FRACTION = 0.08;      // of max HP, when a fight room is entered (never the last HP)
export const BURN_TURNS = 2;            // questions that burn after a wrong answer
export const BURN_FRACTION = 0.04;      // of max HP, per burning question

export const HAZARDS: Record<string, Hazard> = {
  citadel: { kind: "cold", item: "warming_draught", title: "Bitter cold",
    intro: "The citadel is freezing. Without protection every fight room you enter costs you 8% of your health (never your last HP)." },
  cathedral: { kind: "water", item: "breathing_potion", title: "Flooded halls",
    intro: "The cathedral is under water. Without a way to breathe you lose 3% of your health after every question." },
  ember_forge: { kind: "fire", item: "fire_salve", title: "Burning forge",
    intro: "The forge is on fire. Without protection every wrong answer sets you alight: you burn for the next 2 questions." },
};
export const hazardOf = (dungeonKey: string): Hazard | null => HAZARDS[dungeonKey] ?? null;

const potion = (key: string, name: string, description: string, price: number, level: number): Item => ({
  key, name, description, price, kind: "consumable", level, slot: null, effect: "hazard_ward", value: 0,
  hp: 0, attack: 0, reduction: 0, xp_pct: 0, coin_pct: 0, time: 0, phoenix: false, heal_on_correct: 0, bonus_damage: 0, dodge_pct: 0,
  start_ward: false, shop: true, icon: "", max_carry: 3,
});
export const HAZARD_ITEMS: Item[] = [
  potion("warming_draught", "Warming Draught", "Keeps the cold of the Frozen Citadel away for one whole run. It is used at the door.", 50, 8),
  potion("breathing_potion", "Breathing Potion", "Lets you breathe under water in the Sunken Cathedral for one whole run. It is used at the door.", 80, 12),
  potion("fire_salve", "Fire Salve", "Protects you from the flames of the Ember Forge for one whole run. It is used at the door.", 110, 16),
];
