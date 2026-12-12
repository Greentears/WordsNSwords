"""What this computer remembers about the online copy, and how it applies what comes from it. No Qt.

    <repo>/local/<name>/<deck>/cloud.json   applied (part ids already in the files), pending (answers not sent yet),
                                            ops (deleted / edited cards, merged), stamps (when each card's progress changed)

Steps of a sync (the Qt window does 1 and 3 in its main thread, 2 in a worker thread):
    1. state.snapshot()              what to send
    2. cloud.sync_online(...)        network
    3. state.adopt(deck, result)     write the new words / deletions to the files, take newer progress
"""
from __future__ import annotations

import json
import secrets
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Callable

import cloud
import newwords
from cloud_data import (ProgressTracker, clean_ops, compact_ops, counters, deleted_words, newer_dungeon, same_dungeon,
                        sub_counters, sum_others)
from cloud_files import apply_ops_to_files, deck_as_additions
from flashcards import ARCHIVED
from newwords import _read, _write


@dataclass
class Report:
    words_added: int = 0          # cards that came from the other devices
    files_changed: bool = False   # the words / tables / sentences files changed: the window must reload them
    progress_changed: bool = False
    saved: bool = True            # False: something is still waiting to be sent

    def message(self) -> str:
        bits = []
        if self.words_added:
            bits.append(f"{self.words_added} new word(s) from your other devices")
        if self.files_changed and not self.words_added:
            bits.append("changes from your other devices")
        if self.progress_changed:
            bits.append("progress updated")
        text = "Synced" + (": " + ", ".join(bits) if bits else "")
        return text + ("" if self.saved else " (some changes are waiting for a connection)")


class CloudState:
    def __init__(self, folder: Path, slug: str, deck_id: str, path: Path, now: Callable[[], int] | None = None,
                 stats_path: Path | None = None, dungeon_path: Path | None = None, hero_path: Path | None = None):
        self.stats_path, self.dungeon_path, self.hero_path = stats_path, dungeon_path, hero_path
        self.folder, self.doc, self.path = Path(folder), cloud.doc_id(slug, deck_id), Path(path)
        self._now = now or (lambda: int(time.time() * 1000))
        data = self._read()
        self.applied: set[str] = {p for p in data.get("applied", []) if isinstance(p, str)}
        self.pending: list[dict] = [a for a in data.get("pending", []) if isinstance(a, dict)]
        self.ops: list[dict] = clean_ops(data.get("ops", []))
        stamps = data.get("stamps", {})
        self.stamps: dict[str, int] = {w: int(t) for w, t in stamps.items() if isinstance(t, (int, float))} if isinstance(stamps, dict) else {}
        self.tracker = ProgressTracker([], self.stamps)
        self.device: str = data["device"] if isinstance(data.get("device"), str) and data["device"] else "c" + secrets.token_hex(4)
        self.stats_others: dict[str, int] = counters(data.get("stats_others"))   # the other devices' counters, as last received
        self.dungeon_t: int = int(data.get("dungeon_t", 0)) if isinstance(data.get("dungeon_t"), (int, float)) else 0
        self.dungeon_hash: str = data["dungeon_hash"] if isinstance(data.get("dungeon_hash"), str) else ""
        self.uploaded: bool = bool(data.get("uploaded"))                       # the words in the files were sent online once
        self.deck = None
        self.undo_card: dict | None = None                  # the last deleted card, to put it back (see undo_delete)
        self.dirty = False                                  # progress changed since the last sync
        self.on_dirty: Callable[[], None] | None = None     # called when progress changed (the window syncs a little later)

    def _read(self) -> dict:
        try:
            data = json.loads(self.path.read_text(encoding="utf-8"))
            return data if isinstance(data, dict) else {}
        except (OSError, ValueError):
            return {}

    def save(self) -> None:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        tmp = self.path.with_suffix(".json.tmp")
        tmp.write_text(json.dumps({"applied": sorted(self.applied), "pending": self.pending, "ops": self.ops,
                                   "stamps": self.tracker.stamps, "device": self.device, "stats_others": self.stats_others,
                                   "dungeon_t": self.dungeon_t, "dungeon_hash": self.dungeon_hash,
                                   "uploaded": self.uploaded}, ensure_ascii=False),
                       encoding="utf-8")
        tmp.replace(self.path)

    # ---- the deck ----------------------------------------------------------------------------------------------

    def attach(self, deck) -> None:
        """Call after every (re)load of the deck: progress changes are time-stamped from now on."""
        self.deck = deck
        self.tracker = ProgressTracker(deck.words, self.tracker.stamps)
        deck.after_save = self._after_save

    def _after_save(self) -> None:
        if self.deck is not None and self.tracker.update(self.deck.words, self._now()):
            self.dirty = True
            self.save()
            if self.on_dirty:
                self.on_dirty()

    # ---- what happens on this computer --------------------------------------------------------------------------

    def record_addition(self, data: dict) -> None:
        """Words added on this computer: they are sent at the next sync. A deleted card that is added again comes back."""
        if cloud.part_id(data) not in self.applied and all(cloud.part_id(a) != cloud.part_id(data) for a in self.pending):
            self.pending.append(data)
        gone = deleted_words(self.ops)
        back = [w["word"].strip() for w in data.get("words", []) if isinstance(w, dict) and isinstance(w.get("word"), str)
                and w["word"].strip() in gone]
        if back:
            t = max([self._now(), *[o["t"] + 1 for o in self.ops]])
            self.ops = compact_ops([*self.ops, *[{"t": t, "op": "restore", "word": w} for w in back]])
        self.save()

    # ---- delete / edit a card on this computer ------------------------------------------------------------------

    def _next_t(self) -> int:
        return max([self._now(), *[o["t"] + 1 for o in self.ops]])

    def _word_count(self) -> int:
        try:
            return len(json.loads((self.folder / "words.json").read_text(encoding="utf-8")))
        except (OSError, ValueError):
            return 0

    def delete_word(self, word: str) -> bool:
        """Delete a card from the files (with its tables, examples and sentences) and remember it for the other devices.
        False when it is the last card of the deck."""
        if self._word_count() <= 1:
            return False
        self.undo_card = self._card_pieces(word)
        self.ops = compact_ops([*self.ops, {"t": self._next_t(), "op": "del", "word": word}])
        apply_ops_to_files(self.folder, self.ops)
        self.save()
        return True

    def _card_pieces(self, word: str) -> dict:
        """Everything a deletion takes away, with its place, so that it can be put back exactly."""
        f = self.folder
        words = _read(f / "words.json", [])
        pieces: dict = {"word": word, "card": None, "tables": {}, "examples": None, "sentences": []}
        for i, w in enumerate(words):
            if isinstance(w, dict) and w.get("word") == word:
                pieces["card"] = (i, dict(w))
        for part in ("verbs", "nouns", "adjectives"):
            table = _read(f / f"{part}.json", None)
            if isinstance(table, list):
                found = [(i, e) for i, e in enumerate(table) if isinstance(e, dict) and e.get("card") == word]
                if found:
                    pieces["tables"][part] = found
        examples = _read(f / "examples.json", None)
        if isinstance(examples, dict) and word in examples:
            pieces["examples"] = examples[word]
        sentences = _read(f / "sentences.json", None)
        if isinstance(sentences, list):
            pieces["sentences"] = [(i, x) for i, x in enumerate(sentences)
                                   if isinstance(x, dict) and isinstance(x.get("words"), list) and word in x["words"]]
        return pieces

    def undo_delete(self) -> str | None:
        """Put the last deleted card back (words, tables, examples, sentences, at their old places). Returns the word,
        None when there is nothing to put back. The other devices get a "restore" that is newer than the deletion."""
        p, self.undo_card = self.undo_card, None
        if not p or p["card"] is None:
            return None
        f, word = self.folder, p["word"]
        words = _read(f / "words.json", [])
        if all(not (isinstance(w, dict) and w.get("word") == word) for w in words):
            words.insert(min(p["card"][0], len(words)), p["card"][1])
            _write(f / "words.json", words, 4)
        for part, found in p["tables"].items():
            table = _read(f / f"{part}.json", [])
            have = {e.get("card") for e in table if isinstance(e, dict)}
            for i, e in found:
                if e.get("card") not in have:
                    table.insert(min(i, len(table)), e)
            _write(f / f"{part}.json", table, 2)
        if p["examples"] is not None:
            examples = _read(f / "examples.json", {})
            if isinstance(examples, dict):
                examples.setdefault(word, p["examples"])
                _write(f / "examples.json", examples, 2)
        if p["sentences"]:
            sentences = _read(f / "sentences.json", [])
            if isinstance(sentences, list):
                for i, x in p["sentences"]:
                    if x not in sentences:
                        sentences.insert(min(i, len(sentences)), x)
                _write(f / "sentences.json", sentences, 2)
        self.ops = compact_ops([*self.ops, {"t": self._next_t(), "op": "restore", "word": word}])
        self.save()
        return word

    def edit_word(self, word: str, translation: str, sentence: str, sentence_translation: str) -> bool:
        """Change the meaning / example sentence of a card in the files and remember it for the other devices."""
        if not translation.strip():
            return False
        op = {"t": self._next_t(), "op": "edit", "word": word, "translation": translation.strip(),
              "sentence": sentence.strip(), "sentence_translation": sentence_translation.strip()}
        self.ops = compact_ops([*self.ops, op])
        apply_ops_to_files(self.folder, self.ops)
        self.save()
        return True

    # ---- a sync -------------------------------------------------------------------------------------------------

    def upload_files(self) -> int:
        """Once per deck: the words that are in the files (but not in the starter deck) become answers to send online, so
        that the online copy holds them all and the files no longer have to be in git. Returns the number of answers."""
        if self.uploaded:
            return 0
        template = self.folder.parent.parent / "_template" / self.folder.name
        skip = {w.get("word") for w in _read(template / "words.json", []) if isinstance(w, dict)} if template != self.folder else set()
        added = 0
        for data in deck_as_additions(self.folder, skip):
            if cloud.part_id(data) not in self.applied and all(cloud.part_id(a) != cloud.part_id(data) for a in self.pending):
                self.pending.append(data)
                added += 1
        self.uploaded = True
        self.save()
        return added

    def snapshot(self) -> cloud.Local:
        self.upload_files()
        progress = self.tracker.snapshot(self.deck.words) if self.deck is not None else {}
        self.dirty = False
        stats = {}
        if self.stats_path is not None:
            stats = {self.device: sub_counters(counters(self._read_json(self.stats_path)), self.stats_others)}
        return cloud.Local(list(self.pending), list(self.ops), progress, stats, self._local_dungeon())

    # ---- statistics, dungeon save and hero --------------------------------------------------------------------------

    @staticmethod
    def _read_json(path: Path | None):
        try:
            return json.loads(Path(path).read_text(encoding="utf-8"))
        except (OSError, ValueError, TypeError):
            return None

    def _hero(self) -> str | None:
        v = (self._read_json(self.hero_path) or {}).get("hero") if self.hero_path else None
        return v if v in ("f", "m") else None

    def _local_dungeon(self) -> dict | None:
        """{t, hero, save}: the save file as it is now. A changed file gets the time of now (checked at every sync)."""
        if self.dungeon_path is None:
            return None
        exists = Path(self.dungeon_path).is_file()
        save = self._read_json(self.dungeon_path) if exists else None
        save = save if isinstance(save, dict) else None
        h = cloud.hash_text(json.dumps(save, sort_keys=True, ensure_ascii=False)) if (exists or self.dungeon_t) else ""
        if h != self.dungeon_hash:
            self.dungeon_hash, self.dungeon_t = h, self._now()
            self.save()
        return {"t": self.dungeon_t, "hero": self._hero(), "save": save} if self.dungeon_t else None

    def _adopt_extras(self, result: cloud.Result) -> None:
        if self.stats_path is not None:
            others = sum_others(result.stats, self.device)
            stats = self._read_json(self.stats_path)
            stats = stats if isinstance(stats, dict) else {}
            mine = sub_counters(counters(stats), self.stats_others)
            if others != self.stats_others or any(stats.get(k) != mine[k] + others[k] for k in mine):
                for k in mine:
                    stats[k] = mine[k] + others[k]
                self._write_json(self.stats_path, stats)
            self.stats_others = others
        remote = result.dungeon
        if self.dungeon_path is not None and remote is not None:
            local = self._local_dungeon()
            if newer_dungeon(local, remote) is remote and not same_dungeon(local, remote):
                if remote["save"] is None:
                    Path(self.dungeon_path).unlink(missing_ok=True)
                else:
                    self._write_json(self.dungeon_path, remote["save"])
                self.dungeon_t = int(remote["t"])
                self.dungeon_hash = cloud.hash_text(json.dumps(remote["save"], sort_keys=True, ensure_ascii=False))
        if self.hero_path is not None and remote is not None and remote.get("hero") in ("f", "m") and not self._hero():
            self._write_json(self.hero_path, {"hero": remote["hero"]})

    @staticmethod
    def _write_json(path: Path, data) -> None:
        path = Path(path)
        path.parent.mkdir(parents=True, exist_ok=True)
        tmp = path.with_suffix(".tmp")
        tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
        tmp.replace(path)

    def known(self) -> set[str]:
        return set(self.applied)

    def adopt(self, result: cloud.Result) -> Report:
        """Write what came from online into the files and the deck."""
        report = Report(saved=result.saved)
        if not result.saved:
            self.dirty = True
        language = self.folder.name
        keys = newwords.text_keys(language)
        for pid, data in result.new_additions:
            try:
                counts = newwords.merge(self.folder, newwords.normalise_keys(data, keys))
            except (KeyError, TypeError, AttributeError, ValueError):
                counts = {}                           # a broken answer is skipped (and not tried again)
            report.words_added += counts.get("words", 0)
            if any(counts.get(k) for k in ("words", "verbs", "nouns", "adjectives", "examples", "sentences")):
                report.files_changed = True
            self.applied.add(pid)
        for pid in result.sent:
            self.applied.add(pid)
        sent = set(result.sent)
        self.pending = [a for a in self.pending if cloud.part_id(a) not in sent]
        self.ops = result.ops
        if apply_ops_to_files(self.folder, self.ops):
            report.files_changed = True
        if self.deck is not None and self.tracker.merge(self.deck.words, result.progress, ARCHIVED):
            report.progress_changed = True
            self.deck.save()
        self._adopt_extras(result)
        self.save()
        return report


def run_sync(state: CloudState, config: cloud.Config, fetch: cloud.Fetch = cloud.default_fetch) -> Report | None:
    """All three steps in a row (for tests and for the last sync when the window closes). None: could not reach the copy."""
    result = cloud.sync_online(config, state.doc, state.snapshot(), state.known(), fetch)
    return state.adopt(result) if result else None
