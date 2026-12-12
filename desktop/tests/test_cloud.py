"""The PC side of the online copy: same ids and merge rules as the phone, and applying what comes from online."""
import json
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import cloud
import cloud_data
from cloud_files import apply_ops_to_files
from cloud_state import CloudState, run_sync
from flashcards import FlashcardDeck, Word

GOLDEN = json.loads((Path(__file__).resolve().parents[2] / "web" / "tests" / "cloud_golden.json").read_text(encoding="utf-8"))
CFG = cloud.Config("proj", "KEY")


class FakeFirestore:
    """Same as web/tests/fakefirestore.mjs: GET a document, PATCH with an updateMask."""

    def __init__(self):
        self.docs: dict[str, dict[str, str]] = {}
        self.gets = self.patches = 0

    def __call__(self, method, url, body=None):
        from urllib.parse import parse_qs, unquote, urlparse
        u = urlparse(url)
        name = unquote(u.path.rsplit("/", 1)[1])
        if method == "PATCH":
            self.patches += 1
            fields = json.loads(body)["fields"]
            doc = self.docs.setdefault(name, {})
            for k in parse_qs(u.query).get("updateMask.fieldPaths", list(fields)):
                if k in fields:
                    doc[k] = fields[k]["stringValue"]
            return 200, "{}"
        self.gets += 1
        doc = self.docs.get(name)
        if doc is None:
            return 404, "{}"
        return 200, json.dumps({"fields": {k: {"stringValue": v} for k, v in doc.items()}})


class GoldenTests(unittest.TestCase):
    """The phone's TypeScript code made these results; the PC must give the same, or the two would disagree about ids."""

    def test_stable_text_and_part_ids(self):
        for case in GOLDEN["stable"]:
            self.assertEqual(cloud_data.stable(case["value"]), case["stable"], case["value"])
            self.assertEqual(cloud.hash_text(case["stable"]), case["hash"])
            if case["partId"]:
                self.assertEqual(cloud.part_id(case["value"]), case["partId"])

    def test_hash_of_texts(self):
        for case in GOLDEN["hash"]:
            self.assertEqual(cloud.hash_text(case["text"]), case["hash"], case["text"][:20])

    def test_ops_compaction(self):
        for case in GOLDEN["compact"]:
            self.assertEqual(cloud_data.compact_ops(case["input"]), case["output"])

    def test_progress_merge(self):
        for case in GOLDEN["progress"]:
            self.assertEqual(cloud_data.merge_progress_entries(case["a"], case["b"]), case["output"])
            self.assertEqual(cloud_data.merge_progress_entries(case["b"], case["a"]), case["output"])


class SyncTests(unittest.TestCase):
    def test_config(self):
        self.assertIsNone(cloud.parse_config({"projectId": "", "apiKey": ""}))
        self.assertEqual(cloud.parse_config({"projectId": " p ", "apiKey": "k"}), cloud.Config("p", "k"))
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            self.assertIsNone(cloud.load_config(root))
            (root / "web" / "public").mkdir(parents=True)
            (root / "web" / "public" / "firebase-config.json").write_text('{"projectId":"a","apiKey":"b"}')
            self.assertEqual(cloud.load_config(root), cloud.Config("a", "b"))
            (root / "local").mkdir()
            (root / "local" / "firebase-config.json").write_text('{"projectId":"x","apiKey":"y"}')
            self.assertEqual(cloud.load_config(root), cloud.Config("x", "y"))

    def test_unreachable_is_none(self):
        self.assertIsNone(cloud.sync_online(CFG, "d", cloud.Local(), set(), lambda m, u, b=None: (0, "")))
        self.assertIsNone(cloud.sync_online(CFG, "d", cloud.Local(), set(), lambda m, u, b=None: (403, "{}")))

    def test_parts_and_list_like_the_phone(self):
        fs = FakeFirestore()
        a, b = {"words": [{"word": "a", "translation": "A"}]}, {"words": [{"word": "b", "translation": "B"}]}
        r = cloud.sync_online(CFG, "me__pl-en", cloud.Local([a, b], [{"t": 1, "op": "del", "word": "q"}], {"x": [2, 0, 9]}), set(), fs)
        self.assertTrue(r.saved)
        self.assertEqual(len(fs.docs), 3)
        self.assertEqual(json.loads(fs.docs["me__pl-en"]["parts"]), [cloud.part_id(a), cloud.part_id(b)])
        self.assertEqual(json.loads(fs.docs[f"me__pl-en__p{cloud.part_id(a)}"]["data"]), a)
        self.assertEqual(json.loads(fs.docs["me__pl-en"]["progress"]), {"x": [2, 0, 9]})
        self.assertEqual(sorted(r.sent), sorted([cloud.part_id(a), cloud.part_id(b)]))

    def test_downloads_only_unknown_parts_and_sends_nothing_twice(self):
        fs = FakeFirestore()
        a, b, c = {"n": 1}, {"n": 2}, {"n": 3}
        cloud.sync_online(CFG, "id", cloud.Local([a, b]), set(), fs)
        before = fs.gets
        r = cloud.sync_online(CFG, "id", cloud.Local([c]), {cloud.part_id(b)}, fs)
        self.assertEqual([x for _, x in r.new_additions], [a])
        self.assertEqual(fs.gets - before, 2)             # the list and the one part it was missing
        patches = fs.patches
        r2 = cloud.sync_online(CFG, "id", cloud.Local(), {cloud.part_id(x) for x in (a, b, c)}, fs)
        self.assertEqual((r2.new_additions, r2.saved, fs.patches), ([], True, patches))

    def test_incomplete_download_changes_nothing(self):
        fs = FakeFirestore()
        cloud.sync_online(CFG, "id", cloud.Local([{"n": 1}]), set(), fs)
        broken = lambda m, u, b=None: (500, "{}") if "__p" in u else fs(m, u, b)
        self.assertIsNone(cloud.sync_online(CFG, "id", cloud.Local(), set(), broken))

    def test_answers_of_older_versions_are_moved_into_parts(self):
        fs = FakeFirestore()
        fs.docs["id"] = {"data": json.dumps([{"n": 1}, {"n": 2}]), "ops": "[]"}
        r = cloud.sync_online(CFG, "id", cloud.Local(), set(), fs)
        self.assertEqual(len(r.new_additions), 2)
        self.assertEqual(fs.docs["id"]["data"], "[]")
        self.assertEqual(len(json.loads(fs.docs["id"]["parts"])), 2)


def make_deck(folder: Path, words: list[dict]) -> Path:
    folder.mkdir(parents=True)
    (folder / "words.json").write_text(json.dumps(words), encoding="utf-8")
    return folder


class StateTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name)
        self.clock = [1000]

    def tearDown(self):
        self.tmp.cleanup()

    def pc(self, name="devoriah", deck="pl-en"):
        folder = self.root / "users" / name / deck
        if not (folder / "words.json").exists():
            make_deck(folder, [{"word": "pies", "translation": "dog"}, {"word": "kot", "translation": "cat"},
                               {"word": "dom", "translation": "house"}])
        state = CloudState(folder, name, deck, self.root / "local" / name / deck / "cloud.json", now=lambda: self.clock[0])
        state.uploaded = True                        # (the first upload of the files has its own test)
        deck_obj = FlashcardDeck.from_json(folder / "words.json", self.root / "local" / name / deck / "progress.json")
        state.attach(deck_obj)
        return state, deck_obj, folder

    def test_phone_additions_deletions_and_edits_reach_the_files(self):
        fs = FakeFirestore()
        phone_part = {"words": [{"word": "ząb", "translation": "tooth", "sentence": "Boli mnie ząb.", "sentence_translation": "My tooth hurts."}],
                      "nouns": [{"card": "ząb", "nouns": []}], "examples": {"ząb": [{"pl": "x", "en": "y"}]},
                      "sentences": [{"pl": "Ząb boli.", "en": "A tooth hurts.", "words": ["ząb", "pies"]}]}
        ops = [{"t": 5, "op": "del", "word": "kot"}, {"t": 6, "op": "edit", "word": "dom", "translation": "home"}]
        cloud.sync_online(CFG, "devoriah__pl-en", cloud.Local([phone_part], ops, {"pies": [3, 0, 50]}), set(), fs)

        state, deck, folder = self.pc()
        report = run_sync(state, CFG, fs)
        words = json.loads((folder / "words.json").read_text(encoding="utf-8"))
        self.assertEqual([w["word"] for w in words], ["pies", "dom", "ząb"], "the phone's word came, the deleted card went")
        self.assertEqual(next(w for w in words if w["word"] == "dom")["translation"], "home")
        self.assertTrue((folder / "nouns.json").exists() and (folder / "examples.json").exists())
        self.assertTrue(report.files_changed and report.words_added == 1 and report.progress_changed)
        self.assertEqual(deck.words[0].level, 3, "progress from the phone")
        # a second sync has nothing to do
        again = run_sync(state, CFG, fs)
        self.assertFalse(again.files_changed or again.progress_changed or again.words_added)
        # the sentence that used the deleted card went with it when the deletion came
        phone2 = {"sentences": [{"pl": "Kot śpi.", "en": "The cat sleeps.", "words": ["kot"]}], "words": []}
        cloud.sync_online(CFG, "devoriah__pl-en", cloud.Local([phone2]), set(), fs)
        run_sync(state, CFG, fs)
        sentences = json.loads((folder / "sentences.json").read_text(encoding="utf-8"))
        self.assertEqual([s["pl"] for s in sentences], ["Ząb boli."])

    def test_words_added_on_the_pc_are_sent_and_a_deleted_word_comes_back(self):
        fs = FakeFirestore()
        cloud.sync_online(CFG, "devoriah__pl-en", cloud.Local([], [{"t": 5, "op": "del", "word": "kot"}]), set(), fs)
        state, deck, folder = self.pc()
        run_sync(state, CFG, fs)
        self.assertNotIn("kot", [w["word"] for w in json.loads((folder / "words.json").read_text(encoding="utf-8"))])
        import newwords
        errors, counts, data = newwords.check_and_merge_data(folder, json.dumps({"words": [{"word": "kot", "translation": "cat"}]}))
        self.assertEqual((errors, counts["words"]), ([], 1))
        self.clock[0] = 9000
        state.record_addition(data)
        self.assertEqual(len(state.pending), 1)
        self.assertEqual([o["op"] for o in state.ops if o["word"] == "kot"], ["restore"])
        run_sync(state, CFG, fs)
        self.assertEqual(state.pending, [])
        self.assertIn("kot", [w["word"] for w in json.loads((folder / "words.json").read_text(encoding="utf-8"))], "not deleted again")
        # the phone sees the part and the restore
        r = cloud.sync_online(CFG, "devoriah__pl-en", cloud.Local(), set(), fs)
        self.assertEqual(len(r.new_additions), 1)
        self.assertEqual(cloud_data.deleted_words(r.ops), set())

    def test_progress_is_time_stamped_when_cards_are_saved_and_the_newer_one_wins(self):
        fs = FakeFirestore()
        state, deck, folder = self.pc()
        self.clock[0] = 2000
        deck.words[1].level = 2
        deck.save()
        self.assertEqual(state.snapshot().progress, {"kot": [2, 0, 2000]})
        run_sync(state, CFG, fs)
        self.assertEqual(json.loads(fs.docs["devoriah__pl-en"]["progress"]), {"kot": [2, 0, 2000]})
        # the phone has a newer change for the same card and an older one for another
        cloud.sync_online(CFG, "devoriah__pl-en", cloud.Local([], [], {"kot": [3, 1, 5000], "pies": [1, 0, 1500]}), set(), fs)
        run_sync(state, CFG, fs)
        self.assertEqual([(w.word, w.level, w.fails) for w in deck.words], [("pies", 1, 0), ("kot", 3, 1), ("dom", None, 0)])
        reloaded = FlashcardDeck.from_json(folder / "words.json", self.root / "local" / "devoriah" / "pl-en" / "progress.json")
        self.assertEqual(reloaded.words[1].level, 3, "saved to the progress file")
        # what came from online is not sent back as a local change
        self.assertFalse(state.tracker.update(deck.words, 9999))

    def test_state_is_kept_between_runs(self):
        fs = FakeFirestore()
        state, deck, folder = self.pc()
        state.record_addition({"words": [{"word": "nowy", "translation": "new"}]})
        run_sync(state, CFG, fs)
        again, _, _ = self.pc()
        self.assertEqual(again.applied, state.applied)
        self.assertEqual(again.pending, [])
        self.assertEqual(again.snapshot().additions, [])


class PcCardTests(StateTests):
    def test_delete_and_edit_on_the_pc_change_the_files_and_reach_the_phone(self):
        fs = FakeFirestore()
        state, deck, folder = self.pc()
        (folder / "verbs.json").write_text(json.dumps([{"card": "pies", "verbs": []}, {"card": "kot", "verbs": []}]))
        (folder / "examples.json").write_text(json.dumps({"pies": [{"pl": "a", "en": "b"}], "kot": []}))
        self.clock[0] = 5000
        self.assertTrue(state.edit_word("dom", " home ", "Mój dom.", ""))
        self.assertTrue(state.delete_word("pies"))
        words = json.loads((folder / "words.json").read_text(encoding="utf-8"))
        self.assertEqual(words, [{"word": "kot", "translation": "cat"}, {"word": "dom", "translation": "home", "sentence": "Mój dom."}])
        self.assertEqual([e["card"] for e in json.loads((folder / "verbs.json").read_text())], ["kot"])
        self.assertEqual(list(json.loads((folder / "examples.json").read_text())), ["kot"])
        run_sync(state, CFG, fs)
        r = cloud.sync_online(CFG, "devoriah__pl-en", cloud.Local(), set(), fs)
        self.assertEqual(cloud_data.deleted_words(r.ops), {"pies"})
        self.assertEqual(cloud_data.edits_of(r.ops)["dom"]["translation"], "home")
        # a second computer gets both
        other = self.root / "other"
        folder2 = make_deck(other / "users" / "devoriah" / "pl-en", [{"word": "pies", "translation": "dog"}, {"word": "kot", "translation": "cat"}, {"word": "dom", "translation": "house"}])
        state2 = CloudState(folder2, "devoriah", "pl-en", other / "local" / "cloud.json", now=lambda: 9000)
        run_sync(state2, CFG, fs)
        self.assertEqual([w["word"] for w in json.loads((folder2 / "words.json").read_text(encoding="utf-8"))], ["kot", "dom"])

    def test_the_last_card_and_an_empty_meaning_are_refused(self):
        state, deck, folder = self.pc()
        self.assertFalse(state.edit_word("pies", "  ", "", ""))
        self.assertTrue(state.delete_word("pies") and state.delete_word("kot"))
        self.assertFalse(state.delete_word("dom"))
        self.assertEqual([w["word"] for w in json.loads((folder / "words.json").read_text(encoding="utf-8"))], ["dom"])
        self.assertEqual([o["word"] for o in state.ops if o["op"] == "del"], ["pies", "kot"], "the refused delete is not remembered")


class ExtrasTests(StateTests):
    def pc2(self, name="devoriah", deck="pl-en"):
        state, deck_obj, folder = self.pc(name, deck)
        local = self.root / "local" / name
        state.stats_path, state.dungeon_path, state.hero_path = local / deck / "stats.json", local / deck / "dungeon_progress.json", local / "hero.json"
        return state, folder

    def test_stats_add_up_over_devices_and_dungeon_save_follows_the_newer_one(self):
        fs = FakeFirestore()
        a, _ = self.pc2()
        a.stats_path.parent.mkdir(parents=True, exist_ok=True)
        a.stats_path.write_text(json.dumps({"sessions": 2, "cards_reviewed": 20, "known": 12, "unknown": 8}))
        a.dungeon_path.write_text(json.dumps({"gold": 5}))
        a.hero_path.write_text(json.dumps({"hero": "f"}))
        self.clock[0] = 2000
        run_sync(a, CFG, fs)
        # a phone adds its own counters and plays later
        phone = {"phone": cloud_data.counters({"sessions": 1, "cards_reviewed": 5, "known": 4, "unknown": 1})}
        cloud.sync_online(CFG, "devoriah__pl-en", cloud.Local(stats=phone, dungeon={"t": 9000, "hero": "f", "save": {"gold": 9}}), set(), fs)
        self.clock[0] = 10000
        run_sync(a, CFG, fs)
        stats = json.loads(a.stats_path.read_text())
        self.assertEqual((stats["sessions"], stats["cards_reviewed"], stats["known"]), (3, 25, 16))
        self.assertEqual(json.loads(a.dungeon_path.read_text()), {"gold": 9})
        # nothing is counted twice, and the pc's own new sessions are added
        run_sync(a, CFG, fs)
        self.assertEqual(json.loads(a.stats_path.read_text())["sessions"], 3)
        a.stats_path.write_text(json.dumps({**stats, "sessions": 4, "cards_reviewed": 30}))
        run_sync(a, CFG, fs)
        r = cloud.sync_online(CFG, "devoriah__pl-en", cloud.Local(), set(), fs)
        self.assertEqual(r.stats[a.device]["sessions"], 3)
        self.assertEqual(r.stats[a.device]["cards_reviewed"], 25)
        # a newer local save wins and is sent
        self.clock[0] = 20000
        a.dungeon_path.write_text(json.dumps({"gold": 11}))
        run_sync(a, CFG, fs)
        self.assertEqual(json.loads(fs.docs["devoriah__pl-en"]["dungeon"])["save"], {"gold": 11})

    def test_hero_comes_from_the_other_device_when_none_is_chosen(self):
        fs = FakeFirestore()
        cloud.sync_online(CFG, "devoriah__pl-en", cloud.Local(dungeon={"t": 5, "hero": "m", "save": {"x": 1}}), set(), fs)
        a, _ = self.pc2()
        run_sync(a, CFG, fs)
        self.assertEqual(json.loads(a.hero_path.read_text()), {"hero": "m"})
        self.assertEqual(json.loads(a.dungeon_path.read_text()), {"x": 1})

    def test_undo_delete_puts_everything_back_in_place_and_wins_over_the_deletion(self):
        fs = FakeFirestore()
        state, folder = self.pc2()
        (folder / "verbs.json").write_text(json.dumps([{"card": "kot", "verbs": []}, {"card": "pies", "verbs": [1]}, {"card": "dom", "verbs": []}]))
        (folder / "examples.json").write_text(json.dumps({"pies": [{"pl": "a", "en": "b"}], "kot": []}))
        (folder / "sentences.json").write_text(json.dumps([{"words": ["kot"]}, {"words": ["pies", "kot"]}, {"words": ["dom"]}]))
        before = {n: (folder / n).read_text() for n in ("words.json", "verbs.json", "sentences.json")}
        self.clock[0] = 5000
        self.assertTrue(state.delete_word("pies"))
        run_sync(state, CFG, fs)                      # the deletion already went online
        self.clock[0] = 6000
        self.assertEqual(state.undo_delete(), "pies")
        self.assertIsNone(state.undo_delete())
        for n, text in before.items():
            self.assertEqual(json.loads((folder / n).read_text()), json.loads(text), n)
        self.assertEqual(json.loads((folder / "examples.json").read_text())["pies"], [{"pl": "a", "en": "b"}])
        run_sync(state, CFG, fs)
        r = cloud.sync_online(CFG, "devoriah__pl-en", cloud.Local(), set(), fs)
        self.assertEqual(cloud_data.deleted_words(r.ops), set())


class UploadTests(StateTests):
    def test_the_words_of_the_files_go_online_once_and_a_new_computer_gets_them(self):
        fs = FakeFirestore()
        words = [{"word": f"w{i}", "translation": f"t{i}"} for i in range(120)]
        folder = make_deck(self.root / "users" / "devoriah" / "pl-en", words)
        make_deck(self.root / "users" / "_template" / "pl-en", words[:10])
        (folder / "verbs.json").write_text(json.dumps([{"card": "w3", "verbs": []}, {"card": "w99", "verbs": []}]))
        (folder / "examples.json").write_text(json.dumps({"w7": [{"pl": "a", "en": "b"}], "w70": [{"pl": "c", "en": "d"}]}))
        (folder / "sentences.json").write_text(json.dumps([{"pl": "s1", "en": "e1", "words": ["w1", "w60"]}, {"pl": "s2", "en": "e2", "words": ["zzz"]}]))
        state = CloudState(folder, "devoriah", "pl-en", self.root / "local" / "cloud.json", now=lambda: 1000)
        self.assertEqual(state.upload_files(), 3)          # 110 words, 50 per answer
        self.assertEqual(state.upload_files(), 0)
        run_sync(state, CFG, fs)
        self.assertEqual(len(json.loads(fs.docs["devoriah__pl-en"]["parts"])), 3)
        # a new computer starts from the starter deck and gets everything else
        f2 = make_deck(self.root / "other" / "users" / "devoriah" / "pl-en", words[:10])
        s2 = CloudState(f2, "devoriah", "pl-en", self.root / "other" / "cloud.json", now=lambda: 9000)
        s2.uploaded = True
        run_sync(s2, CFG, fs)
        self.assertEqual(len(json.loads((f2 / "words.json").read_text(encoding="utf-8"))), 120)
        self.assertEqual([e["card"] for e in json.loads((f2 / "verbs.json").read_text())], ["w99"])
        self.assertEqual(json.loads((f2 / "examples.json").read_text()), {"w70": [{"pl": "c", "en": "d"}]})
        self.assertEqual(json.loads((f2 / "sentences.json").read_text()), [{"pl": "s1", "en": "e1", "words": ["w1", "w60"]}])


class FilesTests(unittest.TestCase):
    def test_last_card_is_never_deleted_and_nothing_changes_without_work(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder = make_deck(Path(tmp) / "pl-en", [{"word": "pies", "translation": "dog"}])
            self.assertFalse(apply_ops_to_files(folder, []))
            self.assertFalse(apply_ops_to_files(folder, [{"t": 1, "op": "del", "word": "pies"}]))
            self.assertEqual(len(json.loads((folder / "words.json").read_text(encoding="utf-8"))), 1)
            self.assertTrue(apply_ops_to_files(folder, [{"t": 2, "op": "edit", "word": "pies", "translation": "hound", "sentence": ""}]))
            self.assertEqual(json.loads((folder / "words.json").read_text(encoding="utf-8")), [{"word": "pies", "translation": "hound"}])
            self.assertFalse(apply_ops_to_files(folder, [{"t": 2, "op": "edit", "word": "pies", "translation": "hound"}]))


if __name__ == "__main__":
    unittest.main()
