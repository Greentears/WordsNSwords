"""Deleted / edited cards (ops) and progress, merged the same way as on the phone (web/src/core/ops.ts, progress.ts).

Both apps share one online copy, so these rules must give the same result on both sides; tests/test_cloud.py checks
them against results made by the TypeScript code (web/tests/cloud_golden.json). No Qt here.
"""
from __future__ import annotations

import json
from typing import Any

EDIT_FIELDS = ("translation", "sentence", "sentence_translation")
OP_KINDS = ("del", "restore", "edit")


def _number(v: Any) -> bool:
    return isinstance(v, (int, float)) and not isinstance(v, bool)


def stable(v: Any) -> str:
    """JSON with sorted keys (by UTF-16 code unit, like JavaScript), so the same content gives the same text everywhere."""
    if isinstance(v, list):
        return "[" + ",".join(stable(x) for x in v) + "]"
    if isinstance(v, dict):
        keys = sorted(v, key=lambda k: k.encode("utf-16-be", "surrogatepass"))
        return "{" + ",".join(json.dumps(k, ensure_ascii=False) + ":" + stable(v[k]) for k in keys) + "}"
    if isinstance(v, float) and v.is_integer() and abs(v) < 1e21:
        v = int(v)
    return json.dumps(v, ensure_ascii=False)


# ---- ops -------------------------------------------------------------------------------------------------------

def clean_ops(items: Any) -> list[dict]:
    out: list[dict] = []
    if not isinstance(items, list):
        return out
    for o in items:
        if not isinstance(o, dict) or not _number(o.get("t")) or not isinstance(o.get("word"), str) or o.get("op") not in OP_KINDS:
            continue
        op = {"t": o["t"], "op": o["op"], "word": o["word"]}
        for f in EDIT_FIELDS:
            if isinstance(o.get(f), str):
                op[f] = o[f]
        out.append(op)
    return out


def union_ops(a: list[dict], b: list[dict]) -> list[dict]:
    """Both lists as one, without doubles, oldest first."""
    seen: set[str] = set()
    items: list[tuple[int, dict]] = []
    for o in [*a, *b]:
        key = stable(o)
        if key not in seen:
            seen.add(key)
            items.append((len(items), o))
    return [o for _, o in sorted(items, key=lambda p: (p[1]["t"], p[0]))]


def compact_ops(ops: list[dict]) -> list[dict]:
    """The shortest form: per card the latest delete / restore entry and one entry holding all its edits."""
    state: dict[str, dict] = {}
    edits: dict[str, dict] = {}
    for o in union_ops([], ops):
        if o["op"] != "edit":
            state[o["word"]] = o
            continue
        e = edits.setdefault(o["word"], {"t": 0, "op": "edit", "word": o["word"]})
        for f in EDIT_FIELDS:
            if f in o:
                e[f] = o[f]
        e["t"] = o["t"]
    return union_ops(list(state.values()), list(edits.values()))


def same_ops(a: list[dict], b: list[dict]) -> bool:
    return stable(compact_ops(a)) == stable(compact_ops(b))


def deleted_words(ops: list[dict]) -> set[str]:
    """The cards that are deleted right now (the latest delete / restore entry of each card decides)."""
    gone: set[str] = set()
    for o in ops:
        if o["op"] == "del":
            gone.add(o["word"])
        elif o["op"] == "restore":
            gone.discard(o["word"])
    return gone


def edits_of(ops: list[dict]) -> dict[str, dict[str, str]]:
    """Per card the edited fields (the latest value of each)."""
    out: dict[str, dict[str, str]] = {}
    for o in ops:
        if o["op"] == "edit":
            e = out.setdefault(o["word"], {})
            for f in EDIT_FIELDS:
                if f in o:
                    e[f] = o[f]
    return out


# ---- progress --------------------------------------------------------------------------------------------------

# progress: {word: [level or None, fails, time of the last change in ms]}

def clean_progress(v: Any) -> dict[str, list]:
    out: dict[str, list] = {}
    if not isinstance(v, dict):
        return out
    for word, e in v.items():
        if (isinstance(e, list) and len(e) == 3 and (e[0] is None or _number(e[0])) and _number(e[1]) and _number(e[2])):
            out[word] = [e[0], e[1], e[2]]
    return out


def _compact(e: list) -> str:
    return json.dumps(e, separators=(",", ":"))


def merge_progress_entries(a: dict[str, list], b: dict[str, list]) -> dict[str, list]:
    """The newer entry of each card (on a tie the same one everywhere: the smaller text)."""
    out = dict(a)
    for word, e in b.items():
        cur = out.get(word)
        if cur is None or e[2] > cur[2] or (e[2] == cur[2] and _compact(e) < _compact(cur)):
            out[word] = e
    return out


def same_progress(a: dict[str, list], b: dict[str, list]) -> bool:
    return a.keys() == b.keys() and all(_compact(a[w]) == _compact(b[w]) for w in a)


def _key(level: int | None, fails: int) -> str:
    return f"{level}|{fails}"


class ProgressTracker:
    """Remembers when each card's level / fails last changed on this computer (cards have .word .level .fails)."""

    def __init__(self, words, stamps: dict[str, int] | None = None):
        self.stamps: dict[str, int] = dict(stamps or {})
        self._seen = {w.word: _key(w.level, w.fails) for w in words}

    def update(self, words, now: int) -> bool:
        """Cards whose level / fails differ from last time get the time `now`. True when any did."""
        changed = False
        for w in words:
            key = _key(w.level, w.fails)
            if self._seen.get(w.word, _key(None, 0)) == key:
                continue
            self._seen[w.word] = key
            self.stamps[w.word] = now
            changed = True
        return changed

    def _stamp_of(self, w) -> int:
        return self.stamps.get(w.word, 1 if (w.level is not None or w.fails > 0) else 0)

    def snapshot(self, words) -> dict[str, list]:
        """The cards with progress (or with a change that must reach the other devices)."""
        out = {}
        for w in words:
            t = self._stamp_of(w)
            if t > 0:
                out[w.word] = [w.level, w.fails, t]
        return out

    def merge(self, words, remote: dict[str, list], top_level: int) -> bool:
        """Take the entries that are newer than what is here. Changes the cards; True when any card changed."""
        changed = False
        for w in words:
            r = remote.get(w.word)
            if r is None or r[2] <= self._stamp_of(w):
                continue
            level = r[0] if (r[0] is None or (isinstance(r[0], int) and 0 <= r[0] <= top_level)) else None
            fails = r[1] if isinstance(r[1], int) and r[1] > 0 else 0
            if _key(w.level, w.fails) != _key(level, fails):
                w.level, w.fails = level, fails
                changed = True
            self.stamps[w.word] = int(r[2])
            self._seen[w.word] = _key(level, fails)
        return changed


# ---- statistics and dungeon save (port of web/src/core/extras.ts) ------------------------------------------------

COUNTER_KEYS = ("sessions", "cards_reviewed", "known", "unknown")


def _count(v: Any) -> int:
    return int(v) if isinstance(v, (int, float)) and not isinstance(v, bool) and v > 0 and v == v and v != float("inf") else 0


def counters(v: Any) -> dict[str, int]:
    o = v if isinstance(v, dict) else {}
    return {k: _count(o.get(k)) for k in COUNTER_KEYS}


def add_counters(a: dict, b: dict) -> dict[str, int]:
    return counters({k: a.get(k, 0) + b.get(k, 0) for k in COUNTER_KEYS})


def sub_counters(a: dict, b: dict) -> dict[str, int]:
    """a - b, never below 0."""
    return counters({k: a.get(k, 0) - b.get(k, 0) for k in COUNTER_KEYS})


def clean_stats_map(v: Any) -> dict[str, dict[str, int]]:
    return {str(k): counters(c) for k, c in v.items() if isinstance(c, dict)} if isinstance(v, dict) else {}


def same_stats_map(a: dict, b: dict) -> bool:
    return stable(a) == stable(b)


def sum_others(stats: dict[str, dict], me: str) -> dict[str, int]:
    total = counters({})
    for device, c in stats.items():
        if device != me:
            total = add_counters(total, c)
    return total


def clean_dungeon(v: Any) -> dict | None:
    """{t, hero, save}; save None = started over."""
    if not isinstance(v, dict) or "save" not in v:
        return None
    t, save = v.get("t"), v["save"]
    if not isinstance(t, (int, float)) or isinstance(t, bool) or (save is not None and not isinstance(save, dict)):
        return None
    hero = v.get("hero")
    return {"t": t, "hero": hero if isinstance(hero, str) else None, "save": save}


def newer_dungeon(a: dict | None, b: dict | None) -> dict | None:
    if a is None or b is None:
        return a if b is None else b
    if a["t"] != b["t"]:
        return a if a["t"] > b["t"] else b
    return a if stable(a) <= stable(b) else b


def same_dungeon(a: dict | None, b: dict | None) -> bool:
    return a is b if a is None or b is None else stable(a) == stable(b)
