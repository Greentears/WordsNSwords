"""File -> Add words...: type words, copy the prompt for an AI, paste its answer, check it, add it."""
from __future__ import annotations

from pathlib import Path

from PySide6.QtWidgets import (QApplication, QDialog, QFileDialog, QLabel, QMessageBox, QPlainTextEdit, QPushButton,
                               QVBoxLayout)

import newwords
from addwords import build_prompt, problems_message, summary


class AddWordsDialog(QDialog):
    def __init__(self, workspace, parent=None):
        super().__init__(parent)
        self.workspace = workspace
        self.changed = False
        self.added: list[dict] = []        # the checked answers that were added (they also go to the online copy)
        self._last_errors: list[str] = []
        self.setWindowTitle("Add words")
        self.resize(640, 700)
        layout = QVBoxLayout(self)
        layout.addWidget(QLabel("1. Type the words (one per line).  2. Copy the prompt into an AI chat.  "
                                "3. Paste its answer below (or load it from a file; over 8 words the AI makes a file)."))
        self.words_edit = QPlainTextEdit()
        self.words_edit.setPlaceholderText("bać się\nbiletomat\nkwaśny / kwaśno")
        layout.addWidget(self.words_edit, 2)
        copy_button = QPushButton("Copy the prompt")
        copy_button.clicked.connect(self.copy_prompt)
        layout.addWidget(copy_button)
        self.answer_edit = QPlainTextEdit()
        self.answer_edit.setPlaceholderText("Paste the AI's answer here")
        layout.addWidget(self.answer_edit, 3)
        load_button = QPushButton("Load the answer from a text file…")
        load_button.clicked.connect(self.load_file)
        layout.addWidget(load_button)
        self.check_button = QPushButton("Check and add")
        self.check_button.clicked.connect(self.check)
        layout.addWidget(self.check_button)
        self.result = QLabel()
        self.result.setWordWrap(True)
        layout.addWidget(self.result)
        self.copy_errors_button = QPushButton("Copy the problems for the AI")
        self.copy_errors_button.clicked.connect(self.copy_errors)
        self.copy_errors_button.hide()
        layout.addWidget(self.copy_errors_button)

    def copy_prompt(self):
        try:
            text = build_prompt(self.workspace.root, self.workspace.deck, self.words_edit.toPlainText())
        except (ValueError, OSError) as exc:
            QMessageBox.information(self, "Add words", str(exc))
            return
        QApplication.clipboard().setText(text)
        self.result.setText("Prompt copied. Paste it into your AI.")

    def load_file(self):
        """A long answer comes as a text file from the AI: load it and check it straight away."""
        name, _ = QFileDialog.getOpenFileName(self, "Answer from the AI", "", "Text files (*.txt *.json);;All files (*)")
        if not name:
            return
        try:
            self.answer_edit.setPlainText(Path(name).read_text(encoding="utf-8-sig"))
        except (OSError, UnicodeDecodeError) as exc:
            self.result.setText(f"Could not read that file: {exc}")
            return
        self.check()

    def check(self):
        text = self.answer_edit.toPlainText().strip()
        if not text:
            self.result.setText("Paste the AI's answer first.")
            return
        errors, counts, data = newwords.check_and_merge_data(self.workspace.content_dir, text)
        self.copy_errors_button.setVisible(bool(errors))
        if errors:
            self._last_errors = errors
            shown = "\n".join(f"• {e}" for e in errors[:12]) + (f"\n… and {len(errors) - 12} more" if len(errors) > 12 else "")
            self.result.setText(f"{len(errors)} problem(s) found. Nothing was added.\n{shown}")
            return
        self.changed = True
        if data:
            self.added.append(data)
        self.result.setText(summary(counts))
        self.answer_edit.clear()
        self.words_edit.clear()

    def copy_errors(self):
        QApplication.clipboard().setText(problems_message(self._last_errors))
        self.result.setText(self.result.text() + "\n\nCopied. Paste it back to the AI.")
