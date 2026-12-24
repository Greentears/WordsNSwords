# The dungeon: how it works

_This file is written by `tools/make_dungeon_doc.py`: the tables follow `web/src/dungeon/data.json`, the rules were read from `web/src/dungeon/*.ts` (the phone app, which is the one that gets new features; the PC game in `desktop/dungeon/` keeps the same core rules, checked by the golden tests)._

## 1. The idea

A fight is a vocabulary quiz. The game shows a word from **your own deck**; a right answer hurts the monster, a wrong answer lets the monster hurt you. Nothing in the dungeon changes your cards' levels (Known, Learning...): it only reads the deck.

## 2. Words: how many are needed, and which are asked

**Needed: the total number of cards in the deck, not a category.** Every card counts, whatever its level or list (archived cards too, for the unlock count).

| What | Words needed |
|---|---|
| Dungeon tab, daily challenge, Review Guru, duels | 20 |
| Story dungeon no. 1 (Cellar) | 20 |
| Story dungeon no. 2 (The Whispering Forest) | 30 |
| Story dungeon no. 3 (The Library of Sentences) | 40 |
| Story dungeon no. 4 (The Frozen Citadel) | 50 |
| Story dungeon no. 5 (The Sunken Cathedral) | 60 |
| Story dungeon no. 6 (The Ember Forge) | 70 |
| Story dungeon no. 7 (The Crystal Caverns) | 80 |
| Story dungeon no. 8 (The Void Observatory) | 90 |
| Endless Tower | 50 |

(rule: 20 for the first story dungeon, +10 for each one after it, 50 for the Tower; `core/dungeonwords.ts`). A dungeon also needs a **hero level** and, for the later ones, the **previous dungeon cleared once** (section 5).

**Which words are asked.** Any card that is not archived and has both a word and a translation. A card is picked at random with a weight by its level:

| Card level | Weight |
|---|---|
| Learning | 4 |
| Almost there | 3 |
| To verify | 2 |
| Known | 1 |
| New (never studied) | 2 |

So unfamiliar and shaky words come up most, Known ones least. **Bosses** ask only Learning (5), Almost there (4) and To verify (1.5), and fall back to the normal weights if the deck has none. A word you got wrong in the dungeon has its weight **doubled** until you answer it right twice in a row (it then leaves the 'missed' list). The last 10 cards asked are skipped, so the same word does not repeat at once. Some questions ask for the foreign word instead (reverse); how often depends on the monster (the 'asks for the foreign word' share in the tables); some monsters ask sentences with a blank. Answers are checked like in the quizzes (accents and small typos are forgiven with a note; Japanese and Korean accept the script or the romanization).

## 3. A fight

* **Right answer:** the hero hits. Damage = attack power x a random 85-115% (spread 15%), minus the monster's armor (at least 1), plus any companion bonus damage.
* **Wrong answer** (also Skip and a timeout): the monster hits for its damage, +-1, minus your armor reduction (at least 1) and never more than 30% of your max HP in one blow. Skip hits only 50% as hard and the word counts as missed.
* Death: you are healed fully and face the same room again with a fresh monster. Nothing is lost.
* Leaving a fight saves it; you continue with the monster's HP as it was.
* Dodge, a Ward Scroll (or Stone Turtle) and the Phoenix Feather can cancel or survive a hit. Unavoidable monsters ignore dodge.
* **Hero:** level 1 = 30 max HP and 10 attack. Each level: +10 max HP, +2 attack, full heal, 2 stat points. XP needed from level L to L+1 = 150 + 100 x (L-1) (150, 250, 350...). Attack also gets weapon attack and Strength %.

## 4. Stats (2 points per level)

| Stat | Each point gives | Limit |
|---|---|---|
| Strength | +2.5% damage; every 5 points ignore 1 armor | none |
| Constitution | +5 max HP; 1% of max HP healed after each win | win-heal capped at 50% |
| Dexterity | dodge chance (diminishing returns); +1 s on timed questions per 3 points | dodge max 35% |
| Intelligence | +3% power of healing and damage items | none |
| Charisma | +1.5% coins; shop discount; better sell price | discount max 25%, sell bonus max 20% |
| Wisdom | extra XP on correct answers for words you still learn (To verify / Learning / Almost there) | max +50% |

The first respec is free; later ones cost 50 + 10 x level coins.

## 5. Dungeons

Rewards: every fight gives the monster's XP and its coins + 5; treasure rooms give coins and XP; rest rooms heal a share of max HP; finishing a dungeon gives a bonus. A **story dungeon you already cleared pays 50%** of XP and coins when replayed. A dungeon with 'requires' stays locked until that one has been cleared once.

| Dungeon | Hero level | Needs cleared | Words | Rooms | Finish XP / coins | Treasure | HP / dmg |
|---|---|---|---|---|---|---|---|
| The Cellar of Words | 1 | - | 20 | 8 | 100 / 50 | 20 c / 15 xp | x1 / x1 |
| The Whispering Forest | 4 | - | 30 | 8 | 200 / 120 | 60 c / 40 xp | x1 / x1 |
| The Library of Sentences | 6 | The Cellar of Words | 40 | 8 | 250 / 200 | 80 c / 50 xp | x1 / x1 |
| The Frozen Citadel | 8 | The Whispering Forest | 50 | 9 | 300 / 250 | 150 c / 80 xp | x1 / x1 |
| The Sunken Cathedral | 12 | The Frozen Citadel | 60 | 9 | 500 / 400 | 250 c / 120 xp | x1 / x1 |
| The Ember Forge | 16 | The Sunken Cathedral | 70 | 9 | 700 / 550 | 350 c / 160 xp | x1.1 / x1.15 |
| The Crystal Caverns | 21 | The Ember Forge | 80 | 9 | 950 / 750 | 450 c / 200 xp | x1.1 / x1.15 |
| The Void Observatory | 26 | The Crystal Caverns | 90 | 9 | 1300 / 1000 | 600 c / 260 xp | x1.1 / x1.15 |

Room order of each dungeon (monster names; R = rest, T = treasure, boss in capitals):

* **The Cellar of Words**: Book Mimic → Book Mimic → Ink Raven → R → T → Quill Stalker → Forgotten Scribe → DUST MOTH
* **The Whispering Forest**: Vampire Bat → Dire Wolf → R → T → Treant → Hedge Witch → R → FOREST GUARDIAN
* **The Library of Sentences**: Ink Slime → Paper Goblin → Ink Slime → R → T → Page Wraith → Tome Knight → GRAND LIBRARIAN
* **The Frozen Citadel**: Ice Golem → Frost Wraith → R → T → Ice Golem → Frost Wraith → R → Warlord → ELDER DRAGON
* **The Sunken Cathedral**: Drowned Acolyte → Barnacle Crawler → R → T → Siren → Drowned Acolyte → R → Drowned Knight → ABYSSAL BISHOP
* **The Ember Forge**: Ember Imp → Magma Hound → R → T → Forge Golem → Magma Hound → R → Forge Golem → FORGE OVERLORD
* **The Crystal Caverns**: Shard Wisp → Crystal Spider → R → T → Geode Crab → Crystal Spider → R → Geode Crab → CRYSTAL QUEEN
* **The Void Observatory**: Void Walker → Comet Wisp → R → T → Astral Knight → Comet Wisp → R → Void Walker → VOID SOVEREIGN

Story bosses drop nothing; the only boss loot is in the Endless Tower. After a fight a small chance (5%) gives a Letter Scroll, Counting Rune or Healing Potion (never more than 3 carried).

### Hazards (the web app only)

Three dungeons hurt you unless you brought a potion; it is drunk at the door and protects the whole run.

| Dungeon | Potion (price) | Without it |
|---|---|---|
| The Frozen Citadel | Warming Draught (50) | every fight room costs 8% of max HP (never the last HP) |
| The Sunken Cathedral | Breathing Potion (80) | 3% of max HP lost after every question |
| The Ember Forge | Fire Salve (110) | a wrong answer sets you alight: 4% of max HP for the next 2 questions |

From the Cathedral up (hero level 12+) a fight room can be followed (about 1 time in 8) by an **event**: a merchant (items at 25% off), a shrine (pay HP for XP) or a chest that opens with a word (wrong answer: you lose 15% HP).

## 6. Other game modes

* **Daily Challenge** (hero level 3+): the same for everyone on a date; fight, fight, rest, fight, fight, boss. The date picks the monsters and the twist; strength follows your level (tier = level + 2, max 80). One run a day; consecutive days build a streak that adds up to +50% reward (+10% a day). A Streak Freeze (180 coins) protects a missed day. Twists: **Glass cannons** (Monsters have 30% less HP but hit 35% harder.); **Iron hides** (Every monster is armored: your hits do 2 less.); **Fury** (Every monster enrages below half HP.); **Mirror day** (Monsters often ask for the foreign word.); **Sentence day** (Monsters often speak in sentences: fill in the blank.); **Feast day** (Rewards are 50% bigger. The monsters are the usual ones.).
* **Endless Tower** (hero level 3+): floors never end. Floor n: HP +7% and damage +4.5% per floor (a boss that comes back after all three have appeared is 40% stronger per round), XP +5%, coins +6%. Floors 5, 15, 25... are resting places and every 10th floor is a boss. From floor 15 monsters speak sentences (30%) and get a rotating special ability; from 20 they enrage; from 40 +2 armor; from 45 two abilities. Boss loot: Sword of the Tower, Warden's Mail, Scholar's Crown, Stormcaller, Titan Plate, Chrono Amulet, then bundles of items. From floor 10 events can appear (about 1 floor in 14).
* **Review Guru**: one monster whose HP is about one hit per word you missed (5 to 10 words). It asks only missed words; 75% rewards, no loot. Needs at least one missed word.
* **List Boss** (web only): one long fight asking every card of one of your word lists (up to 60 per fight); a missed card comes back after a few others. No coins, XP or loot; the missed words are listed at the end.
* **Duel**: two friends climb the Tower at the same time for 10 minutes, the higher floor wins. Each uses either the standard level-20 hero or his own hero as he is; nothing is gained or lost.

## 7. Monsters

| Monster | HP | Damage | XP | Coins | Abilities |
|---|---|---|---|---|---|
| Book Mimic | 20 | 3 | 10 | 3 | - |
| Ink Raven | 35 | 5 | 20 | 6 | - |
| Quill Stalker | 50 | 5 | 30 | 10 | asks for the foreign word 25% |
| Forgotten Scribe | 70 | 7 | 50 | 18 | asks for the foreign word 40%, armor 2 |
| Dust Moth (boss) | 130 | 6 | 120 | 60 | asks for the foreign word 40%, enrages |
| Vampire Bat | 40 | 6 | 25 | 10 | asks for the foreign word 20%, lifesteal |
| Dire Wolf | 60 | 8 | 35 | 14 | asks for the foreign word 30%, combo |
| Treant | 90 | 9 | 55 | 25 | asks for the foreign word 30%, armor 2, regenerates 6 |
| Hedge Witch | 75 | 11 | 60 | 30 | asks for the foreign word 50%, timed 25, curse |
| Forest Guardian (boss) | 210 | 13 | 200 | 100 | asks for the foreign word 50%, armor 1, regenerates 5, enrages |
| Ice Golem | 120 | 12 | 70 | 35 | asks for the foreign word 40%, armor 4, shield 2 |
| Frost Wraith | 95 | 13 | 80 | 40 | asks for the foreign word 50%, lifesteal, timed 20, unavoidable |
| Warlord | 160 | 12 | 110 | 55 | asks for the foreign word 60%, enrages, combo, piercing |
| Elder Dragon (boss) | 320 | 11 | 300 | 160 | asks for the foreign word 60%, armor 2, regenerates 6, enrages, timed 30, crushing 8% max HP |
| Review Guru | 100 | 6 | 100 | 55 | asks for the foreign word 30% |
| Ink Slime | 60 | 7 | 40 | 14 | sentences 100% |
| Paper Goblin | 80 | 9 | 55 | 20 | sentences 100%, thief 8 |
| Page Wraith | 100 | 11 | 70 | 28 | asks for the foreign word 20%, lifesteal, sentences 80%, poison 3 |
| Tome Knight | 130 | 13 | 90 | 36 | asks for the foreign word 20%, armor 3, sentences 80%, silence |
| Grand Librarian (boss) | 270 | 15 | 240 | 130 | asks for the foreign word 20%, regenerates 5, enrages, timed 35, sentences 80%, curse, silence |
| Drowned Acolyte | 140 | 14 | 90 | 45 | asks for the foreign word 50%, thief 10 |
| Barnacle Crawler | 170 | 14 | 100 | 50 | asks for the foreign word 40%, armor 4, regenerates 5, shield 2 |
| Siren | 165 | 15 | 120 | 60 | asks for the foreign word 60%, lifesteal, silence |
| Drowned Knight | 200 | 13 | 150 | 75 | asks for the foreign word 60%, armor 3, combo, piercing |
| Abyssal Bishop (boss) | 400 | 12 | 400 | 220 | asks for the foreign word 60%, armor 2, regenerates 6, enrages, timed 30, sentences 40%, crushing 8% max HP, curse |
| Ember Imp | 180 | 17 | 110 | 55 | asks for the foreign word 50%, timed 20, unavoidable |
| Magma Hound | 220 | 18 | 125 | 62 | asks for the foreign word 60%, enrages, poison 3 |
| Forge Golem | 280 | 20 | 150 | 75 | asks for the foreign word 50%, armor 6, silence, shield 2 |
| Forge Overlord (boss) | 520 | 22 | 500 | 280 | asks for the foreign word 60%, armor 3, regenerates 6, enrages, timed 30, sentences 30%, piercing, crushing 5% max HP |
| Crystal Spider | 260 | 20 | 160 | 80 | asks for the foreign word 50%, lifesteal, combo, poison 4 |
| Shard Wisp | 230 | 21 | 170 | 85 | asks for the foreign word 30%, timed 18, sentences 80%, unavoidable, thief 14 |
| Geode Crab | 340 | 22 | 190 | 95 | asks for the foreign word 50%, armor 8, regenerates 6, shield 2 |
| Crystal Queen (boss) | 640 | 25 | 650 | 360 | asks for the foreign word 60%, armor 4, regenerates 7, enrages, timed 28, sentences 50%, crushing 5% max HP, curse |
| Void Walker | 330 | 30 | 220 | 110 | asks for the foreign word 60%, lifesteal, timed 20, piercing |
| Comet Wisp | 290 | 24 | 230 | 115 | asks for the foreign word 30%, timed 16, sentences 80%, unavoidable, poison 5 |
| Astral Knight | 420 | 23 | 260 | 130 | asks for the foreign word 60%, armor 9, combo, silence, shield 2 |
| Void Sovereign (boss) | 800 | 32 | 900 | 500 | asks for the foreign word 70%, armor 5, regenerates 9, enrages, timed 25, sentences 50%, crushing 6% max HP, curse, silence |

Abilities: **armor** = your hits do that much less; **regenerates** = heals that much on each wrong answer; **enrages** = x1.5 damage below half HP; **lifesteal** = heals half of the damage it deals (when hurt); **combo** = +30% per mistake in a row (3 stacks); **timed** = seconds per word; **sentences** = fill in the blank; **unavoidable** = cannot be dodged; **piercing** = ignores your armor reduction; **crushing** = extra damage as a share of your max HP; **poison** = HP lost after each of the next 3 answers; **curse** = healing halved; **silence** = no items in this fight; **shield** = only N right answers in a row hurt it; **thief** = steals coins per mistake (returned on a win).

## 8. Items, gear and the shop

Prices drop with Charisma; items sell for 60% (more with Charisma). Equipment is bought once; 4 slots: weapon, armor, charm, companion.

**Weapons**

| Item | Level | Price | Effect |
|---|---|---|---|
| Wooden Sword | 1 | 40 | +2 attack |
| Iron Sword | 3 | 130 | +5 attack |
| Steel Blade | 5 | 320 | +9 attack |
| Runed Blade | 8 | 750 | +14 attack |
| Dragon Fang | 12 | 2100 | +20 attack |
| Sword of the Tower | 14 | loot only | +26 attack |
| Stormcaller | 22 | loot only | +34 attack |

**Armor**

| Item | Level | Price | Effect |
|---|---|---|---|
| Leather Vest | 1 | 60 | +10 max HP |
| Chainmail | 4 | 220 | +25 max HP, -1 damage taken |
| Plate Armor | 7 | 650 | +50 max HP, -2 damage taken |
| Dragon Scale Mail | 11 | 2000 | +80 max HP, -3 damage taken |
| Warden's Mail | 14 | loot only | +110 max HP, -4 damage taken |
| Titan Plate | 24 | loot only | +160 max HP, -6 damage taken |

**Charms**

| Item | Level | Price | Effect |
|---|---|---|---|
| Lucky Clover | 2 | 150 | +15% coins |
| Hourglass Amulet | 5 | 300 | +8 s on timed words |
| Sage's Ring | 6 | 450 | +25% XP |
| Phoenix Feather | 8 | 600 | survives one lethal hit |
| Scholar's Crown | 16 | loot only | +30% XP, +30% coins |
| Chrono Amulet | 26 | loot only | +15 s on timed words, survives one lethal hit |

**Companions**

| Item | Level | Price | Effect |
|---|---|---|---|
| Pixie | 5 | 900 | heals 3 per right answer |
| War Hawk | 7 | 1500 | +5 damage |
| Wise Owl | 8 | 1800 | +15% XP, +15% coins |
| Shadow Cat | 9 | 2200 | 20% dodge |
| Stone Turtle | 11 | 3600 | absorbs the first hit of each fight |
| Baby Dragon | 13 | 5900 | heals 2 per right answer, +10 damage |

**Consumables**

| Item | Level | Price | Effect |
|---|---|---|---|
| Letter Scroll | 1 | 15 | Reveals the first letter of the answer. |
| Counting Rune | 1 | 15 | Reveals how many letters the answer has. |
| Oracle's Eye | 3 | 35 | Reveals the first letter and the letter count. |
| Healing Potion | 1 | 25 | Restores 40% of your max HP. |
| Elixir of Life | 3 | 70 | Fully restores your HP. |
| Fire Bomb | 1 | 30 | Deals 20 damage to the monster. |
| Lightning Rune | 4 | 90 | Deals 55 damage to the monster. |
| Meteor Scroll | 8 | 260 | Deals 140 damage to the monster. |
| Ward Scroll | 1 | 40 | Absorbs the next monster hit completely. |
| Passage Scroll | 1 | 35 | Skip the current word: no damage, no penalty. |
| Tome of Wisdom | 3 | 80 | Doubles the XP of this fight's victory. |
| Golden Idol | 3 | 60 | Doubles the coins of this fight's victory. |
| Streak Freeze | 1 | 180 | Saves your daily streak when you miss a day. Used by itself. Buy once a week, carry at most 3. |
| Name Tag | 1 | 900 | Gives a companion a name of your choice. A very rare drop. |

Pets' food (20-30 coins) and treats (rare drops) are in section 9.

## 9. Companions

The companions of the shop (Pixie, War Hawk, Wise Owl, Shadow Cat, Stone Turtle, Baby Dragon) are living pets: they get hungry, have moods, like certain food and being petted at certain times of day, and their bonus grows with their bond (5 levels, x1 to x1.6). A neglected pet gives less; a pet in a good mood sometimes leaves a gift. Rare treats drop after fights while a pet is looked after (4%, bosses 25%). The details are deliberately not shown as numbers in the game, so they are not listed here; see `web/src/dungeon/pets.ts`.

## 10. Titles and the bestiary

Titles are earned by levels (5, 10, 20), daily streaks (5, 10, 20, 50), finishing certain dungeons, defeating 50 / 250 monsters, meeting 10 / 25 / all monster kinds, reaching Tower floor 10 / 30, and pet achievements. The bestiary counts every monster kind you have beaten.

## 11. Where to change things

* Numbers (monsters, items, dungeons, stats): `desktop/dungeon/*.py`, exported to `web/src/dungeon/data.json` by `web/tools/export_dungeon_data.py`. **Careful:** that exporter does not know the web-only items; run it only after re-merging them.
* Rules: `web/src/dungeon/*.ts` (and the Python twin). After a rule change: regenerate the golden files and run the tests (see the README).
* This document: `python3 tools/make_dungeon_doc.py`.
