#!/usr/bin/env python3
"""Writes docs/DUNGEON.md. The tables come from web/src/dungeon/data.json (so they follow the game data);
the rules in the prose were written from web/src/dungeon/*.ts. Re-run after changing the data:
    python3 tools/make_dungeon_doc.py"""
import json, pathlib

root = pathlib.Path(__file__).resolve().parent.parent
d = json.loads((root / "web/src/dungeon/data.json").read_text())
k, T, D = d["constants"], d["tower"], d["daily"]
mon = {m["key"]: m for m in d["monsters"]}
items = {i["key"]: i for i in d["items"]}
out = []
w = out.append

ABIL = [("reverse_chance", "asks for the foreign word"), ("armor", "armor"), ("regen", "regenerates"), ("enrage", "enrages"),
        ("lifesteal", "lifesteal"), ("combo", "combo"), ("time_limit", "timed"), ("cloze_chance", "sentences"),
        ("unavoidable", "unavoidable"), ("pierce", "piercing"), ("percent_damage", "crushing"), ("poison", "poison"),
        ("curse", "curse"), ("silence", "silence"), ("streak", "shield"), ("thief", "thief")]

def abil(m):
    parts = []
    for key, label in ABIL:
        v = m[key]
        if not v: continue
        if key == "reverse_chance": parts.append(f"{label} {round(v*100)}%")
        elif key == "cloze_chance": parts.append(f"{label} {round(v*100)}%")
        elif key == "percent_damage": parts.append(f"{label} {round(v*100)}% max HP")
        elif v is True: parts.append(label)
        else: parts.append(f"{label} {v}")
    return ", ".join(parts) or "-"

w("# The dungeon: how it works\n")
w("_This file is written by `tools/make_dungeon_doc.py`: the tables follow `web/src/dungeon/data.json`, the rules were read from "
  "`web/src/dungeon/*.ts` (the phone app, which is the one that gets new features; the PC game in `desktop/dungeon/` keeps the same "
  "core rules, checked by the golden tests)._\n")

w("## 1. The idea\n")
w("A fight is a vocabulary quiz. The game shows a word from **your own deck**; a right answer hurts the monster, a wrong answer lets the "
  "monster hurt you. Nothing in the dungeon changes your cards' levels (Known, Learning...): it only reads the deck.\n")

w("## 2. Words: how many are needed, and which are asked\n")
w("**Needed: the total number of cards in the deck, not a category.** Every card counts, whatever its level or list (archived cards too, for the unlock count).\n")
w("| What | Words needed |\n|---|---|\n| Dungeon tab, daily challenge, Review Guru, duels | 20 |\n"
  "| Story dungeon no. 1 (Cellar) | 20 |")
for i, dg in enumerate([x for x in d["dungeons"] if x["kind"] == "story"][1:], start=1):
    w(f"| Story dungeon no. {i+1} ({dg['name']}) | {20 + 10*i} |")
w("| Endless Tower | 50 |\n")
w("(rule: 20 for the first story dungeon, +10 for each one after it, 50 for the Tower; `core/dungeonwords.ts`). "
  "A dungeon also needs a **hero level** and, for the later ones, the **previous dungeon cleared once** (section 5).\n")
w("**Which words are asked.** Any card that is not archived and has both a word and a translation. A card is picked at random with a weight "
  "by its level:\n")
w("| Card level | Weight |\n|---|---|")
names = {1: "Learning", 2: "Almost there", 0: "To verify", 3: "Known", None: "New (never studied)"}
for lv, wt in d["level_weights"]: w(f"| {names[lv]} | {wt:g} |")
w("\nSo unfamiliar and shaky words come up most, Known ones least. **Bosses** ask only Learning (5), Almost there (4) and To verify (1.5), "
  "and fall back to the normal weights if the deck has none. A word you got wrong in the dungeon has its weight **doubled** until you answer it "
  "right twice in a row (it then leaves the 'missed' list). The last 10 cards asked are skipped, so the same word does not repeat at once. "
  "Some questions ask for the foreign word instead (reverse); how often depends on the monster (the 'asks for the foreign word' share in the tables); "
  "some monsters ask sentences with a blank. Answers are checked like in the quizzes (accents and small typos are forgiven with a note; Japanese and Korean accept the script or the romanization).\n")

w("## 3. A fight\n")
w(f"* **Right answer:** the hero hits. Damage = attack power x a random 85-115% (spread {k['DAMAGE_SPREAD']*100:.0f}%), minus the monster's armor (at least 1), plus any companion bonus damage.")
w(f"* **Wrong answer** (also Skip and a timeout): the monster hits for its damage, +-1, minus your armor reduction (at least 1) and never more than {k['MAX_HIT_FRACTION']*100:.0f}% of your max HP in one blow. Skip hits only {k['SKIP_DAMAGE_FACTOR']*100:.0f}% as hard and the word counts as missed.")
w("* Death: you are healed fully and face the same room again with a fresh monster. Nothing is lost.")
w("* Leaving a fight saves it; you continue with the monster's HP as it was.")
w("* Dodge, a Ward Scroll (or Stone Turtle) and the Phoenix Feather can cancel or survive a hit. Unavoidable monsters ignore dodge.")
w(f"* **Hero:** level 1 = {k['BASE_MAX_HP']} max HP and {k['BASE_PLAYER_DAMAGE']} attack. Each level: +{k['LEVEL_HP_GAIN']} max HP, +{k['PLAYER_DAMAGE_PER_LEVEL']} attack, full heal, 2 stat points. "
  "XP needed from level L to L+1 = 150 + 100 x (L-1) (150, 250, 350...). Attack also gets weapon attack and Strength %.\n")

w("## 4. Stats (2 points per level)\n")
w("| Stat | Each point gives | Limit |\n|---|---|---|")
w("| Strength | +2.5% damage; every 5 points ignore 1 armor | none |")
w("| Constitution | +5 max HP; 1% of max HP healed after each win | win-heal capped at 50% |")
w("| Dexterity | dodge chance (diminishing returns); +1 s on timed questions per 3 points | dodge max 35% |")
w("| Intelligence | +3% power of healing and damage items | none |")
w("| Charisma | +1.5% coins; shop discount; better sell price | discount max 25%, sell bonus max 20% |")
w("| Wisdom | extra XP on correct answers for words you still learn (To verify / Learning / Almost there) | max +50% |")
w("\nThe first respec is free; later ones cost 50 + 10 x level coins.\n")

w("## 5. Dungeons\n")
w("Rewards: every fight gives the monster's XP and its coins + 5; treasure rooms give coins and XP; rest rooms heal a share of max HP; "
  "finishing a dungeon gives a bonus. A **story dungeon you already cleared pays 50%** of XP and coins when replayed. "
  "A dungeon with 'requires' stays locked until that one has been cleared once.\n")
w("| Dungeon | Hero level | Needs cleared | Words | Rooms | Finish XP / coins | Treasure | HP / dmg |\n|---|---|---|---|---|---|---|---|")
story = [x for x in d["dungeons"] if x["kind"] == "story"]
for i, x in enumerate(story):
    tr = [r for r in x["rooms"] if r["kind"] == "treasure"]
    tt = f"{tr[0]['coins']} c / {tr[0]['xp']} xp" if tr else "-"
    req = next((y["name"] for y in d["dungeons"] if y["key"] == x["requires"]), "-")
    w(f"| {x['name']} | {x['min_level']} | {req} | {20+10*i} | {len(x['rooms'])} | {x['complete_xp']} / {x['complete_coins']} | {tt} | x{x['hp_scale']:g} / x{x['damage_scale']:g} |")
w("\nRoom order of each dungeon (monster names; R = rest, T = treasure, boss in capitals):\n")
for x in story:
    seq = []
    for r in x["rooms"]:
        if r["kind"] == "rest": seq.append("R")
        elif r["kind"] == "treasure": seq.append("T")
        else:
            n = mon[r["monster"]]["name"]
            seq.append(n.upper() if r["kind"] == "boss" else n)
    w(f"* **{x['name']}**: " + " → ".join(seq))
w("\nStory bosses drop nothing; the only boss loot is in the Endless Tower. After a fight a small chance (5%) gives a Letter Scroll, Counting Rune or Healing Potion (never more than 3 carried).\n")

w("### Hazards (the web app only)\n")
w("Three dungeons hurt you unless you brought a potion; it is drunk at the door and protects the whole run.\n")
w("| Dungeon | Potion (price) | Without it |\n|---|---|---|")
w(f"| The Frozen Citadel | Warming Draught (50) | every fight room costs 8% of max HP (never the last HP) |")
w(f"| The Sunken Cathedral | Breathing Potion (80) | 3% of max HP lost after every question |")
w(f"| The Ember Forge | Fire Salve (110) | a wrong answer sets you alight: 4% of max HP for the next 2 questions |\n")
w("From the Cathedral up (hero level 12+) a fight room can be followed (about 1 time in 8) by an **event**: a merchant (items at 25% off), "
  "a shrine (pay HP for XP) or a chest that opens with a word (wrong answer: you lose 15% HP).\n")

w("## 6. Other game modes\n")
w("* **Daily Challenge** (hero level %d+): the same for everyone on a date; fight, fight, rest, fight, fight, boss. The date picks the monsters and the twist; strength follows your level (tier = level + %d, max %d). One run a day; consecutive days build a streak that adds up to +%d%% reward (+%d%% a day). A Streak Freeze (180 coins) protects a missed day. Twists: %s." %
  (D["min_level"], D["tier_bonus"], D["max_tier"], D["streak_max"]*100, D["streak_step"]*100, "; ".join(f"**{t[1]}** ({t[2]})" for t in D["twists"])))
w("* **Endless Tower** (hero level 3+): floors never end. Floor n: HP +7% and damage +4.5% per floor (a boss that comes back after all three have appeared is 40% stronger per round), "
  "XP +5%, coins +6%. Floors 5, 15, 25... are resting places and every 10th floor is a boss. From floor 15 monsters speak sentences (30%) and get a rotating special ability; from 20 they enrage; from 40 +2 armor; from 45 two abilities. "
  "Boss loot: " + ", ".join(items[x]["name"] for x in T["loot"]) + ", then bundles of items. From floor 10 events can appear (about 1 floor in 14).")
w("* **Review Guru**: one monster whose HP is about one hit per word you missed (5 to 10 words). It asks only missed words; 75% rewards, no loot. Needs at least one missed word.")
w("* **List Boss** (web only): one long fight asking every card of one of your word lists (up to 60 per fight); a missed card comes back after a few others. No coins, XP or loot; the missed words are listed at the end.")
w("* **Duel**: two friends climb the Tower at the same time for 10 minutes, the higher floor wins. Each uses either the standard level-20 hero or his own hero as he is; nothing is gained or lost.\n")

w("## 7. Monsters\n")
w("| Monster | HP | Damage | XP | Coins | Abilities |\n|---|---|---|---|---|---|")
for m in d["monsters"]:
    name = m["name"] + (" (boss)" if m["boss"] else "")
    w(f"| {name} | {m['max_hp']} | {m['damage']} | {m['xp']} | {m['coins']} | {abil(m)} |")
w("\nAbilities: **armor** = your hits do that much less; **regenerates** = heals that much on each wrong answer; **enrages** = x1.5 damage below half HP; "
  "**lifesteal** = heals half of the damage it deals (when hurt); **combo** = +30% per mistake in a row (3 stacks); **timed** = seconds per word; **sentences** = fill in the blank; "
  "**unavoidable** = cannot be dodged; **piercing** = ignores your armor reduction; **crushing** = extra damage as a share of your max HP; **poison** = HP lost after each of the next 3 answers; "
  "**curse** = healing halved; **silence** = no items in this fight; **shield** = only N right answers in a row hurt it; **thief** = steals coins per mistake (returned on a win).\n")

w("## 8. Items, gear and the shop\n")
w("Prices drop with Charisma; items sell for 60% (more with Charisma). Equipment is bought once; 4 slots: weapon, armor, charm, companion.\n")
for kind, slot, title in (("equipment", "weapon", "Weapons"), ("equipment", "armor", "Armor"), ("equipment", "charm", "Charms"), ("equipment", "companion", "Companions")):
    w(f"**{title}**\n\n| Item | Level | Price | Effect |\n|---|---|---|---|")
    for i in d["items"]:
        if i["kind"] != kind or i["slot"] != slot: continue
        eff = []
        for key, label in (("attack", "+{} attack"), ("hp", "+{} max HP"), ("reduction", "-{} damage taken"), ("xp_pct", "+{}% XP"), ("coin_pct", "+{}% coins"),
                           ("time", "+{} s on timed words"), ("dodge_pct", "{}% dodge"), ("heal_on_correct", "heals {} per right answer"), ("bonus_damage", "+{} damage")):
            if i[key]: eff.append(label.format(i[key]))
        if i["phoenix"]: eff.append("survives one lethal hit")
        if i["start_ward"]: eff.append("absorbs the first hit of each fight")
        price = f"{i['price']}" if i["shop"] else "loot only"
        w(f"| {i['name']} | {i['level']} | {price} | {', '.join(eff)} |")
    w("")
w("**Consumables**\n\n| Item | Level | Price | Effect |\n|---|---|---|---|")
for i in d["items"]:
    if i["kind"] != "consumable" or not i["shop"] or i["effect"] in ("pet_food", "pet_treat"): continue
    w(f"| {i['name']} | {i['level']} | {i['price']} | {i['description']} |")
w("\nPets' food (20-30 coins) and treats (rare drops) are in section 9.\n")

w("## 9. Companions\n")
w("The companions of the shop (Pixie, War Hawk, Wise Owl, Shadow Cat, Stone Turtle, Baby Dragon) are living pets: they get hungry, have moods, like certain food and being petted at certain times of day, "
  "and their bonus grows with their bond (5 levels, x1 to x1.6). A neglected pet gives less; a pet in a good mood sometimes leaves a gift. "
  "Rare treats drop after fights while a pet is looked after (4%, bosses 25%). The details are deliberately not shown as numbers in the game, so they are not listed here; see `web/src/dungeon/pets.ts`.\n")

w("## 10. Titles and the bestiary\n")
w("Titles are earned by levels (5, 10, 20), daily streaks (5, 10, 20, 50), finishing certain dungeons, defeating 50 / 250 monsters, meeting 10 / 25 / all monster kinds, "
  "reaching Tower floor 10 / 30, and pet achievements. The bestiary counts every monster kind you have beaten.\n")

w("## 11. Where to change things\n")
w("* Numbers (monsters, items, dungeons, stats): `desktop/dungeon/*.py`, exported to `web/src/dungeon/data.json` by `web/tools/export_dungeon_data.py`. **Careful:** that exporter does not know the web-only items; run it only after re-merging them.")
w("* Rules: `web/src/dungeon/*.ts` (and the Python twin). After a rule change: regenerate the golden files and run the tests (see the README).")
w("* This document: `python3 tools/make_dungeon_doc.py`.")

(root / "docs" / "DUNGEON.md").write_text("\n".join(out) + "\n")
print("written", len(out), "lines")
