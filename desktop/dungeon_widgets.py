"""Shared pieces of the Vocabulary Dungeon window (PySide6): style sheet, pixmap and label helpers, the art panel and the hero choice dialog."""
from __future__ import annotations

import sys
from pathlib import Path
from PySide6.QtCore import Qt
from PySide6.QtGui import QColor, QImage, QPainter, QPixmap
from PySide6.QtWidgets import QDialog, QFrame, QHBoxLayout, QLabel, QProgressBar, QPushButton, QVBoxLayout
from dungeon.items import ARMOR, CHARM, COMPANION, WEAPON
from art import art_file, hero_file, ui_file
from dungeon.sprites import SIZE, SPRITE_KEYS, hero_pixels, sprite_pixels


MAP, COMBAT, MESSAGE, SHOP, INVENTORY = 0, 1, 2, 3, 4


STYLE = """
QDialog, QWidget#page { background: #14121f; }
QStackedWidget, QWidget#pageart, QWidget#belt { background: transparent; }
QLabel { color: #e8e3ff; font-size: 14px; }
QLabel#title { color: #f2c14e; font-size: 24px; font-weight: bold; }
QLabel#subtitle { color: #a9a0cf; font-size: 13px; }
QLabel#prompt { color: #ffffff; font-size: 34px; font-weight: bold; }
QLabel#caption { color: #a9a0cf; font-size: 13px; }
QLabel#name { color: #f2c14e; font-size: 16px; font-weight: bold; }
QLabel#feedback { font-size: 15px; min-height: 40px; }
QLabel#hint { color: #8fd3ff; font-size: 14px; }
QLabel#missed { color: #ffb86b; font-size: 14px; }
QFrame#panel { background: #221d33; border: 2px solid #3a3157; border-radius: 6px; }
QFrame#board { background: qlineargradient(x1:0,y1:0,x2:0,y2:1, stop:0 #1e1a2b, stop:1 #100d19);
               border: 2px solid #5a4a2e; border-radius: 6px; }
QFrame#slot { background: qlineargradient(x1:0,y1:0,x2:0,y2:1, stop:0 #2b2336, stop:1 #14101c);
              border: 2px solid #8a7140; border-radius: 3px; }
QFrame#slot[empty="true"] { border-color: #3a3157; background: #14101c; }
QLabel#companion_icon { font-size: 44px; }
QLabel#slot_icon { font-size: 34px; }
QLabel#slot_name { color: #e6c46e; font-size: 10px; font-family: "Palatino Linotype", "Book Antiqua", Georgia, serif; }
QLabel#slot_empty { color: #6f6890; font-size: 10px; font-family: "Palatino Linotype", "Book Antiqua", Georgia, serif; }
QToolTip { background: #1b1730; color: #e8e3ff; border: 1px solid #f2c14e; border-radius: 6px; padding: 8px 10px; font-size: 13px; }
QLabel#slot_count { color: #f4c95d; background: rgba(8,6,14,215); border: 1px solid #8a6d2f; border-radius: 9px; font-size: 12px; font-weight: bold; }
QLabel#hero_name { color: #f4c95d; font-size: 16px; font-weight: bold; font-family: "Palatino Linotype", "Book Antiqua", Georgia, serif; }
QLabel#hero_info { color: #d9c9a0; font-size: 13px; font-family: "Palatino Linotype", "Book Antiqua", Georgia, serif; }
QFrame#arena { background: qradialgradient(cx:0.5, cy:0.55, radius:0.8, fx:0.5, fy:0.55, stop:0 #2c2440, stop:1 #0c0a14); border: 2px solid #3a3157; border-radius: 6px; }
QLabel#room { color: #e8e3ff; font-size: 14px; padding: 6px 10px; border-radius: 4px; }
QLabel#room[state="done"] { color: #5ed38a; }
QLabel#room[state="current"] { background: #3a3157; color: #f2c14e; font-weight: bold; }
QLabel#room[state="todo"] { color: #7d74a6; }
QLineEdit { background: #0f0d18; color: #ffffff; border: 2px solid #3a3157;
            border-radius: 4px; padding: 8px; font-size: 18px; }
QLineEdit:focus { border-color: #f2c14e; }
QPushButton { background: #3a3157; color: #e8e3ff; border: 2px solid #52467d;
              border-radius: 4px; padding: 8px 18px; font-size: 14px; }
QPushButton:hover { background: #4a3f70; }
QPushButton:disabled { color: #7d74a6; background: #221d33; }
QPushButton#primary { background: #f2c14e; color: #1b1030; border-color: #f2c14e; font-weight: bold; }
QPushButton#primary:hover { background: #ffd56b; }
QProgressBar { background: #0f0d18; border: 2px solid #3a3157; border-radius: 4px;
               color: #ffffff; text-align: center; min-height: 18px; font-size: 12px; }
QProgressBar#hp::chunk { background: #5ed38a; }
QProgressBar#enemyhp::chunk { background: #ee5f5f; }
QProgressBar#xp::chunk { background: #6aa6ff; }
QLabel#timer { color: #ffb86b; font-size: 18px; font-weight: bold; }
QLabel#ability { color: #ffb86b; font-size: 12px; }
QLabel#section { color: #f2c14e; font-size: 16px; font-weight: bold; padding-top: 8px; }
QFrame#shoprow { background: #221d33; border: 1px solid #3a3157; border-radius: 4px; }
QFrame#shoprow QLabel { background: transparent; }
QPushButton#item { padding: 5px 10px; font-size: 13px; }
QPushButton#dungeon { padding: 8px 12px; }
QPushButton#dungeon:checked { background: #f2c14e; color: #1b1030; border-color: #f2c14e; }
QScrollArea, QScrollArea > QWidget > QWidget { background: transparent; border: none; }
"""


GOOD, BAD, NEUTRAL = "#5ed38a", "#ee5f5f", "#e8e3ff"


def _asset_dir() -> Path:
    base = Path(sys.executable).parent if getattr(sys, "frozen", False) else Path(__file__).parent
    return base / "assets"


def hero_pixmap(scale: int = 8, gender: str | None = None, weapon: bool = False,
                armor: bool = False) -> QPixmap:
    """The hero picture for his gender and gear, `scale * 36` pixels tall. Without the new art it
    falls back to assets/hero.png, then to the pixel sprite."""
    path = hero_file(gender, weapon, armor) if gender else None
    if path is None:
        path = _asset_dir() / "hero.png"
    image = QPixmap(str(path))
    if image.isNull():
        return sprite_pixmap("hero", scale, hero_pixels(None, None, None), _fallback=True)
    return image.scaledToHeight(scale * 36, Qt.TransformationMode.SmoothTransformation)


def item_tip(item) -> str:
    """A small information bubble for an item: picture, name, what it does and the bonuses it gives."""
    bonuses = []
    for label, value, unit in (("HP", item.hp, ""), ("Attack", item.attack, ""), ("Armor", item.reduction, ""),
                               ("XP", item.xp_pct, "%"), ("Coins", item.coin_pct, "%"),
                               ("Time", item.time, " s"), ("Heals per correct answer", item.heal_on_correct, ""),
                               ("Bonus damage", item.bonus_damage, ""), ("Dodge", item.dodge_pct, "%")):
        if value:
            bonuses.append(f"<span style='color:#8fe3a3'>+{value}{unit}</span> {label}")
    if item.phoenix:
        bonuses.append("Survives one deadly hit per fight")
    if item.start_ward:
        bonuses.append("Starts every fight with a ward")
    icon = item_icon_html(item, 44)
    extra = "<br>" + "<br>".join(bonuses) if bonuses else ""
    return (f"<table><tr><td style='padding-right:8px'>{icon}</td><td>"
            f"<b style='color:#f2c14e;font-size:15px'>{item.name}</b><br>"
            f"<span style='color:#c9c2ee'>{item.description}</span>{extra}</td></tr></table>")


_PIXMAPS: dict[tuple[str, str, int], QPixmap] = {}


def art_pixmap(kind: str, key: str, size: int) -> QPixmap | None:
    """A picture from assets/art, fitted into size x size (None when there is none)."""
    cached = _PIXMAPS.get((kind, key, size))
    if cached is not None:
        return cached
    path = art_file(kind, key)
    image = QPixmap(str(path)) if path else QPixmap()
    if image.isNull():
        return None
    image = image.scaled(size, size, Qt.AspectRatioMode.KeepAspectRatio,
                         Qt.TransformationMode.SmoothTransformation)
    _PIXMAPS[(kind, key, size)] = image
    return image


def item_pixmap(item, size: int) -> QPixmap | None:
    """The picture of an item or companion, if it has one."""
    return art_pixmap("companions" if item.slot == COMPANION else "items", item.key, size)


def item_icon_html(item, size: int = 22) -> str:
    """The icon for rich text: the picture if there is one, else the emoji."""
    path = art_file("companions" if item.slot == COMPANION else "items", item.key)
    if path:
        return f"<img src='{path.as_uri()}' width='{size}' height='{size}'> "
    return f"{item.icon} " if item.icon else ""


def sprite_pixmap(key: str, scale: int = 8, pixels=None, _fallback: bool = False) -> QPixmap:
    """A monster, companion or scene sprite: its picture if there is one, else the pixel sprite."""
    if key == "hero" and not _fallback:
        return hero_pixmap(scale)
    if pixels is None:
        for kind, factor in (("monsters", 1.3), ("companions", 1.0)):
            art = art_pixmap(kind, key, round(SIZE * scale * factor))
            if art:
                return art
        if key not in SPRITE_KEYS:      # a monster that has no picture and no drawing yet
            key = "slime"
    image = QImage(SIZE, SIZE, QImage.Format.Format_ARGB32)
    image.fill(QColor(0, 0, 0, 0))
    for y, row in enumerate(pixels if pixels is not None else sprite_pixels(key)):
        for x, colour in enumerate(row):
            if colour:
                image.setPixelColor(x, y, QColor(colour))
    return QPixmap.fromImage(image).scaled(
        SIZE * scale, SIZE * scale, Qt.AspectRatioMode.IgnoreAspectRatio,
        Qt.TransformationMode.FastTransformation,
    )


ITEM_ICONS = {
    "letter_scroll": "📜", "count_rune": "🔢", "oracle_eye": "🔮", "small_potion": "🧪",
    "big_potion": "⚗️", "fire_bomb": "💣", "lightning": "⚡", "meteor": "☄️",
    "ward_scroll": "🛡️", "passage_scroll": "🌀", "wisdom_tome": "📖", "golden_idol": "🗿",
}


SLOT_ICONS = {WEAPON: "🗡️", ARMOR: "🥋", CHARM: "📿", COMPANION: "🐾"}


def item_icon(item) -> str:
    return item.icon or ITEM_ICONS.get(item.key) or SLOT_ICONS.get(item.slot, "✦")


def _label(text: str = "", name: str | None = None, wrap: bool = False) -> QLabel:
    label = QLabel(text)
    if name:
        label.setObjectName(name)
    label.setWordWrap(wrap)
    return label


def _button(text: str, slot, primary: bool = False) -> QPushButton:
    button = QPushButton(text)
    if primary:
        button.setObjectName("primary")
    button.clicked.connect(slot)
    return button


def _bar(name: str) -> QProgressBar:
    bar = QProgressBar()
    bar.setObjectName(name)
    return bar


def _set_bar(bar: QProgressBar, value: int, maximum: int) -> None:
    bar.setRange(0, max(1, maximum))
    bar.setValue(max(0, min(value, maximum)))
    bar.setFormat(f"{max(0, value)} / {maximum}")


def _clear(layout) -> None:
    """Remove and delete every widget in a layout."""
    while layout.count():
        item = layout.takeAt(0)
        widget = item.widget()
        if widget is not None:
            widget.setParent(None)      # leave the layout at once, not at the next event loop
            widget.deleteLater()
        elif item.layout() is not None:
            _clear(item.layout())


class ArtPanel(QFrame):
    """A frame with a picture behind its contents (the stone panel behind the hero and the slots)."""

    def __init__(self, picture: Path | None, dim: int = 90):
        super().__init__()
        self._picture = QPixmap(str(picture)) if picture else QPixmap()
        self._dim = dim
        if not self._picture.isNull():     # the picture is drawn first; the frame draws no fill over it
            self.setStyleSheet("QFrame#board { background: transparent; border: 2px solid #5a4a2e; "
                               "border-radius: 6px; }")

    def paintEvent(self, event) -> None:
        if self._picture.isNull():
            return super().paintEvent(event)
        painter = QPainter(self)
        painter.drawPixmap(self.rect(), self._picture)
        painter.fillRect(self.rect(), QColor(8, 6, 14, self._dim))     # keeps text readable
        painter.end()
        super().paintEvent(event)


def _slot_border(width: int) -> int:
    """How thick the frame is drawn: thinner on the small belt slots so the item stays big."""
    return 8 if width < 90 else 12


def _slot_frame_style(width: int, height: int) -> str:
    """Stylesheet that draws the slot's picture frame (tall slots use the taller frames)."""
    ratio = height / max(1, width)
    name = "slot_weapon" if ratio > 2.5 else "slot_armor" if ratio > 1.5 else "slot_square"
    path = ui_file(name)
    if not path:
        return ""
    return (f"QFrame#slot {{ border-image: url('{path.as_posix()}') 26 26 26 26 stretch stretch; "
            f"border-width: {_slot_border(width)}px; border-style: solid; background: #0d0b13; }}")


class HeroChoice(QDialog):
    """Shown the first time a player enters the dungeon: click the hero you want. It is final."""

    def __init__(self, parent=None):
        super().__init__(parent)
        self.setWindowTitle("Choose your hero")
        self.setStyleSheet(STYLE)
        self.choice: str | None = None
        layout = QVBoxLayout(self)
        layout.setContentsMargins(28, 22, 28, 22)
        title = _label("Choose your hero", "title")
        title.setAlignment(Qt.AlignmentFlag.AlignCenter)
        layout.addWidget(title)
        note = _label("Click the hero you want to play. You can't change this later.", "caption")
        note.setAlignment(Qt.AlignmentFlag.AlignCenter)
        layout.addWidget(note)
        row = QHBoxLayout()
        for gender, name in (("f", "Heroine"), ("m", "Hero")):
            button = QPushButton()
            button.setFlat(True)
            button.setCursor(Qt.CursorShape.PointingHandCursor)
            button.setIcon(hero_pixmap(11, gender))
            button.setIconSize(hero_pixmap(11, gender).size())
            button.setToolTip(f"Play as the {name.lower()}")
            button.clicked.connect(lambda _=False, g=gender: self._pick(g))
            column = QVBoxLayout()
            column.addWidget(button, 0, Qt.AlignmentFlag.AlignCenter)
            caption = _label(name, "name")
            caption.setAlignment(Qt.AlignmentFlag.AlignCenter)
            column.addWidget(caption)
            row.addLayout(column)
        layout.addLayout(row)

    def _pick(self, gender: str) -> None:
        self.choice = gender
        self.accept()
