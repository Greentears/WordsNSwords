from __future__ import annotations

from PySide6.QtWidgets import QMessageBox
from flashcards import LEVELS, blank_sentence
import random
import grammar
from grammar_ui import GrammarDialog, GrammarSetupDialog
import french
import latvian
from quiz import ClozeDialog, QuizDialog, QuizSetupDialog
from sentences import SentenceDialog, SentenceSetupDialog, load_sentences, pick_sentences


class GamesMixin:
    """Quiz, cloze, sentences, grammar and dungeon launchers, end-of-session handling and the shortcuts dialog."""

    def _known_forms(self) -> dict[str, list[str]]:
        """Every inflected form from verbs.json / nouns.json, per card word."""
        if self.latvian:
            return latvian.known_forms(self.conjugations, self.declensions, self.adjectives)
        if self.french:
            return french.known_forms(self.conjugations, self.declensions, self.adjectives)
        forms: dict[str, list[str]] = {}
        for word, verbs in self.conjugations.items():
            forms.setdefault(word, []).extend(f for v in verbs for f in v["forms"] + v.get("past", []) + v.get("imperative", []) if f)
        for word, nouns in self.declensions.items():
            forms.setdefault(word, []).extend(
                f for n in nouns for f in n["singular"] + n["plural"] if f
            )
        for word, adjectives in self.adjectives.items():
            forms.setdefault(word, []).extend(
                f for a in adjectives for column in a["forms"].values() for f in column if f
            )
        return forms

    def start_cloze(self):
        if not self.deck:
            return

        forms = self._known_forms()
        allowed = {
            i for i, w in enumerate(self.deck.words)
            if any(
                blank_sentence(w, forms.get(w.word), pl) is not None
                for pl in [w.sentence] + [e[0] for e in self.examples.get(w.word, [])]
            )
        }
        setup = QuizSetupDialog(self.deck, self.english_first, self, allowed=allowed, cloze=True)
        if setup.exec() != QuizSetupDialog.DialogCode.Accepted:
            return

        ids = setup.card_ids()
        if not ids:
            QMessageBox.information(self, "No cards", "There are no cards for that selection.")
            return

        ClozeDialog(self.deck, ids, setup.ignore_accents(), self, forms, self.examples if self.show_examples else {}).exec()
        self._update_ui()

    def start_quiz(self):
        if not self.deck:
            return

        setup = QuizSetupDialog(self.deck, self.english_first, self)
        if setup.exec() != QuizSetupDialog.DialogCode.Accepted:
            return

        ids = setup.card_ids()
        if not ids:
            QMessageBox.information(
                self, "No cards", "There are no cards in the selected levels."
            )
            return

        QuizDialog(
            self.deck, ids, setup.english_prompt(), setup.ignore_accents(), self
        ).exec()
        self._update_ui()

    def start_dungeon(self):
        if not self.deck:
            return
        from dungeon.manager import save_path_for
        from dungeon_ui import DungeonWindow

        # The game only reads the deck; it saves to its own dungeon_progress.json.
        ws = self.workspace
        if ws:
            from art import hero_choice_available, load_hero, save_hero
            from dungeon_ui import HeroChoice

            gender = load_hero(ws.hero_path)
            if gender is None and hero_choice_available():   # first time: pick the hero, for good
                pick = HeroChoice(self)
                if not pick.exec() or not pick.choice:
                    return
                gender = pick.choice
                save_hero(ws.hero_path, gender)
            DungeonWindow(self.deck, ws.dungeon_path, self, hero_name=ws.user,
                          examples_path=ws.content_dir / "examples.json", hero_gender=gender).exec()
        else:
            DungeonWindow(self.deck, save_path_for(self.json_path), self).exec()
        self._update_ui()

    def start_grammar(self):
        lang = "lv" if self.latvian else "fr" if self.french else "pl"
        pool = grammar.build_pool(lang, self.conjugations, self.declensions, self.adjectives)
        if not any(pool.values()):
            QMessageBox.information(self, "No grammar tables",
                                    "The grammar quiz is made from verbs.json, nouns.json and adjectives.json next to "
                                    "your words file, and none of them has entries yet.")
            return
        setup = GrammarSetupDialog(pool, self)
        if setup.exec() != GrammarSetupDialog.DialogCode.Accepted:
            return
        questions = grammar.pick(pool, setup.categories(), setup.requested_count(), random.Random())
        if not questions:
            QMessageBox.information(self, "Nothing to ask", "Tick at least one kind of question.")
            return
        GrammarDialog(questions, lang, self).exec()

    def start_sentences(self):
        if not self.deck:
            return

        path = self.json_path.with_name("sentences.json")
        try:
            sentences = load_sentences(path)
        except (OSError, ValueError) as exc:
            QMessageBox.information(
                self,
                "No sentences",
                f"Could not read {path.name} next to your words file.\n\n{exc}",
            )
            return
        if not sentences:
            QMessageBox.information(self, "No sentences", f"{path.name} is empty.")
            return

        setup = SentenceSetupDialog(len(sentences), self.english_first, self)
        if setup.exec() != SentenceSetupDialog.DialogCode.Accepted:
            return

        items = pick_sentences(self.deck, sentences, setup.requested_count())
        SentenceDialog(self.deck, items, setup.english_prompt(), self).exec()

    def _finish_session(self):
        self.session_finished = True

        known = self.deck.session_known
        unknown = self.deck.session_unknown
        total = known + unknown

        self.progress_store.update_session(total, known, unknown)

        percentage = round((known / total) * 100) if total else 0
        per_level = "\n".join(
            f"{icon} {name}: "
            f"{sum(1 for r in self.deck.results.values() if r == level)}"
            for level, name, icon in LEVELS
        )

        QMessageBox.information(
            self,
            "Session complete!",
            f"Great work!\n\n{per_level}\n"
            f"Known: {percentage}%\n\n"
            f"Use Study → Show to practise a level.",
        )

        self._set_answer_buttons_visible(False)

    def show_shortcuts(self):
        QMessageBox.information(
            self,
            "Keyboard shortcuts",
            "Space   Reveal / hide translation\n"
            "← / →   Previous / next card\n"
            "S       Shuffle\n"
            "R       Restart\n"
            "A / N   Show all / new cards\n"
            "Ctrl+1 … 4   Show to verify / learning / almost / known\n"
            "W / K   Show to verify / known\n"
            "1 2 3 4   Move card to To verify / Learning / Almost / Known\n"
            "5       Archive the card (Known cards only; see Study → Show → Archived)\n"
            "Q       Quick set: 10 random cards to verify (other levels: Study menu)\n"
            "Ctrl+T  Type-the-answer quiz\n"
            "Ctrl+B  Fill-in-the-blank quiz\n"
            "Ctrl+F  Search cards (Enter: back to the cards)\n"
            "Ctrl+D  Dark mode on / off\n"
            "Ctrl+P  Sentence practice\n"
            "Ctrl+G  Grammar quiz\n"
            "F       Show cards failed in a quiz\n"
            "E       Switch English-first / foreign-language-first\n"
            "H       Hear the word read aloud\n"
            "Ctrl+E  Edit the card (Card menu: also Delete card)\n"
            "Ctrl+Z  Undo the last delete\n"
            "Ctrl+O  Open JSON\n"
            "Ctrl+Q  Quit",
        )
