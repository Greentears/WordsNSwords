from __future__ import annotations

from pathlib import Path
from PySide6.QtWidgets import QFileDialog, QMessageBox
from flashcards import FlashcardDeck
import json
from datetime import date
from backup import make_backup, merge_progress, parse_import
import grammar
from adjectives import load_adjectives
from examples import load_examples
from nouns import load_declensions
from verbs import load_conjugations
import french
import latvian
import language


class FilesMixin:
    """Opening / saving: words file, backup export and import, language change, add words, reset progress."""

    def _load_file(self, path: Path):
        try:
            ws = self.workspace
            self.deck = FlashcardDeck.from_json(path, ws.progress_path if ws and path == ws.words_path else None)
            # Grammar tables have a shape per language (Polish: cases, French: tenses); other languages show none.
            self.french = bool(ws) and ws.deck.split("-")[0] == "fr"
            self.latvian = bool(ws) and ws.deck.split("-")[0] == "lv"
            language.set_deck(ws.deck if ws else "pl-en")
            self.direction_action.setText(f"Show &{language.translation()} first (reveal shows {language.name()})")
            grammar = not ws or ws.deck == "pl-en" or self.french or self.latvian
            module = latvian if self.latvian else french if self.french else None
            verbs, nouns, adjs = (module.load_verbs, module.load_nouns, module.load_adjectives) if module \
                else (load_conjugations, load_declensions, load_adjectives)
            self.conjugations = verbs(path.with_name("verbs.json")) if grammar else {}
            self.declensions = nouns(path.with_name("nouns.json")) if grammar else {}
            self.adjectives = adjs(path.with_name("adjectives.json")) if grammar else {}
            self.examples = load_examples(path.with_name("examples.json"))
            self.filter_actions[FlashcardDeck.ALL].setChecked(True)
            self.json_path = path
            self.session_finished = False
            self.revealed = False
            self._update_ui()
            self._cloud_attach()
        except Exception as exc:
            QMessageBox.critical(
                self,
                "Could not load vocabulary",
                f"{exc}\n\nExpected format:\n"
                '[{"word": "pies", "translation": "dog"}]',
            )

    def export_backup(self):
        """Write your progress (and the dungeon save) to a file the phone app can import."""
        if not self.deck:
            return
        suggested = Path.home() / f"wordsnswords-backup-{date.today().isoformat()}.json"
        path, _ = QFileDialog.getSaveFileName(self, "Export backup", str(suggested), "JSON files (*.json)")
        if not path:
            return
        dungeon = None
        if self.workspace and self.workspace.dungeon_path.exists():
            try:
                dungeon = json.loads(self.workspace.dungeon_path.read_text(encoding="utf-8"))
            except (OSError, ValueError):
                dungeon = None
        try:
            Path(path).write_text(json.dumps(make_backup(self.deck, dungeon), ensure_ascii=False, indent=2),
                                  encoding="utf-8")
        except OSError as exc:
            QMessageBox.critical(self, "Could not save the backup", str(exc))
            return
        QMessageBox.information(self, "Backup saved", f"Saved to {path}.\nOpen it in the phone app: More → Import.")

    def import_backup(self):
        """Take over the progress from a backup made on the phone (or on this PC)."""
        if not self.deck:
            return
        path, _ = QFileDialog.getOpenFileName(self, "Import backup", str(Path.home()), "JSON files (*.json)")
        if not path:
            return
        try:
            cards, dungeon = parse_import(Path(path).read_text(encoding="utf-8"))
        except (OSError, ValueError) as exc:
            QMessageBox.critical(self, "Could not read the backup", str(exc))
            return
        box = QMessageBox(self)
        box.setWindowTitle("Import backup")
        box.setText(f"The backup has {len(cards)} cards"
                    + (" and a dungeon save." if dungeon else "."))
        box.setInformativeText("Merge keeps the more advanced level of each card.\n"
                               "Replace uses the backup's levels and, if it has one, its dungeon save.")
        merge = box.addButton("Merge", QMessageBox.ButtonRole.AcceptRole)
        replace = box.addButton("Replace", QMessageBox.ButtonRole.DestructiveRole)
        box.addButton(QMessageBox.StandardButton.Cancel)
        box.exec()
        clicked = box.clickedButton()
        if clicked not in (merge, replace):
            return
        result = merge_progress(self.deck, cards, "replace" if clicked is replace else "higher")
        self.deck.save()
        self.deck.set_mode(self.deck.mode)
        note = ""
        if clicked is replace and dungeon and self.workspace:
            try:
                self.workspace.dungeon_path.parent.mkdir(parents=True, exist_ok=True)
                self.workspace.dungeon_path.write_text(json.dumps(dungeon, ensure_ascii=False, indent=2), encoding="utf-8")
                note = "\nThe dungeon save was replaced."
            except OSError as exc:
                note = f"\nThe dungeon save could not be written: {exc}"
        self._update_ui()
        QMessageBox.information(
            self, "Backup imported",
            f"{result['updated']} cards updated, {result['unchanged']} unchanged, "
            f"{result['skipped']} not in your word list.{note}")

    def change_language(self):
        if not self.workspace:
            return
        from PySide6.QtWidgets import QInputDialog
        from workspace import decks_of, save_deck
        decks = decks_of(self.workspace.root, self.workspace.user)
        if len(decks) < 2:
            QMessageBox.information(self, "Language", f"Only one language found for {self.workspace.user}: {', '.join(decks) or 'none'}.")
            return
        deck, ok = QInputDialog.getItem(self, "Language", "Which language?", decks, max(0, decks.index(self.workspace.deck)), False)
        if ok and deck != self.workspace.deck:
            save_deck(self.workspace.root, deck)
            QMessageBox.information(self, "Language", "Language changed. Close and reopen the app to switch.")

    def add_words(self):
        if not self.workspace:
            QMessageBox.information(self, "Add words", "Adding words needs the WordsNSwords folder (users/<name>/…).")
            return
        from addwords_ui import AddWordsDialog
        dialog = AddWordsDialog(self.workspace, self)
        dialog.exec()
        if dialog.changed:
            if self.cloud_state is not None:            # the new words go to the online copy (and a deleted word comes back)
                for data in dialog.added:
                    self.cloud_state.record_addition(data)
            self._load_file(self.json_path)
            self.cloud_sync()

    def edit_card(self):
        """Card -> Edit card…: meaning and example sentence (the word stays)."""
        if not self.deck or not self.deck.total:
            return
        if not self.workspace or self.cloud_state is None:
            QMessageBox.information(self, "Edit card", "Editing needs the WordsNSwords folder (users/<name>/…).")
            return
        from card_dialogs import EditCardDialog
        word = self.deck.current
        dialog = EditCardDialog(word, self)
        if not dialog.exec():
            return
        translation, sentence, sentence_translation = dialog.values()
        if not self.cloud_state.edit_word(word.word, translation, sentence, sentence_translation):
            QMessageBox.information(self, "Edit card", "The meaning can't be empty.")
            return
        word.translation, word.sentence, word.sentence_translation = translation, sentence, sentence_translation
        self._update_ui()
        self.statusBar().showMessage(f"Saved “{word.word}”.", 5000)
        self.cloud_sync()

    def delete_card(self):
        """Card -> Delete card…: removes the card and its tables, examples and sentences from the files."""
        if not self.deck or not self.deck.total:
            return
        if not self.workspace or self.cloud_state is None:
            QMessageBox.information(self, "Delete card", "Deleting needs the WordsNSwords folder (users/<name>/…).")
            return
        word = self.deck.current
        answer = QMessageBox.question(
            self, "Delete card",
            f"Delete “{word.word}”?\nIts grammar tables, examples and progress go with it "
            "(the words files change; GitHub keeps the old version).")
        if answer != QMessageBox.StandardButton.Yes:
            return
        if not self.cloud_state.delete_word(word.word):
            QMessageBox.information(self, "Delete card", "A deck needs at least one card.")
            return
        position = self.deck.index
        self._load_file(self.json_path)
        if self.deck and self.deck.total:
            self.deck.index = min(position, self.deck.total - 1)
            self._update_ui()
        self.statusBar().showMessage(f"Deleted “{word.word}”. Card → Undo delete (Ctrl+Z) puts it back.", 8000)
        self._cloud_soon_after_delete()

    def undo_delete_card(self):
        """Card -> Undo delete: the last deleted card comes back with its tables, examples and sentences."""
        state = self.cloud_state
        word = state.undo_delete() if state is not None else None
        if word is None:
            self.statusBar().showMessage("Nothing to undo.", 3000)
            return
        self._load_file(self.json_path)
        if self.deck and self.deck.total:
            for i, w in enumerate(self.deck.words):
                if w.word == word:
                    self.deck.index = i
            self._update_ui()
        self.statusBar().showMessage(f"“{word}” is back.", 5000)
        self._cloud_soon_after_delete()

    def open_json(self):
        path, _ = QFileDialog.getOpenFileName(
            self,
            "Open vocabulary JSON",
            str(self.json_path.parent),
            "JSON files (*.json)",
        )

        if path:
            self.workspace = None       # a plain words file: levels are saved inside it, as before
            self._load_file(Path(path))

    def reset_progress(self):
        if not self.deck:
            return

        answer = QMessageBox.question(
            self,
            "Reset progress",
            "Remove all levels and quiz fail counts from the JSON file (every card becomes new)?",
        )
        if answer != QMessageBox.StandardButton.Yes:
            return

        try:
            self.deck.reset_progress()
        except OSError as exc:
            QMessageBox.warning(self, "Could not save", str(exc))
        self.session_finished = False
        self._update_ui()
