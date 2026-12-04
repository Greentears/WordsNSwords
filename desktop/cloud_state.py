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
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Callable

import cloud
import newwords
from cloud_data import ProgressTracker, clean_ops, compact_ops, deleted_words
from cloud_files import apply_ops_to_files
from flashcards import ARCHIVED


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
    def __init__(self, folder: Path, slug: str, deck_id: str, path: Path, now: Callable[[], int] | None = None):
        self.folder, self.doc, self.path = Path(folder), cloud.doc_id(slug, deck_id), Path(path)
        self._now = now or (lambda: int(time.time() * 1000))
        data = self._read()
        self.applied: set[str] = {p for p in data.get("applied", []) if isinstance(p, str)}
        self.pending: list[dict] = [a for a in data.get("pending", []) if isinstance(a, dict)]
        self.ops: list[dict] = clean_ops(data.get("ops", []))
        stamps = data.get("stamps", {})
        self.stamps: dict[str, int] = {w: int(t) for w, t in stamps.items() if isinstance(t, (int, float))} if isinstance(stamps, dict) else {}
        self.tracker = ProgressTracker([], self.stamps)
        self.deck = None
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
                                   "stamps": self.tracker.stamps}, ensure_ascii=False), encoding="utf-8")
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
        self.ops = compact_ops([*self.ops, {"t": self._next_t(), "op": "del", "word": word}])
        apply_ops_to_files(self.folder, self.ops)
        self.save()
        return True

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

    def snapshot(self) -> cloud.Local:
        progress = self.tracker.snapshot(self.deck.words) if self.deck is not None else {}
        self.dirty = False
        return cloud.Local(list(self.pending), list(self.ops), progress)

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
        self.save()
        return report


def run_sync(state: CloudState, config: cloud.Config, fetch: cloud.Fetch = cloud.default_fetch) -> Report | None:
    """All three steps in a row (for tests and for the last sync when the window closes). None: could not reach the copy."""
    result = cloud.sync_online(config, state.doc, state.snapshot(), state.known(), fetch)
    return state.adopt(result) if result else None
