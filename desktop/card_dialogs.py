"""Card -> Edit card…: change the meaning and the example sentence of the card on screen."""
from __future__ import annotations

from PySide6.QtWidgets import QDialog, QDialogButtonBox, QFormLayout, QLabel, QLineEdit, QPlainTextEdit, QVBoxLayout


class EditCardDialog(QDialog):
    def __init__(self, word, parent=None):
        super().__init__(parent)
        self.setWindowTitle(f"Edit “{word.word}”")
        self.resize(520, 340)
        layout = QVBoxLayout(self)
        layout.addWidget(QLabel("The word itself can't be changed. To fix it, delete the card and add it again."))
        form = QFormLayout()
        self.translation = QLineEdit(word.translation)
        self.sentence = QPlainTextEdit(word.sentence)
        self.sentence.setFixedHeight(70)
        self.sentence_translation = QPlainTextEdit(word.sentence_translation)
        self.sentence_translation.setFixedHeight(70)
        form.addRow("Meaning", self.translation)
        form.addRow("Example sentence", self.sentence)
        form.addRow("Sentence translation", self.sentence_translation)
        layout.addLayout(form)
        buttons = QDialogButtonBox(QDialogButtonBox.StandardButton.Save | QDialogButtonBox.StandardButton.Cancel)
        buttons.accepted.connect(self.accept)
        buttons.rejected.connect(self.reject)
        layout.addWidget(buttons)

    def values(self) -> tuple[str, str, str]:
        return (self.translation.text().strip(), self.sentence.toPlainText().strip(),
                self.sentence_translation.toPlainText().strip())
