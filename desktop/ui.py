from __future__ import annotations

from pathlib import Path
from version import VERSION
from PySide6.QtCore import Qt, QSettings
from PySide6.QtWidgets import QMainWindow, QMessageBox
from flashcards import ARCHIVED, LEVELS, TOP_LEVEL, FlashcardDeck, level_icon, level_name
from progress import ProgressStore
from theme import is_dark, main_style, set_dark
from adjectives import adjective_html
from examples import examples_html
from nouns import declension_html
from verbs import conjugation_html
import french
import latvian
import language
from speech import language_code
from ui_build import BuildMixin
from ui_files import FilesMixin
from ui_games import GamesMixin
from ui_cloud import CloudMixin


class FlashcardWindow(BuildMixin, FilesMixin, GamesMixin, CloudMixin, QMainWindow):
    FILTER_NAMES = {
        FlashcardDeck.ALL: "all cards",
        FlashcardDeck.NEW: "new",
        FlashcardDeck.REVIEW: "to verify",
        FlashcardDeck.LEARNING: "learning",
        FlashcardDeck.ALMOST: "almost there",
        FlashcardDeck.KNOWN: "known",
        FlashcardDeck.ARCHIVE: "archived",
        FlashcardDeck.FAILED: "failed in quiz",
        FlashcardDeck.QUICK: "quick set",
        FlashcardDeck.SEARCH: "search results",
    }

    def __init__(self, json_path: Path, workspace=None):
        super().__init__()
        self.workspace = workspace      # a workspace.Workspace, or None for a plain words file
        self._cloud_init()

        self.setWindowTitle(f"WordsNSwords v{VERSION}")
        self.resize(1000, 860)
        self.setMinimumSize(640, 520)

        self.json_path = Path(json_path)
        self.deck: FlashcardDeck | None = None
        self.revealed = False
        self.session_finished = False

        self.settings = QSettings("Flashcards", "Flashcards")
        self.english_first = self.settings.value("english_first", False, type=bool)
        self.show_examples = self.settings.value("show_examples", True, type=bool)
        self.show_grammar = self.settings.value("show_grammar", True, type=bool)
        self.latvian = False            # True for a Latvian deck (its own table shape)
        self.french = False             # True for a French deck: its grammar tables have another shape
        self.conjugations: dict[str, list[dict]] = {}
        self.declensions: dict[str, list[dict]] = {}
        self.adjectives: dict[str, list[dict]] = {}
        self.examples: dict[str, list[tuple[str, str]]] = {}
        self.dark_mode = is_dark()
        self.setStyleSheet(main_style(self.dark_mode))

        self.progress_store = ProgressStore(
            workspace.stats_path if workspace else Path.home() / ".flashcards" / "progress.json"
        )

        self._build_ui()
        self._build_menu()
        self._load_file(self.json_path)
        self.setFocusPolicy(Qt.FocusPolicy.StrongFocus)
        self.setFocus()


    def _update_ui(self):
        if not self.deck:
            return

        deck = self.deck
        self.revealed = False
        self.translation_label.hide()
        self.sentence_label.hide()
        self.sentence_tr_label.hide()
        self.extras_box.hide()
        self.reveal_button.setText("Reveal  •  Space")
        # Answer buttons work with or without revealing the card first.
        self._set_answer_buttons_visible(bool(deck.total) and not self.session_finished)

        # Progress = cards answered in the current pass / cards in the current view.
        answered = len(deck.results)
        self.progress.setValue(
            int(answered / deck.total * 100) if deck.total else 0
        )
        self._update_stats()

        if not deck.total:
            self.counter.setText("0 / 0")
            self.word_label.setStyleSheet("")
            searching = deck.mode == FlashcardDeck.SEARCH
            self.word_label.setText("No match" if searching else "No cards here 🎉")
            self.translation_label.setText("")
            self.language.setText("")
            self.sentence_label.setText(
                f"Nothing found for “{self.search_edit.text().strip()}”."
                if searching else "Choose Study → Show → All cards to see everything."
            )
            self.sentence_label.show()
            self.prev_button.setEnabled(False)
            self.next_button.setEnabled(False)
            self.reveal_button.setEnabled(False)
            self._set_archive_enabled(False)
            return

        self.reveal_button.setEnabled(True)
        card = deck.current
        self._set_archive_enabled(card.level == TOP_LEVEL and not self.session_finished)
        self.counter.setText(f"{deck.current_number} / {deck.total}")
        if self.english_first:
            front, back, lang = card.translation, card.word, "ENGLISH"
        else:
            front, back, lang = card.word, card.translation, language.name().upper()
        self.word_label.setText(front)
        self.translation_label.setText(back)
        self.word_label.setStyleSheet(f"font-size: {self._font_px(front, 64, 48, 36)}px;")
        self.translation_label.setStyleSheet(
            f"font-size: {self._font_px(back, 40, 30, 24)}px;"
        )
        self.sentence_label.setText(card.sentence)
        self.sentence_tr_label.setText(card.sentence_translation)
        self.language.setText(f"{lang}  ·  {level_icon(card.level)} {level_name(card.level)}")
        if card.fails:
            self.language.setText(f"{self.language.text()}  ·  failed {card.fails}×")

        self.prev_button.setEnabled(deck.index > 0)
        self.next_button.setEnabled(not deck.is_last)

    def _update_stats(self):
        deck = self.deck
        labels = {FlashcardDeck.ALL: f"All {deck.active_count}"}
        for level, name, icon in LEVELS:
            labels[f"level{level}"] = f"{icon} {deck.level_count(level)} {name.lower()}"
        labels[FlashcardDeck.NEW] = f"● {deck.new_count} new"
        for mode, button in self.stat_buttons.items():
            button.setText(labels[mode])
            button.setChecked(deck.mode == mode)
        self.stats.setText(f"(showing: {self.FILTER_NAMES[deck.mode]})")
        self.filter_actions[FlashcardDeck.ARCHIVE].setText(
            f"Arc&hived – {deck.level_count(ARCHIVED)} (hidden everywhere else)"
        )

    @staticmethod
    def _font_px(text: str, large: int, medium: int, small: int) -> int:
        """Shrink the font for long cards so they still fit."""
        if len(text) <= 24:
            return large
        return medium if len(text) <= 45 else small

    def set_english_first(self, checked: bool):
        self.english_first = checked
        self.settings.setValue("english_first", checked)
        if self.deck:
            self._update_ui()

    def _set_answer_buttons_visible(self, visible: bool):
        for button in self.level_buttons:
            button.setEnabled(visible)
        if not visible:
            self._set_archive_enabled(False)

    def _set_archive_enabled(self, enabled: bool):
        """Archiving is only possible for a Known card."""
        self.archive_button.setEnabled(enabled)
        if hasattr(self, "archive_action"):  # the menu is built after the widgets
            self.archive_action.setEnabled(enabled)

    def hear_word(self):
        """Read the word being learned aloud (never the English side), whichever side is showing."""
        if not self.deck or not self.deck.total or self.session_finished:
            return
        ws = self.workspace
        problem = self.speaker.speak(self.deck.current.word, language_code(ws.deck if ws else "pl-en"))
        if problem:
            self.statusBar().showMessage(problem, 8000)

    def toggle_reveal(self):
        if not self.deck or not self.deck.total or self.session_finished:
            return

        self.revealed = not self.revealed
        self.translation_label.setVisible(self.revealed)
        self.sentence_label.setVisible(self.revealed and bool(self.deck.current.sentence))

        self.sentence_tr_label.setVisible(
            self.revealed and bool(self.deck.current.sentence_translation)
        )
        self._show_extras(self.revealed)
        self.reveal_button.setText(
            "Hide  •  Space" if self.revealed else "Reveal  •  Space"
        )

    def answer(self, level: int):
        if not self.deck or not self.deck.total or self.session_finished:
            return
        if level == ARCHIVED and self.deck.current.level != TOP_LEVEL:
            return  # only Known cards can be archived

        try:
            self.deck.mark(level)
        except OSError as exc:
            QMessageBox.warning(
                self, "Could not save progress",
                f"Your answer was not written to {self.deck.path}:\n{exc}",
            )

        if self.deck.is_last:
            self._update_ui()
            self._finish_session()
        else:
            self.deck.next()
            self._update_ui()

    def next_card(self):
        if self.deck and not self.deck.is_last:
            self.deck.next()
            self._update_ui()

    def previous_card(self):
        if self.deck and self.deck.index > 0:
            self.deck.previous()
            self._update_ui()

    def shuffle(self):
        if not self.deck:
            return

        self.deck.shuffle()
        self.session_finished = False
        self._update_ui()

    def restart(self):
        if not self.deck:
            return

        self.deck.restart()
        self.session_finished = False
        self._update_ui()

    def set_filter(self, mode: str):
        if not self.deck:
            return

        self._clear_search()
        self.filter_actions[mode].setChecked(True)
        self.deck.set_mode(mode)
        self.session_finished = False
        self._update_ui()

    def quick_set(self, levels):
        """Study 10 random cards from the chosen level(s); None = every card."""
        if not self.deck:
            return

        if not self.deck.pool(levels):
            QMessageBox.information(
                self, "No cards", "There are no cards in that level yet.",
            )
            return

        self._clear_search()
        self.deck.quick_set(levels)
        self.filter_actions[FlashcardDeck.QUICK].setChecked(True)
        self.session_finished = False
        self._update_ui()

    def _clear_search(self):
        """Empty the search box without triggering a new search."""
        if self.search_edit.text():
            self.search_edit.blockSignals(True)
            self.search_edit.clear()
            self.search_edit.blockSignals(False)

    def on_search(self, text: str):
        if not self.deck:
            return
        if not text.strip():
            self.set_filter(FlashcardDeck.ALL)
            return
        self.deck.search(text)
        self.filter_actions[FlashcardDeck.QUICK].setChecked(True)  # no menu filter selected
        self.session_finished = False
        self._update_ui()

    def focus_search(self):
        self.search_edit.setFocus()
        self.search_edit.selectAll()

    def set_dark_mode(self, on: bool):
        self.dark_mode = on
        set_dark(on)
        self.setStyleSheet(main_style(on))

    def set_show_examples(self, on: bool):
        self.show_examples = on
        self.settings.setValue("show_examples", on)
        if self.deck is not None and self.deck.current is not None:
            self._show_extras(self.revealed)

    def set_show_grammar(self, on: bool):
        self.show_grammar = on
        self.settings.setValue("show_grammar", on)
        if self.deck is not None and self.deck.current is not None:
            self._show_extras(self.revealed)

    def _show_extras(self, show: bool):
        """Example sentences and verb / noun / adjective tables under the card."""
        word = self.deck.current.word
        muted = "#8b97a3" if self.dark_mode else "#7b8794"
        tables = []
        if self.show_grammar:
            if self.conjugations.get(word):
                tables.append(((latvian if self.latvian else french).verb_html if (self.french or self.latvian) else conjugation_html)(self.conjugations[word], muted))
            if self.declensions.get(word):
                tables.append(((latvian if self.latvian else french).noun_html if (self.french or self.latvian) else declension_html)(self.declensions[word], muted))
            if self.adjectives.get(word):
                tables.append(((latvian if self.latvian else french).adjective_html if (self.french or self.latvian) else adjective_html)(self.adjectives[word], muted))
        examples = self.examples.get(word) if self.show_examples else None
        if not show or not (tables or examples):
            self.extras_box.hide()
            return
        self.examples_label.setText(examples_html(examples, muted) if examples else "")
        self.examples_label.setVisible(bool(examples))
        self.conj_label.setText("<br>".join(tables))
        self.conj_label.setVisible(bool(tables))
        self.extras_box.show()
        self.card_scroll.verticalScrollBar().setValue(0)

    def _update_compact(self):
        """Smaller type on short windows so the card needs less scrolling."""
        if not hasattr(self, "word_label"):
            return
        h = self.height()
        sizes = {"word": 64, "translation": 40, "sentence": 24, "sentence_tr": 18}
        if h < 860:
            scale = max(0.6, h / 860)
            sizes = {k: max(14, int(v * scale)) for k, v in sizes.items()}
            style = {k: f"font-size: {v}px;" for k, v in sizes.items()}
        else:
            style = {k: "" for k in sizes}
        self.word_label.setStyleSheet(style["word"])
        self.translation_label.setStyleSheet(style["translation"])
        self.sentence_label.setStyleSheet(style["sentence"])
        self.sentence_tr_label.setStyleSheet(style["sentence_tr"])

    def resizeEvent(self, event):
        super().resizeEvent(event)
        self._update_compact()


    def keyPressEvent(self, event):
        key = event.key()

        if key == Qt.Key.Key_Space:
            self.toggle_reveal()
            event.accept()
            return

        if key == Qt.Key.Key_Left:
            self.previous_card()
            event.accept()
            return

        if key == Qt.Key.Key_Right:
            self.next_card()
            event.accept()
            return

        super().keyPressEvent(event)
