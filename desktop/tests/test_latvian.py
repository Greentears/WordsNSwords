"""Latvian grammar tables of the lv-lt starter deck: they load, make questions and are judged like the other languages."""
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "desktop"))
import grammar  # noqa: E402
import latvian  # noqa: E402

DECK = ROOT / "users" / "_template" / "lv-lt"


def tables():
    return (latvian.load_verbs(DECK / "verbs.json"), latvian.load_nouns(DECK / "nouns.json"),
            latvian.load_adjectives(DECK / "adjectives.json"))


def test_every_table_belongs_to_a_card():
    import json
    cards = {w["word"] for w in json.loads((DECK / "words.json").read_text(encoding="utf-8"))}
    for part in tables():
        assert part and set(part) <= cards


def test_verbs_have_five_persons_a_group_and_the_third_person_once():
    verbs, _, _ = tables()
    for entries in verbs.values():
        for v in entries:
            assert v["group"] in latvian.GROUPS
            for t in latvian.TENSES:
                assert len(v["tenses"][t]) == 5
            assert len(v["imperative"]) == 3
    pool = grammar.build_pool("lv", *tables())
    stems = [q.stem for q in pool["verbs"] if q.card == "mīlēt" and q.label.endswith("present")]
    assert stems == ["es ___", "tu ___", "viņš / viņa ___", "mēs ___", "jūs ___"]


def test_nouns_have_declension_and_seven_cases():
    _, nouns, _ = tables()
    assert nouns["ūdens"][0]["declension"] == 6 and nouns["māja"][0]["declension"] == 4
    assert all(len(n["singular"]) == 7 and len(n["plural"]) == 7 for e in nouns.values() for n in e)


def test_adjective_has_definite_forms():
    _, _, adjs = tables()
    a = adjs["labs"][0]
    assert a["definite"]["m"][0] == "labais" and a["forms"]["m"][0] == "labs"
    pool = grammar.build_pool("lv", *tables())
    assert any(q.label.startswith("definite") and "labajam" in q.answers for q in pool["adjectives"])


def test_quiz_questions_and_answer_check():
    pool = grammar.build_pool("lv", *tables())
    assert all(pool[c] for c in grammar.CATEGORIES)
    q = next(q for q in pool["nouns"] if q.card == "māja" and q.label == "locative singular")
    assert q.answers == ("mājā",)
    assert grammar.check(q, "mājā", "lv") == "correct"
    assert grammar.check(q, "maja", "lv") == "accents"
    assert grammar.check(q, "mājas", "lv") == "wrong"


def test_known_forms_for_the_sentence_quiz():
    forms = latvian.known_forms(*tables())
    assert "mīlu" in forms["mīlēt"] and "labajam" in forms["labs"] and "mājā" in forms["māja"]


def test_sentences_and_examples_use_the_decks_language_codes():
    import json
    from unittest.mock import MagicMock
    for mod in ("PySide6", "PySide6.QtCore", "PySide6.QtGui", "PySide6.QtWidgets"):
        sys.modules.setdefault(mod, MagicMock())
    from examples import load_examples
    from sentences import load_sentences
    raw = json.loads((DECK / "sentences.json").read_text(encoding="utf-8"))
    assert set(raw[0]) == {"lv", "lt", "words"}
    loaded = load_sentences(DECK / "sentences.json")
    assert loaded[0]["pl"] == raw[0]["lv"] and loaded[0]["en"] == raw[0]["lt"]      # screens keep their internal keys
    ex = load_examples(DECK / "examples.json")
    assert ex["māja"][0][0] and ex["māja"][0][1]
    fr = json.loads((ROOT / "users" / "_template" / "fr-en" / "sentences.json").read_text(encoding="utf-8"))
    assert set(fr[0]) == {"fr", "en", "words"}
