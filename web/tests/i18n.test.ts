import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ensureDict, langOfDeck, missingTexts, registerDict, setUiLang, t } from "../src/i18n";

const load = (n: string): Record<string, string> => JSON.parse(readFileSync(new URL(`../public/i18n/${n}.json`, import.meta.url), "utf8"));
const FR_SAME = new Set(["Novice", "Champion", "Boss", "Stats", "Constitution", "Intelligence", "Pause", "Introduction", "sessions"]);   // the same word in French
const PL = load("pl"), LT = load("lt"), FR = load("fr");
registerDict("pl", PL); registerDict("lt", LT); registerDict("fr", FR);

test("English stays as it is", () => { setUiLang("en"); assert.equal(t("Add words"), "Add words"); });

test("exact texts, symbols in front, changing parts and ' · ' lists", () => {
  setUiLang("pl");
  assert.equal(t("Add words"), PL["Add words"]);
  assert.equal(t("✨ Stat points to spend: 3"), "✨ " + PL["Stat points to spend: {}"].replace("{}", "3"));
  assert.equal(t("Floor 4"), PL["Floor {}"].replace("{}", "4"));
  assert.equal(t("HP 3 / 9"), "HP 3 / 9");
  assert.equal(t("kot · noun, masculine"), `kot · ${PL["noun, {}"].replace("{}", PL.masculine)}`);   // a known part inside a changing part
  assert.equal(t("zzkotek"), "zzkotek");
  setUiLang("lt");
  assert.equal(t("Floor 4"), LT["Floor {}"].replace("{}", "4"));
  setUiLang("en");
});

test("the dictionaries keep the same changing parts as their English text", () => {
  const holes = (s: string) => (s.match(/\{\d*\}/g) ?? []).length;
  for (const [name, dict] of [["pl", PL], ["lt", LT], ["fr", FR]] as const) {
    for (const [en, tr] of Object.entries(dict)) {
      assert.ok(tr.trim(), `${name}: "${en}" is empty`);
      assert.equal(holes(tr), holes(en), `${name}: "${en}" has a different number of {} parts`);
      assert.ok(!/^[^\p{L}\p{N}{]/u.test(en), `${name}: "${en}" must not start with a symbol (the app keeps symbols itself)`);
    }
  }
  assert.deepEqual(Object.keys(PL).sort(), Object.keys(LT).sort(), "both languages have the same texts");
  for (const k of Object.keys(PL)) assert.ok(k in FR, `French is missing "${k}"`);   // French may also name the Dutch and English decks
});

test("a deck suggests the language of its meanings", () => {
  assert.equal(langOfDeck("pl-en"), "en"); assert.equal(langOfDeck("en-pl"), "pl"); assert.equal(langOfDeck("lv-lt"), "lt"); assert.equal(langOfDeck("fr-en"), "en"); assert.equal(langOfDeck("nl-fr"), "fr"); assert.equal(langOfDeck("en-fr"), "fr");
});

test("the whole dungeon speaks Polish and Lithuanian: data, abilities and the messages of a fight", async () => {
  const { readFileSync } = await import("node:fs");
  const { MONSTERS, abilities } = await import("../src/dungeon");
  const data = JSON.parse(readFileSync(new URL("../src/dungeon/data.json", import.meta.url), "utf8"));
  const texts = new Set<string>([data.default_player_name]);
  for (const d of data.dungeons) { texts.add(d.name); texts.add(d.description); for (const r of d.rooms) texts.add(r.title); }
  for (const m of data.monsters) texts.add(m.name);
  for (const i of data.items) { texts.add(i.name); texts.add(i.description); }
  const hz = await import("../src/dungeon/hazards");
  for (const i of hz.HAZARD_ITEMS) { texts.add(i.name); texts.add(i.description); }
  for (const h of Object.values(hz.HAZARDS)) { texts.add(h.title); texts.add(h.intro); }
  for (const [, title, desc] of data.daily.twists) { texts.add(title); texts.add(desc); }
  for (const n of [...data.daily.room_names, ...data.daily.boss_names]) texts.add(n);
  const { TITLES } = await import("../src/dungeon");
  for (const ti of TITLES) { texts.add(ti.name); texts.add(ti.how); }
  const pet = await import("../src/dungeon/pets");
  for (const p of Object.values(pet.PETS)) texts.add(p.blurb);
  for (const w of [0, 20, 40, 60, 100, 200].map((n) => pet.hungerWord(n, 115))) texts.add(w);
  for (const w of [80, 50, 10, -10, -50].map(pet.moodWord)) texts.add(w);
  for (const w of pet.BOND_WORDS) texts.add(w);
  for (const n of Object.values(pet.TIER_NOTE)) texts.add(n);
  for (const m of Object.values(MONSTERS)) for (const a of abilities(m, "Polish")) texts.add(a);
  for (const s of [
    "Correct! You dealt 12 damage. (Spelling: \"to be\") Pixie heals you for 3 HP. The Goblin is defeated!",
    "Incorrect! The missing word was \"kot\". You answered \"pies\". The Siren attacks you for 6 damage.",
    "The Dire Wolf attacks, but misses you.", "Correct! The Ice Golem's shield holds (1/3 in a row).",
    "Level up! You are now level 4 (max HP 60, fully healed).", "Loot: Pixie x2!", "Loot: Sword of the Tower!",
    "Streak: 3 days (today's reward +20%)", "Streak: 1 day", "Daily streak: 2 days (+10% reward)", "Clear The Cellar of Words first",
    "Bought Fire Bomb for 40 coins.", "You drink the Healing Potion and recover 12 HP.", "Starts with “k”", "5 words",
    "The Hedge Witch steals 4 coins!", "Floor 7: Dire Wolf", "Floor 5: Resting Place", "You get 30 coins. It is equipped right now.",
    "Today's twist: Feast day. Rewards are 50% bigger. The monsters are the usual ones.", "+12.5% damage · ignores 2 armor",
    "Pixie loves it!", "Pixie seems to enjoy it.", "Pixie puts up with it.", "Pixie barely notices you.", "Pixie flinches away.", "Pixie has had enough!", "Pixie sniffs it and turns away.",
    "Found: Healing Potion!", "Pixie loves Bird Seed.", "Wandering Merchant", "Walk on", "Old Shrine", "Locked Chest", "Try the lock", "Open", "A merchant has set up a stall in the corridor. Everything is cheaper than in town.", "A shrine glows softly. It asks for an offering.", "A chest with a word lock. Name the word to open it. A wrong answer springs a trap.", "Give blood: lose 5 HP, gain 60 XP", "Leave 100 coins: heal fully", "You walk on.", "Bought Elixir of Life for 50 coins.", "The merchant is sold out and moves on.", "The shrine takes 5 HP and gives you 60 XP.", "You reach level 5!", "You leave 100 coins and the shrine heals you for 20 HP.", "The lock opens! Inside: 80 coins.", "And a Elixir of Life!", "A trap! You lose 5 HP. The answer was: kot", "Something is in the way.", "Nothing is waiting for you.", "The merchant does not have that.", "You are too weak for that.", "That is not possible here.", "There is no question.", "Pixie left you a gift: Bird Seed!", "Pixie left you a gift: 30 coins!", "It has nothing for you right now.", "Take along", "Pixie is now your companion.", "Raise a companion to level 3", "Collect gift", "Rare find: Name Tag!", "Stay: 3 days", "Stay: 1 day", "Collected Pixie for 60 coins.", "Pixie is now at the care center.", "Pick a name of 1 to 14 letters, numbers, spaces, - or '.", "Care center", "At the care center", "With you", "In your stash", "Collect", "Leave here", "Name it", "Name your companion", "Name", "the fee stops growing", "You have no companions yet. Find them in the shop.", "You do not have that companion.", "It is at the care center already.", "It is not at the care center.", "It is at the care center. Collect it first.", "You need a Name Tag.", "Use it from the pet screen.", "Leave a companion here while you are away. Its hunger and mood stand still. You pay when you collect it: 30 coins per started day, for 7 days at most. It comes back fed and calm, with its bond and name.", "Pixie adores Sunleaf!", "Rare treat found: Honeycomb!", "Pixie reached level 3!", "Bond", "Treats", "Level 3", "Pixie turns its nose up at Dried Fish.", "Pixie responds best when petted at night.", "Pixie responds best when petted in the morning.", "Pixie responds best when petted during the day.", "Pixie gets annoyed when petted too much.", "Pixie craves lots of attention.", "Pixie feels unwell when it eats too much.", "Pixie handles a big meal well.", "Pet care", "Pet", "Feed", "Food", "Hunger", "Mood", "What you have noticed", "You have no companion.", "You have none of that food.", "Feed it to your companion from the pet screen.",
    "Dire Wolf defeated!", "Sell Iron Sword?", "Iron Sword equipped.",
    "Take 1 point back from Strength", "Add 5 points to Strength", "Tap to unequip", "nothing equipped",
    "+30% coins · -10% shop prices · sells for 50%", "Missed words to review: 3 · Monsters defeated: 4 · Right 5 / wrong 6 · Dungeons cleared: 1",
  ]) texts.add(s);
  for (const lang of ["pl", "lt", "fr"] as const) {
    setUiLang(lang);
    for (const x of texts) { const out = t(x); assert.ok(out && (out !== x || !/[A-Za-z]{4}/.test(x) || (lang === "fr" && FR_SAME.has(x))), `${lang}: "${x}" is not translated`); }
    const left = missingTexts().filter((x) => !/^(Pixie|Goblin|k|kot|pies|to be)$/.test(x));
    assert.deepEqual(left, [], `${lang}: parts without a translation`);
  }
  setUiLang("en");
});

test("a language is downloaded once and then used from memory; a failed download leaves the menus in English", async () => {
  let calls = 0;
  const ok = (async (u: string) => { calls++; assert.equal(u, "i18n/pl.json"); return new Response(JSON.stringify({ "Add words": "Dodaj słowa" })); }) as unknown as typeof fetch;
  assert.equal(await ensureDict("en", ok), true);
  assert.equal(calls, 0, "English needs no file");
  const bad = (async () => new Response("nope", { status: 404 })) as unknown as typeof fetch;
  assert.equal(await ensureDict("lt", bad), true, "already loaded above: no new call");
  assert.equal(await ensureDict("pl", bad), true);
  assert.equal(calls, 0);
});
