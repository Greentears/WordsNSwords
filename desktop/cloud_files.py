"""Apply the deleted / edited cards of the online copy to the files of a deck (users/<name>/<deck>/). No Qt.

A deleted card goes out of words.json and out of everything that belongs to it (its grammar tables, its examples and the
practice sentences that use it); an edit changes the meaning / sentence of the card. Nothing is touched when there is
nothing to do, and the last card of a deck is never deleted."""
from __future__ import annotations

from pathlib import Path

from cloud_data import deleted_words, edits_of
from newwords import _read, _write


def apply_ops_to_files(folder: str | Path, ops: list[dict]) -> bool:
    """True when a file was changed."""
    folder = Path(folder)
    gone, edits = deleted_words(ops), edits_of(ops)
    if not gone and not edits:
        return False
    words = _read(folder / "words.json", None)
    if not isinstance(words, list):
        return False
    changed = False

    if gone & {w.get("word") for w in words if isinstance(w, dict)}:
        kept = [w for w in words if not (isinstance(w, dict) and w.get("word") in gone)]
        if kept:                                    # a deck needs at least one card
            words, changed = kept, True
        else:
            gone = set()
    for w in words:
        e = edits.get(w.get("word")) if isinstance(w, dict) else None
        if not e:
            continue
        new = dict(w)
        if e.get("translation", "").strip():
            new["translation"] = e["translation"].strip()
        for key in ("sentence", "sentence_translation"):
            if key in e:
                value = e[key].strip()
                if value:
                    new[key] = value
                else:
                    new.pop(key, None)
        if new != w:
            w.clear()
            w.update(new)
            changed = True
    if changed:
        _write(folder / "words.json", words, 4)

    if not gone:
        return changed
    for part in ("verbs", "nouns", "adjectives"):
        table = _read(folder / f"{part}.json", None)
        if isinstance(table, list):
            kept = [e for e in table if not (isinstance(e, dict) and e.get("card") in gone)]
            if len(kept) != len(table):
                _write(folder / f"{part}.json", kept, 2)
                changed = True
    examples = _read(folder / "examples.json", None)
    if isinstance(examples, dict) and gone & set(examples):
        _write(folder / "examples.json", {k: v for k, v in examples.items() if k not in gone}, 2)
        changed = True
    sentences = _read(folder / "sentences.json", None)
    if isinstance(sentences, list):
        kept = [s for s in sentences
                if not (isinstance(s, dict) and isinstance(s.get("words"), list) and gone & set(s["words"]))]
        if len(kept) != len(sentences):
            _write(folder / "sentences.json", kept, 2)
            changed = True
    return changed


def deck_as_additions(folder: str | Path, skip: set[str] = frozenset(), size: int = 50) -> list[dict]:
    """The words of a deck folder (without the `skip` words, e.g. the starter deck's) as answers of at most `size`
    cards, each with its grammar tables, examples and practice sentences. The same files always give the same answers
    (so the same part ids), and merging them again anywhere never changes an existing card."""
    folder = Path(folder)
    words = _read(folder / "words.json", [])
    cards = [w for w in words if isinstance(w, dict) and isinstance(w.get("word"), str) and w["word"] not in skip]
    chunks = [cards[i:i + size] for i in range(0, len(cards), size)]
    where = {w["word"]: i for i, c in enumerate(chunks) for w in c}
    out = [{"words": [dict(w) for w in c]} for c in chunks]
    for part in ("verbs", "nouns", "adjectives"):
        for e in _read(folder / f"{part}.json", []):
            if isinstance(e, dict) and e.get("card") in where:
                out[where[e["card"]]].setdefault(part, []).append(e)
    examples = _read(folder / "examples.json", {})
    if isinstance(examples, dict):
        for card, items in examples.items():
            if card in where and items:
                out[where[card]].setdefault("examples", {})[card] = items
    sentences = _read(folder / "sentences.json", [])
    if isinstance(sentences, list):
        for sent in sentences:
            used = [where[w] for w in sent.get("words", []) if isinstance(sent, dict) and w in where] if isinstance(sent, dict) else []
            if used:
                out[max(used)].setdefault("sentences", []).append(sent)
    return out
