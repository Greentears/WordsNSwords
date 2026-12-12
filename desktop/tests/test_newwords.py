import copy
import json
import tempfile
import unittest
from pathlib import Path

import newwords
from newwords import check_and_merge, merge, validate

GOOD = {
    "words": [{"word": "pies", "translation": "dog", "sentence": "Mam psa.", "sentence_translation": "I have a dog."},
              {"word": "biec", "translation": "to run"}],
    "verbs": [{"card": "biec", "verbs": [{"infinitive": "biec", "aspect": "imperfective",
               "forms": ["biegnę", "biegniesz", "biegnie", "biegniemy", "biegniecie", "biegną"],
               "past": ["biegł", "biegła", "biegło", "biegli", "biegły"], "imperative": ["biegnij", "biegnijmy", "biegnijcie"]}]}],
    "nouns": [{"card": "pies", "nouns": [{"lemma": "pies", "gender": "m", "singular": ["pies", "psa", "psu", "psa", "psem", "psie", "psie"],
               "plural": ["psy", "psów", "psom", "psy", "psami", "psach", "psy"]}]}],
    "adjectives": [],
    "examples": {"pies": [{"pl": "Pies śpi.", "en": "The dog sleeps."}]},
    "sentences": [{"pl": "Pies biegnie.", "en": "The dog runs.", "words": ["pies", "biec"]}],
}


class ValidateTests(unittest.TestCase):
    def test_good_answer_passes(self):
        self.assertEqual(validate(GOOD), [])

    def test_each_kind_of_mistake_is_named(self):
        def bad(change):
            data = copy.deepcopy(GOOD)
            change(data)
            return validate(data)
        self.assertTrue(any("6 forms" in e for e in bad(lambda d: d["verbs"][0]["verbs"][0]["forms"].pop())))
        self.assertTrue(any("aspect" in e for e in bad(lambda d: d["verbs"][0]["verbs"][0].update(aspect="x"))))
        self.assertTrue(any("gender" in e for e in bad(lambda d: d["nouns"][0]["nouns"][0].update(gender="x"))))
        self.assertTrue(any("7 cases" in e for e in bad(lambda d: d["nouns"][0]["nouns"][0]["plural"].pop())))
        self.assertTrue(any("not in words" in e for e in bad(lambda d: d["nouns"][0].update(card="kot"))))
        self.assertTrue(any("both" in e for e in bad(lambda d: d["words"][0].pop("sentence_translation"))))
        self.assertTrue(any("missing: kot" in e for e in bad(lambda d: d["sentences"][0]["words"].append("kot"))))
        self.assertTrue(any("Unknown keys" in e for e in bad(lambda d: d.update(extra=1))))
        self.assertTrue(validate([]))

    def test_numerals_may_have_no_plural(self):
        data = {"words": [{"word": "dziesięć", "translation": "ten"}],
                "nouns": [{"card": "dziesięć", "nouns": [{"lemma": "dziesięć", "gender": "num",
                           "singular": ["a"] * 7, "plural": [None] * 7}]}]}
        self.assertEqual(validate(data), [])

    def test_cards_already_in_the_deck_count(self):
        data = {"nouns": GOOD["nouns"]}
        self.assertTrue(validate(data))
        self.assertEqual(validate(data, {"pies"}), [])


class MergeTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.dir = Path(self.tmp.name)

    def test_merge_adds_everything_and_never_touches_existing(self):
        (self.dir / "words.json").write_text(json.dumps([{"word": "pies", "translation": "DOG (mine)"}]))
        added = merge(self.dir, GOOD)
        self.assertEqual((added["words"], added["skipped"], added["verbs"], added["nouns"]), (1, 1, 1, 1))
        words = json.loads((self.dir / "words.json").read_text())
        self.assertEqual([w["word"] for w in words], ["pies", "biec"])
        self.assertEqual(words[0]["translation"], "DOG (mine)")
        self.assertEqual(merge(self.dir, GOOD)["words"], 0)               # running it twice adds nothing
        self.assertEqual(len(json.loads((self.dir / "examples.json").read_text())["pies"]), 1)
        self.assertEqual(len(json.loads((self.dir / "sentences.json").read_text())), 1)

    def test_fenced_answer_and_errors(self):
        errors, added = check_and_merge(self.dir, "```json\n" + json.dumps(GOOD) + "\n```")
        self.assertEqual((errors, added["words"]), ([], 2))
        errors, added = check_and_merge(self.dir, "Sure! Here you go: {")
        self.assertTrue(errors and not added)
        bad = copy.deepcopy(GOOD)
        bad["verbs"][0]["verbs"][0]["forms"] = []
        before = (self.dir / "words.json").read_text()
        errors, added = check_and_merge(self.dir, json.dumps(bad))
        self.assertTrue(errors)
        self.assertEqual((self.dir / "words.json").read_text(), before)    # a bad answer changes nothing


if __name__ == "__main__":
    unittest.main()


class PromptTests(unittest.TestCase):
    """The prompts in languages/<deck>/prompt.txt are the single source; the README shows the same text."""
    ROOT = Path(__file__).resolve().parents[2]
    SAMPLES = {"pl-en": "- bać się\n- biletomat\n- kwaśny / kwaśno", "fr-en": "- la maison\n- manger"}

    def test_readme_shows_the_prompt_files(self):
        readme = (self.ROOT / "README.md").read_text(encoding="utf-8")
        for deck, sample in self.SAMPLES.items():
            text = (self.ROOT / "languages" / deck / "prompt.txt").read_text(encoding="utf-8")
            self.assertEqual(text.count("{WORDS}"), 1, deck)
            self.assertIn(text.replace("{WORDS}", sample).rstrip(), readme, deck)


class MangledAnswerTests(unittest.TestCase):
    def test_a_mangled_answer_is_repaired(self):
        from newwords import parse_answer, validate
        bad = ('```json\n{“words”: {"word": "le brouhaha", "translation": "uproar", "sentence": "Quel bruit.",'
               ' "sentence_translation": "What noise."}, "verbs": [], "nouns": {"card": "le brouhaha", "nouns":'
               ' {"lemma": "brouhaha", "gender": "m", "singular": "le brouhaha", "plural": null}},\n "adjectives": ,\n'
               ' "examples": {"le brouhaha": {"fr": "Un brouhaha.", "en": "A din."}},\n'
               ' "sentences": \\[{"fr": "Quel brouhaha.", "en": "What a din.", "words": ["le brouhaha"]}\\]}\n```')
        data, error = parse_answer(bad)
        self.assertIsNone(error)
        self.assertEqual(validate(data, [], "fr"), [])
        self.assertEqual(data["adjectives"], [])
        self.assertIsInstance(data["examples"]["le brouhaha"], list)


class PasteTests(unittest.TestCase):
    def test_text_around_a_code_block_is_ignored(self):
        from newwords import parse_answer
        data, error = parse_answer('Here you go:\n```json\n{"words": []}\n```\nHope it helps!')
        self.assertIsNone(error)
        self.assertEqual(data["words"], [])

    def test_escaped_brackets_without_a_fence(self):
        from newwords import parse_answer
        data, error = parse_answer('{ "words": \\[ {"word": "a", "sentence\\_translation": "b"} \\] }')
        self.assertIsNone(error)
        self.assertEqual(data["words"][0]["sentence_translation"], "b")

    def test_a_cut_off_answer_says_so(self):
        from newwords import parse_answer
        data, error = parse_answer('{ "words": [ {"word": "a", "translation": "b", "sentence": "c')
        self.assertIsNone(data)
        self.assertIn("cut off", error)


class EnglishDeckTests(unittest.TestCase):
    """English -> Polish: words, examples and sentences only (no tables)."""

    DECK = Path(__file__).resolve().parents[2] / "users" / "_template" / "en-pl"

    def test_the_starter_deck_is_valid_and_has_no_tables(self):
        read = lambda n: json.loads((self.DECK / f"{n}.json").read_text(encoding="utf-8"))
        data = {n: read(n) for n in ("words", "verbs", "nouns", "adjectives", "examples", "sentences")}
        self.assertEqual(newwords.language_of("en-pl"), "en")
        self.assertEqual(newwords.validate(data, set(), "en", newwords.text_keys("en-pl")), [])
        self.assertEqual((data["verbs"], data["nouns"], data["adjectives"]), ([], [], []))
        cards = {w["word"] for w in data["words"]}
        self.assertEqual(set(data["examples"]), cards)
        self.assertTrue(all(set(s["words"]) <= cards for s in data["sentences"]))

    def test_an_answer_for_the_english_deck_is_checked_and_merged(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp) / "en-pl"
            folder.mkdir()
            answer = json.dumps({"words": [{"word": "dog", "translation": "pies", "sentence": "The dog is big.", "sentence_translation": "Pies jest duży."}],
                                 "verbs": [], "nouns": [], "adjectives": [],
                                 "examples": {"dog": [{"en": "A dog.", "pl": "Pies."}, {"en": "My dog.", "pl": "Mój pies."}]},
                                 "sentences": []})
            errors, counts = newwords.check_and_merge(folder, answer)
            self.assertEqual(errors, [])
