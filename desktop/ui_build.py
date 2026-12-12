from __future__ import annotations

from PySide6.QtCore import Qt
from PySide6.QtGui import QAction, QActionGroup, QKeySequence
from PySide6.QtWidgets import (
    QFrame,
    QHBoxLayout,
    QLabel,
    QLineEdit,
    QPushButton,
    QProgressBar,
    QScrollArea,
    QBoxLayout,
    QVBoxLayout,
    QWidget,
)
from flashcards import ARCHIVED, LEVELS, FlashcardDeck
from speech import Speaker


# Neutral colours (semi-transparent grey) so the buttons look right in light and dark themes.
STAT_BUTTON_STYLE = """
QPushButton { background: transparent; border: none; border-radius: 8px;
              padding: 6px 10px; font-size: 13px; font-weight: 600; }
QPushButton:hover { background: rgba(128, 128, 128, 55); }
QPushButton:checked { background: rgba(128, 128, 128, 90); }
"""


class BuildMixin:
    """Window layout and menu of the flashcard window (split out of ui.py; no behaviour of its own)."""

    def _build_ui(self):
        central = QWidget()
        self.setCentralWidget(central)

        root = QVBoxLayout(central)
        root.setContentsMargins(35, 25, 35, 30)
        root.setSpacing(18)

        # Header
        header = QFrame()
        header.setObjectName("header")
        header_layout = QHBoxLayout(header)
        header_layout.setContentsMargins(0, 0, 0, 0)

        title = QLabel("Vocabulary Flashcards")
        title.setObjectName("title")

        self.counter = QLabel()
        self.counter.setObjectName("counter")
        self.counter.setAlignment(Qt.AlignmentFlag.AlignRight | Qt.AlignmentFlag.AlignVCenter)

        self.search_edit = QLineEdit()
        self.search_edit.setObjectName("search")
        self.search_edit.setPlaceholderText("Search…  (Ctrl+F)")
        self.search_edit.setClearButtonEnabled(True)
        # Only focused by clicking it or with Ctrl+F, never by default.
        self.search_edit.setFocusPolicy(Qt.FocusPolicy.ClickFocus)
        self.search_edit.textChanged.connect(self.on_search)
        # Enter leaves the box so Space / arrow keys work on the results.
        self.search_edit.returnPressed.connect(self.search_edit.clearFocus)

        vcenter = Qt.AlignmentFlag.AlignVCenter
        header_layout.addWidget(title, 0, vcenter)
        header_layout.addStretch()
        header_layout.addWidget(self.search_edit, 0, vcenter)

        root.addWidget(header)

        self.progress = QProgressBar()
        self.progress.setRange(0, 100)
        self.progress.setValue(0)
        self.progress.setTextVisible(False)
        progress_row = QHBoxLayout()
        progress_row.setSpacing(12)
        progress_row.addWidget(self.progress, 1, Qt.AlignmentFlag.AlignVCenter)
        progress_row.addWidget(self.counter, 0, Qt.AlignmentFlag.AlignVCenter)
        root.addLayout(progress_row)

        # Clickable counters: each one shows that category.
        stats_row = QHBoxLayout()
        stats_row.setSpacing(4)
        self.stat_buttons: dict[str, QPushButton] = {}
        stat_defs = [(FlashcardDeck.ALL, "all")]
        stat_defs += [(f"level{lv}", f"{icon}") for lv, _, icon in LEVELS]
        stat_defs.insert(5, (FlashcardDeck.NEW, "●"))
        for mode, _icon in stat_defs:
            button = QPushButton()
            button.setObjectName("stat")
            button.setCheckable(True)
            button.setFlat(True)
            button.setCursor(Qt.CursorShape.PointingHandCursor)
            button.setFocusPolicy(Qt.FocusPolicy.NoFocus)
            button.setStyleSheet(STAT_BUTTON_STYLE)
            button.clicked.connect(lambda _=False, m=mode: self.set_filter(m))
            stats_row.addWidget(button)
            self.stat_buttons[mode] = button
        stats_row.addStretch()
        self.stats = QLabel()
        self.stats.setObjectName("stats")
        stats_row.addWidget(self.stats, 0, Qt.AlignmentFlag.AlignVCenter)
        root.addLayout(stats_row)

        # Card
        self.card = QFrame()
        self.card.setObjectName("card")
        self.card.setMinimumHeight(150)

        # Everything on the card lives in ONE scroll area: it fills the room between
        # the counters and the buttons and only scrolls when the content really is
        # taller than the window (small windows, long tables).
        card_outer = QVBoxLayout(self.card)
        card_outer.setContentsMargins(0, 0, 0, 0)
        self.card_scroll = QScrollArea()
        self.card_scroll.setObjectName("cardscroll")
        self.card_scroll.setWidgetResizable(True)
        self.card_scroll.setFrameShape(QFrame.Shape.NoFrame)
        self.card_scroll.setFocusPolicy(Qt.FocusPolicy.NoFocus)
        card_body = QWidget()
        card_body.setObjectName("card_body")
        card_layout = QVBoxLayout(card_body)
        card_layout.setContentsMargins(40, 22, 40, 22)
        card_layout.setSpacing(10)

        self.language = QLabel("WORD")
        self.language.setObjectName("language")
        self.language.setAlignment(Qt.AlignmentFlag.AlignCenter)

        self.word_label = QLabel()
        self.word_label.setObjectName("word")
        self.word_label.setAlignment(Qt.AlignmentFlag.AlignCenter)
        self.word_label.setWordWrap(True)

        self.translation_label = QLabel()
        self.translation_label.setObjectName("translation")
        self.translation_label.setAlignment(Qt.AlignmentFlag.AlignCenter)
        self.translation_label.setWordWrap(True)
        self.translation_label.hide()

        self.sentence_label = QLabel()
        self.sentence_label.setObjectName("sentence")
        self.sentence_label.setAlignment(Qt.AlignmentFlag.AlignCenter)
        self.sentence_label.setWordWrap(True)
        self.sentence_label.hide()

        self.sentence_tr_label = QLabel()
        self.sentence_tr_label.setObjectName("sentence_tr")
        self.sentence_tr_label.setAlignment(Qt.AlignmentFlag.AlignCenter)
        self.sentence_tr_label.setWordWrap(True)
        self.sentence_tr_label.hide()

        self.conj_label = QLabel()
        self.conj_label.setObjectName("conj")
        self.conj_label.setTextFormat(Qt.TextFormat.RichText)
        self.conj_label.setAlignment(Qt.AlignmentFlag.AlignCenter)

        self.examples_label = QLabel()
        self.examples_label.setObjectName("examples")
        self.examples_label.setTextFormat(Qt.TextFormat.RichText)
        self.examples_label.setAlignment(Qt.AlignmentFlag.AlignCenter)

        self.examples_label.setWordWrap(True)

        # Examples and tables: always one centred column; the card scrolls if needed.
        self.extras_box = QWidget()
        self.extras_box.setObjectName("extras_body")
        self.extras_layout = QBoxLayout(QBoxLayout.Direction.TopToBottom, self.extras_box)
        self.extras_layout.setContentsMargins(0, 0, 0, 0)
        self.extras_layout.setSpacing(14)
        self.extras_layout.addWidget(self.examples_label, 0, Qt.AlignmentFlag.AlignTop)
        self.extras_layout.addWidget(self.conj_label, 0, Qt.AlignmentFlag.AlignTop)
        self.extras_box.hide()

        card_layout.addStretch()
        card_layout.addWidget(self.language)
        card_layout.addWidget(self.word_label)
        card_layout.addSpacing(12)
        card_layout.addWidget(self.translation_label)
        card_layout.addWidget(self.sentence_label)
        card_layout.addWidget(self.sentence_tr_label)
        card_layout.addSpacing(6)
        card_layout.addWidget(self.extras_box)
        card_layout.addStretch()

        self.card_scroll.setWidget(card_body)
        card_outer.addWidget(self.card_scroll)

        root.addWidget(self.card, 1)

        # Main controls
        reveal_row = QHBoxLayout()
        reveal_row.setSpacing(10)

        self.prev_button = QPushButton("← Previous")
        self.prev_button.setObjectName("secondary")
        self.prev_button.clicked.connect(self.previous_card)

        self.speaker = Speaker()
        self.hear_button = QPushButton("🔊  Hear  •  H")
        self.hear_button.setObjectName("secondary")
        self.hear_button.setToolTip("Read the word aloud with this computer's voice")
        self.hear_button.clicked.connect(self.hear_word)

        self.reveal_button = QPushButton("Reveal  •  Space")
        self.reveal_button.setObjectName("reveal")
        self.reveal_button.clicked.connect(self.toggle_reveal)

        self.next_button = QPushButton("Next  →")
        self.next_button.setObjectName("secondary")
        self.next_button.clicked.connect(self.next_card)

        reveal_row.addWidget(self.prev_button)
        reveal_row.addWidget(self.hear_button)
        reveal_row.addStretch()
        reveal_row.addWidget(self.reveal_button)
        reveal_row.addStretch()
        reveal_row.addWidget(self.next_button)

        root.addLayout(reveal_row)

        # Answer buttons
        answer_row = QHBoxLayout()
        answer_row.setSpacing(10)

        self.level_buttons: list[QPushButton] = []
        for level, name, icon in LEVELS:
            button = QPushButton(f"{icon}  {name}  ({level + 1})")
            button.setObjectName(f"level{level}")
            button.clicked.connect(lambda _=False, lv=level: self.answer(lv))
            answer_row.addWidget(button)
            self.level_buttons.append(button)

        self.archive_button = QPushButton("▣  Archive  (5)")
        self.archive_button.setObjectName("secondary")
        self.archive_button.setToolTip("Hide this Known card from every view except Study → Show → Archived")
        self.archive_button.clicked.connect(lambda: self.answer(ARCHIVED))
        answer_row.addWidget(self.archive_button)

        root.addLayout(answer_row)

        self._set_answer_buttons_visible(False)

    def _build_menu(self):
        menu = self.menuBar()

        file_menu = menu.addMenu("&File")

        open_action = QAction("&Open JSON…", self)
        open_action.setShortcut(QKeySequence("Ctrl+O"))
        open_action.triggered.connect(self.open_json)
        file_menu.addAction(open_action)

        file_menu.addSeparator()

        add_words_action = QAction("&Add words…", self)
        add_words_action.triggered.connect(self.add_words)
        file_menu.addAction(add_words_action)

        language_action = QAction("Change &language…", self)
        language_action.triggered.connect(self.change_language)
        file_menu.addAction(language_action)

        reload_action = QAction("&Reload words", self)
        reload_action.setShortcut(QKeySequence("F5"))
        reload_action.triggered.connect(lambda: self._load_file(self.json_path))
        file_menu.addAction(reload_action)

        export_action = QAction("&Export backup…", self)
        export_action.triggered.connect(self.export_backup)
        file_menu.addAction(export_action)

        import_action = QAction("&Import backup…", self)
        import_action.triggered.connect(self.import_backup)
        file_menu.addAction(import_action)

        sync_action = QAction("&Sync with the online copy now", self)
        sync_action.triggered.connect(self.cloud_sync_now)
        file_menu.addAction(sync_action)

        file_menu.addSeparator()

        quit_action = QAction("&Quit", self)
        quit_action.setShortcut(QKeySequence("Ctrl+Q"))
        quit_action.triggered.connect(self.close)
        file_menu.addAction(quit_action)

        study_menu = menu.addMenu("&Study")

        shuffle_action = QAction("&Shuffle", self)
        shuffle_action.setShortcut(QKeySequence("S"))
        shuffle_action.triggered.connect(self.shuffle)
        study_menu.addAction(shuffle_action)

        restart_action = QAction("&Restart", self)
        restart_action.setShortcut(QKeySequence("R"))
        restart_action.triggered.connect(self.restart)
        study_menu.addAction(restart_action)

        study_menu.addSeparator()

        show_menu = study_menu.addMenu("S&how")
        self.filter_actions: dict[str, QAction] = {}
        group = QActionGroup(self)
        group.setExclusive(True)
        for mode, label, keys in (
            (FlashcardDeck.ALL, "&All cards", ["A"]),
            (FlashcardDeck.NEW, "&New (not answered yet)", ["N"]),
            (FlashcardDeck.REVIEW, "&To verify", ["W", "Ctrl+1"]),
            (FlashcardDeck.LEARNING, "&Learning", ["Ctrl+2"]),
            (FlashcardDeck.ALMOST, "Almost &there", ["Ctrl+3"]),
            (FlashcardDeck.KNOWN, "&Known", ["K", "Ctrl+4"]),
        ):
            action = QAction(label, self)
            action.setShortcuts([QKeySequence(k) for k in keys])
            action.setCheckable(True)
            action.setActionGroup(group)
            action.triggered.connect(lambda _=False, m=mode: self.set_filter(m))
            show_menu.addAction(action)
            self.filter_actions[mode] = action
        failed = QAction("&Failed in quiz (worst first)", self)
        failed.setShortcut(QKeySequence("F"))
        failed.setCheckable(True)
        failed.setActionGroup(group)
        failed.triggered.connect(lambda: self.set_filter(FlashcardDeck.FAILED))
        show_menu.addAction(failed)
        self.filter_actions[FlashcardDeck.FAILED] = failed

        show_menu.addSeparator()
        archived = QAction("Arc&hived (hidden everywhere else)", self)
        archived.setCheckable(True)
        archived.setActionGroup(group)
        archived.triggered.connect(lambda: self.set_filter(FlashcardDeck.ARCHIVE))
        show_menu.addAction(archived)
        self.filter_actions[FlashcardDeck.ARCHIVE] = archived

        # Not shown in any menu; only used to show "no filter selected" after a quick set.
        marker = QAction("quick set", self)
        marker.setCheckable(True)
        marker.setActionGroup(group)
        self.filter_actions[FlashcardDeck.QUICK] = marker

        quick_menu = study_menu.addMenu("&Quick set (10 random)")
        for label, levels, key in (
            ("from &To verify", {0}, "Q"),
            ("from &Learning", {1}, None),
            ("from &Almost there", {2}, None),
            ("from &Known", {3}, None),
            ("from &New", {None}, None),
            ("from &all cards", None, None),
        ):
            action = QAction(label, self)
            if key:
                action.setShortcut(QKeySequence(key))
            action.triggered.connect(lambda _=False, lv=levels: self.quick_set(lv))
            quick_menu.addAction(action)

        quiz_action = QAction("Type-the-answer &quiz…", self)
        quiz_action.setShortcut(QKeySequence("Ctrl+T"))
        quiz_action.triggered.connect(self.start_quiz)
        study_menu.addAction(quiz_action)

        cloze_action = QAction("&Fill-in-the-blank quiz…", self)
        cloze_action.setShortcut(QKeySequence("Ctrl+B"))
        cloze_action.triggered.connect(self.start_cloze)
        study_menu.addAction(cloze_action)

        grammar_action = QAction("&Grammar quiz…", self)
        grammar_action.setShortcut(QKeySequence("Ctrl+G"))
        grammar_action.triggered.connect(self.start_grammar)
        study_menu.addAction(grammar_action)

        sentence_action = QAction("&Sentence practice…", self)
        sentence_action.setShortcut(QKeySequence("Ctrl+P"))
        sentence_action.triggered.connect(self.start_sentences)
        study_menu.addAction(sentence_action)

        self.filter_actions[FlashcardDeck.ALL].setChecked(True)

        study_menu.addSeparator()

        self.direction_action = QAction("Show &English first (reveal shows the foreign language)", self)
        self.direction_action.setShortcut(QKeySequence("E"))
        self.direction_action.setCheckable(True)
        self.direction_action.setChecked(self.english_first)
        self.direction_action.toggled.connect(self.set_english_first)
        study_menu.addAction(self.direction_action)

        self.hear_action = QAction("&Hear the word", self)
        self.hear_action.setShortcut(QKeySequence("H"))
        self.hear_action.triggered.connect(self.hear_word)
        study_menu.addAction(self.hear_action)

        study_menu.addSeparator()

        search_action = QAction("Sear&ch cards…", self)
        search_action.setShortcut(QKeySequence("Ctrl+F"))
        search_action.triggered.connect(self.focus_search)
        study_menu.addAction(search_action)

        study_menu.addSeparator()

        reset_action = QAction("Reset saved &progress…", self)
        reset_action.triggered.connect(self.reset_progress)
        study_menu.addAction(reset_action)

        view_menu = menu.addMenu("&View")
        self.dark_action = QAction("&Dark mode", self)
        self.dark_action.setShortcut(QKeySequence("Ctrl+D"))
        self.dark_action.setCheckable(True)
        self.dark_action.setChecked(self.dark_mode)
        self.dark_action.toggled.connect(self.set_dark_mode)
        view_menu.addAction(self.dark_action)

        self.examples_action = QAction("Show extra &sentences", self)
        self.examples_action.setShortcut(QKeySequence("Ctrl+Shift+S"))
        self.examples_action.setCheckable(True)
        self.examples_action.setChecked(self.show_examples)
        self.examples_action.toggled.connect(self.set_show_examples)
        view_menu.addAction(self.examples_action)

        self.grammar_action = QAction("Show &grammar tables", self)
        self.grammar_action.setShortcut(QKeySequence("Ctrl+Shift+G"))
        self.grammar_action.setCheckable(True)
        self.grammar_action.setChecked(self.show_grammar)
        self.grammar_action.toggled.connect(self.set_show_grammar)
        view_menu.addAction(self.grammar_action)

        dungeon_menu = menu.addMenu("&Dungeon")
        dungeon_action = QAction("&Enter the dungeon…", self)
        dungeon_action.setShortcut(QKeySequence("Ctrl+G"))
        dungeon_action.triggered.connect(self.start_dungeon)
        dungeon_menu.addAction(dungeon_action)

        card_menu = menu.addMenu("&Card")
        for level, name, icon in LEVELS:
            action = QAction(f"Move to {name}", self)
            action.setShortcut(QKeySequence(str(level + 1)))
            action.triggered.connect(lambda _=False, lv=level: self.answer(lv))
            card_menu.addAction(action)
        card_menu.addSeparator()
        self.archive_action = QAction("Archive (Known cards only)", self)
        self.archive_action.setShortcut(QKeySequence("5"))
        self.archive_action.triggered.connect(lambda: self.answer(ARCHIVED))
        card_menu.addAction(self.archive_action)
        card_menu.addSeparator()
        edit_action = QAction("&Edit card…", self)
        edit_action.setShortcut(QKeySequence("Ctrl+E"))
        edit_action.triggered.connect(self.edit_card)
        card_menu.addAction(edit_action)
        delete_action = QAction("&Delete card…", self)
        delete_action.triggered.connect(self.delete_card)
        card_menu.addAction(delete_action)
        undo_action = QAction("&Undo delete", self)
        undo_action.setShortcut(QKeySequence("Ctrl+Z"))
        undo_action.triggered.connect(self.undo_delete_card)
        card_menu.addAction(undo_action)

        help_menu = menu.addMenu("&Help")

        shortcuts_action = QAction("&Keyboard Shortcuts", self)
        shortcuts_action.triggered.connect(self.show_shortcuts)
        help_menu.addAction(shortcuts_action)
