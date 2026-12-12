"""Online copy shared with the phone app (Firebase Firestore, plain REST). Port of web/src/core/cloud.ts: the same
documents, the same part ids, the same merge rules. No Qt, no extra packages (urllib).

Collection `additions`:
    <slug>__<deck>            the list: parts (ids), ops (deleted / edited cards), progress, updated
    <slug>__<deck>__p<hash>   one checked AI answer (field `data`)
The config (projectId, apiKey) is the one the phone app uses: web/public/firebase-config.json.

On this computer the files of users/<name>/<deck>/ hold the words, so a part is not kept in memory: the caller says which
parts it already applied (`known`) and gets back the ones it does not have.
"""
from __future__ import annotations

import json
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable

from cloud_data import (clean_dungeon, clean_stats_map, newer_dungeon, same_dungeon, same_stats_map, clean_ops, clean_progress, compact_ops, merge_progress_entries, same_ops, same_progress,
                        stable, union_ops)

Fetch = Callable[[str, str, "str | None"], "tuple[int, str]"]    # (method, url, body) -> (status, text); status 0 = no connection
TIMEOUT = 15


def default_fetch(method: str, url: str, body: str | None = None, timeout: float | None = None) -> tuple[int, str]:
    request = urllib.request.Request(url, data=body.encode("utf-8") if body else None, method=method,
                                     headers={"content-type": "application/json"} if body else {})
    try:
        with urllib.request.urlopen(request, timeout=timeout or TIMEOUT) as response:
            return response.status, response.read().decode("utf-8")
    except urllib.error.HTTPError as exc:
        return exc.code, exc.read().decode("utf-8", "replace")
    except (urllib.error.URLError, OSError, ValueError):
        return 0, ""


# ---- config ------------------------------------------------------------------------------------------------------

@dataclass(frozen=True)
class Config:
    project_id: str
    api_key: str


def parse_config(data: Any) -> Config | None:
    if not isinstance(data, dict):
        return None
    project, key = data.get("projectId"), data.get("apiKey")
    if isinstance(project, str) and project.strip() and isinstance(key, str) and key.strip():
        return Config(project.strip(), key.strip())
    return None


def load_config(root: Path) -> Config | None:
    """The phone app's config file (web/public/firebase-config.json), or local/firebase-config.json to override it."""
    for path in (root / "local" / "firebase-config.json", root / "web" / "public" / "firebase-config.json"):
        try:
            config = parse_config(json.loads(path.read_text(encoding="utf-8")))
        except (OSError, ValueError):
            continue
        if config:
            return config
    return None


# ---- ids ---------------------------------------------------------------------------------------------------------

def doc_id(slug: str, deck: str) -> str:
    return f"{slug}__{deck}"


def _imul(a: int, b: int) -> int:
    return (a * b) & 0xFFFFFFFF


def hash_text(text: str) -> str:
    """53-bit hash (cyrb53) of the UTF-16 code units of a text, as 14 hex characters: the same as the phone's hashText."""
    h1, h2 = 0xDEADBEEF, 0x41C6CE57
    data = text.encode("utf-16-le", "surrogatepass")
    for i in range(0, len(data), 2):
        c = data[i] | (data[i + 1] << 8)
        h1 = _imul(h1 ^ c, 2654435761)
        h2 = _imul(h2 ^ c, 1597334677)
    h1 = _imul(h1 ^ (h1 >> 16), 2246822507) ^ _imul(h2 ^ (h2 >> 13), 3266489909)
    h2 = _imul(h2 ^ (h2 >> 16), 2246822507) ^ _imul(h1 ^ (h1 >> 13), 3266489909)
    return format(4294967296 * (2097151 & h2) + (h1 & 0xFFFFFFFF), "x").rjust(14, "0")


def part_id(addition: dict) -> str:
    return hash_text(stable(addition))


def _part_doc(doc: str, part: str) -> str:
    return f"{doc}__p{part}"


def _url(config: Config, doc: str, extra: str = "") -> str:
    q = urllib.parse.quote
    return (f"https://firestore.googleapis.com/v1/projects/{q(config.project_id, safe='')}/databases/(default)/documents/"
            f"additions/{q(doc, safe='')}?key={q(config.api_key, safe='')}{extra}")


def _parse_list(value: Any) -> list:
    try:
        data = json.loads(value) if isinstance(value, str) else None
    except ValueError:
        return []
    return data if isinstance(data, list) else []


# ---- REST --------------------------------------------------------------------------------------------------------

@dataclass
class Manifest:
    parts: list[str] = field(default_factory=list)
    legacy: list[dict] = field(default_factory=list)       # versions before 1.15 kept every answer in one field
    ops: list[dict] = field(default_factory=list)
    progress: dict[str, list] = field(default_factory=dict)
    stats: dict[str, dict] = field(default_factory=dict)
    dungeon: dict | None = None


def _field(doc: dict, name: str) -> Any:
    return (((doc.get("fields") or {}).get(name)) or {}).get("stringValue")


def load_manifest(config: Config, doc: str, fetch: Fetch = default_fetch) -> Manifest | None:
    """The list of a name; empty when there is nothing yet; None when it could not be reached."""
    status, text = fetch("GET", _url(config, doc), None)
    if status == 404:
        return Manifest()
    if status != 200:
        return None
    try:
        data = json.loads(text)
    except ValueError:
        return None
    try:
        progress = json.loads(_field(data, "progress") or "null")
    except ValueError:
        progress = None
    def _json(name: str) -> Any:
        try:
            return json.loads(_field(data, name) or "null")
        except ValueError:
            return None

    return Manifest(
        stats=clean_stats_map(_json("stats")),
        dungeon=clean_dungeon(_json("dungeon")),
        parts=[p for p in _parse_list(_field(data, "parts")) if isinstance(p, str)],
        legacy=[x for x in _parse_list(_field(data, "data")) if isinstance(x, dict)],
        ops=clean_ops(_parse_list(_field(data, "ops"))),
        progress=clean_progress(progress),
    )


def load_part(config: Config, doc: str, part: str, fetch: Fetch = default_fetch) -> dict | None:
    status, text = fetch("GET", _url(config, _part_doc(doc, part)), None)
    if status != 200:
        return None
    try:
        data = json.loads(_field(json.loads(text), "data") or "null")
    except ValueError:
        return None
    return data if isinstance(data, dict) else None


def _patch(config: Config, doc: str, fields: dict[str, str], fetch: Fetch) -> bool:
    now = datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")
    names = [*fields, "updated"]
    mask = "".join(f"&updateMask.fieldPaths={n}" for n in names)
    body = json.dumps({"fields": {k: {"stringValue": v} for k, v in {**fields, "updated": now}.items()}})
    status, _ = fetch("PATCH", _url(config, doc, mask), body)
    return 200 <= status < 300


# ---- sync --------------------------------------------------------------------------------------------------------

@dataclass
class Local:
    """What this computer wants to send: answers not online yet, its deleted / edited cards, its progress."""
    additions: list[dict] = field(default_factory=list)
    ops: list[dict] = field(default_factory=list)
    progress: dict[str, list] = field(default_factory=dict)
    stats: dict[str, dict] = field(default_factory=dict)     # only this computer's counters: {device id: counters}
    dungeon: dict | None = None                              # {t, hero, save} or None


@dataclass
class Result:
    new_additions: list[tuple[str, dict]]    # (part id, answer) that this computer did not have: apply them
    ops: list[dict]                          # everything, merged and short
    progress: dict[str, list]                # everything, merged
    stats: dict[str, dict]                   # every device's counters
    dungeon: dict | None                     # the newer save
    sent: list[str]                          # part ids that are online now (so no longer pending)
    saved: bool                              # False when something could not be sent (tried again later)


def sync_online(config: Config, doc: str, local: Local, known: set[str], fetch: Fetch = default_fetch) -> Result | None:
    """Make the online copy and this computer the same. `known`: ids of the parts this computer already applied.
    Returns None when the online copy could not be read completely (nothing is changed then)."""
    m = load_manifest(config, doc, fetch)
    if m is None:
        return None
    pending = {part_id(a): a for a in local.additions}
    mine = known | set(pending)
    new: list[tuple[str, dict]] = []
    for p in m.parts:
        if p in mine:
            continue
        data = load_part(config, doc, p, fetch)
        if data is None:
            return None
        new.append((p, data))
    # answers from older versions (one big field) count as online parts; they are moved into parts below
    legacy = {part_id(a): a for a in m.legacy}
    new += [(p, a) for p, a in legacy.items() if p not in mine and p not in m.parts]

    ops = compact_ops(union_ops(m.ops, local.ops))
    progress = merge_progress_entries(m.progress, local.progress)

    stats = {**m.stats, **local.stats}
    dungeon = newer_dungeon(m.dungeon, local.dungeon)

    online = set(m.parts)
    to_send = {**{p: a for p, a in legacy.items() if p not in online}, **{p: a for p, a in pending.items() if p not in online}}
    sent_ok = {p: _patch(config, _part_doc(doc, p), {"data": json.dumps(a, ensure_ascii=False)}, fetch) for p, a in to_send.items()}
    parts = [*m.parts, *[p for p, ok in sent_ok.items() if ok]]
    saved = all(sent_ok.values())
    if len(parts) != len(m.parts) or not same_ops(ops, m.ops) or not same_progress(progress, m.progress) \
            or not same_stats_map(stats, m.stats) or not same_dungeon(dungeon, m.dungeon) or m.legacy:
        fields = {"parts": json.dumps(parts), "data": "[]", "ops": json.dumps(ops, ensure_ascii=False),
                  "progress": json.dumps(progress, ensure_ascii=False), "stats": json.dumps(stats)}
        if dungeon is not None:
            fields["dungeon"] = json.dumps(dungeon, ensure_ascii=False)
        saved = _patch(config, doc, fields, fetch) and saved
    sent = [p for p in pending if p in online or sent_ok.get(p)]
    return Result(new, ops, progress, stats, dungeon, sent, saved)
