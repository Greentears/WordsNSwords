"""Balance table for the story dungeons (expected values, no randomness).

    python tools/simulate_dungeons.py

For a hero of the dungeon's entry level, with typical gear, and answer accuracy p, each fight shows:
  q    = how many words you must answer to win
  hp%  = expected share of your max HP lost in that fight (before potions and rests)
A dungeon row adds up its fights; rests give back part of your HP, so "net" is what is left to lose.
Aim: ordinary fights 6-18 %, bosses 25-45 %, a whole dungeon below ~100 % net at 80 % accuracy with no stat points.
"""
import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "desktop"))
from dungeon import config, stats as S  # noqa: E402
from dungeon.dungeons import DUNGEONS  # noqa: E402
from dungeon.models import Player  # noqa: E402

# level -> (attack, hp, reduction) of the gear a player of that level typically owns
GEAR = {1: (2, 10, 0), 4: (5, 25, 1), 6: (9, 25, 1), 8: (14, 50, 2), 12: (14, 50, 2),
        16: (20, 80, 3), 21: (20, 80, 3), 26: (26, 110, 4)}
LEVELS_GAINED = 2          # a hero has gained about this many levels by the time he reaches the boss


def hero(level: int, points_share: float = 0.0) -> Player:
    """A hero; `points_share` of his stat points go into strength and constitution."""
    gear = GEAR[max(k for k in GEAR if k <= level)]
    pts = S.POINTS_PER_LEVEL * (level - 1) * points_share
    st = {k: 0 for k in S.STAT_KEYS}
    st["strength"], st["constitution"] = round(pts / 2), round(pts / 2)
    p = Player(level=level, stats=st)
    p.gear_attack, p.gear_reduction = gear[0], gear[2]
    p.stat_hp = S.effects(st).hp
    p.max_hp = config.BASE_MAX_HP + config.LEVEL_HP_GAIN * (level - 1) + gear[1] + p.stat_hp
    return p


def fight(p: Player, m: config.MonsterSpec, accuracy: float = 0.8):
    fx = p.effects
    acc = accuracy - (0.05 if m.time_limit else 0) - (0.04 if m.reverse_chance >= 0.5 else 0)
    dmg = max(1, p.attack_power - max(0, m.armor - fx.armor_ignore))
    kills = math.ceil(m.max_hp / dmg)
    if m.streak:                                  # hits only count after a run of correct answers
        questions = kills + (m.streak - 1) * kills * 0.5 / acc
    else:
        questions = kills / acc
    questions = kills / acc if not m.streak else questions
    wrong = questions * (1 - acc)
    wrong += m.regen * wrong / dmg                # healing it does makes you answer a bit more
    red = 0 if m.pierce else p.gear_reduction
    hit = max(1, m.damage - red)
    if m.enrage:
        hit *= 1.25
    if m.combo:
        hit *= 1.15
    hit += m.percent_damage * p.max_hp
    hit = min(hit, config.MAX_HIT_FRACTION * p.max_hp)
    dodge = 0 if m.unavoidable else min(fx.dodge_pct, S.DODGE_TOTAL_LIMIT) / 100
    lost = wrong * (1 - dodge) * hit
    lost += m.poison * config.POISON_TURNS * 0.4 * wrong * (1 - dodge)
    return questions, 100 * lost / p.max_hp


def main():
    for share, label in ((0.0, "no stat points"), (0.5, "half the points in strength/constitution")):
        print(f"\n##### {label}, accuracy 80 % #####")
        for d in DUNGEONS.values():
            if d.kind != "story":
                continue
            p = hero(d.min_level + LEVELS_GAINED, share)
            total = rests = 0.0
            cells = []
            for r in d.rooms:
                if r.kind in ("monster", "boss") and r.monster:
                    m = config.MONSTERS[r.monster]
                    q, lost = fight(p, m)
                    total += lost
                    cells.append(f"{m.name[:14]:<14} q{q:>3.0f} {lost:>4.0f}%" + (" B" if m.boss else ""))
                elif r.kind == "rest":
                    rests += 100 * r.heal_fraction
            print(f"\n{d.name} (enter at level {d.min_level}, fight as level {p.level}: {p.max_hp} HP, {p.attack_power} attack)")
            for c in cells:
                print("   ", c)
            print(f"    total lost {total:.0f} %, rests give {rests:.0f} %")


if __name__ == "__main__":
    main()
