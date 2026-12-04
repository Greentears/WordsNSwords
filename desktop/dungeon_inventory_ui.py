from __future__ import annotations

from html import escape
from PySide6.QtCore import Qt, QTimer
from PySide6.QtGui import QPixmap
from PySide6.QtWidgets import QFrame, QGridLayout, QHBoxLayout, QLabel, QScrollArea, QVBoxLayout, QWidget
from dungeon.items import ARMOR, CHARM, COMPANION, ITEMS, WEAPON
from art import ui_file
from dungeon_widgets import (
    ArtPanel,
    INVENTORY,
    _button,
    _clear,
    _label,
    _slot_border,
    _slot_frame_style,
    item_icon,
    item_icon_html,
    item_pixmap,
    item_tip,
    sprite_pixmap,
)


class InventoryMixin:
    """The inventory page of the dungeon window: slots, items and equipping."""

    # -- inventory
    def _slot(self, item, caption: str, width: int = 96, height: int = 96,
              badge: str = "", empty_art: str = "") -> QFrame:
        """One square of the paper doll: the item's icon in a dark, gold-rimmed frame."""
        slot = QFrame()
        slot.setObjectName("slot")
        slot.setProperty("empty", "false" if item else "true")
        slot.setFixedSize(width, height)
        frame = _slot_frame_style(width, height)
        if frame:
            slot.setStyleSheet(frame)
        box = QVBoxLayout(slot)
        edge = 2 if frame else 4               # the frame's own border already insets the contents
        inset = (_slot_border(width) + 6) if frame else 4   # keep pictures clear of the frame
        box.setContentsMargins(*((edge, edge, edge, edge) if frame else (4, 4, 4, 4)))
        box.setSpacing(0)
        text_room = 34 if (width >= 90 and not item and caption.strip()) else 0 if item else 16   # name takes up to two lines
        art = item_pixmap(item, max(24, min(width - 2 * inset, height - 2 * inset - text_room))) if item else None
        icon = _label("" if item and (item.slot == COMPANION or art) else (item_icon(item) if item else ""),
                      "slot_icon")
        if art:
            icon.setPixmap(art)
        elif not item and empty_art and ui_file(empty_art):      # faint silhouette of what goes here
            room = max(24, min(width - 2 * inset, height - 2 * inset - text_room))
            icon.setPixmap(QPixmap(str(ui_file(empty_art))).scaled(
                room, room, Qt.AspectRatioMode.KeepAspectRatio, Qt.TransformationMode.SmoothTransformation))
        elif item and item.slot == COMPANION:
            icon.setPixmap(sprite_pixmap(item.key, 2))
        icon.setAlignment(Qt.AlignmentFlag.AlignCenter)
        box.addWidget(icon, 1)
        text = "" if item else caption.strip("· ")      # items show no name; the tooltip has it
        if text:                                    # an empty belt cell has no text, not even a dot
            name = _label(text, "slot_empty", wrap=True)
            name.setAlignment(Qt.AlignmentFlag.AlignCenter)
            box.addWidget(name)
        if item and badge.strip():                  # the amount, overlapping the picture's bottom-right corner
            count = QLabel(badge.strip().lstrip("×x"), slot)
            count.setObjectName("slot_count")
            count.setAlignment(Qt.AlignmentFlag.AlignCenter)
            count.adjustSize()
            count.setFixedSize(max(22, count.width() + 8), 20)
            count.move(width - count.width() - 3, height - count.height() - 3)
            count.raise_()
        if item:
            slot.setToolTip(item_tip(item))
        else:
            slot.setToolTip(caption)
        return slot

    def _build_inventory(self) -> QWidget:
        page, layout = self._page()
        layout.addWidget(_label("Inventory", "title"))
        panel, self.inv_player = self._player_panel()
        layout.addWidget(panel)

        main = QHBoxLayout()
        main.setSpacing(14)
        # left: the hero, drawn with his gear
        hero_box = ArtPanel(ui_file("panel"))
        hero_box.setObjectName("board")
        hero_col = QVBoxLayout(hero_box)
        hero_col.setContentsMargins(44, 40, 44, 40)      # inside the panel's decorated border
        self.inv_hero = QLabel()
        self.inv_hero.setAlignment(Qt.AlignmentFlag.AlignCenter)
        self.inv_hero.setMinimumSize(260, 260)
        hero_col.addStretch(1)
        self.inv_companion = QLabel()                   # the companion stands beside him
        self.inv_companion.setAlignment(Qt.AlignmentFlag.AlignBottom | Qt.AlignmentFlag.AlignHCenter)
        stand = QHBoxLayout()
        stand.addStretch(1)
        stand.addWidget(self.inv_hero)
        stand.addWidget(self.inv_companion, 0, Qt.AlignmentFlag.AlignBottom)
        stand.addStretch(1)
        hero_col.addLayout(stand)                       # the hero in the middle of the frame
        hero_col.addStretch(1)
        self.inv_name = _label(name="hero_name", wrap=True)
        self.inv_name.setAlignment(Qt.AlignmentFlag.AlignCenter)
        hero_col.addWidget(self.inv_name)
        self.inv_stats = _label(name="hero_info", wrap=True)
        self.inv_stats.setTextFormat(Qt.TextFormat.RichText)
        self.inv_stats.setAlignment(Qt.AlignmentFlag.AlignCenter)
        hero_col.addWidget(self.inv_stats)
        hero_col.addSpacing(60)                         # lift the text off the bottom border
        main.addWidget(hero_box, 2)
        # right: the Path of Exile style doll
        board = ArtPanel(ui_file("panel"))
        board.setObjectName("board")
        self.inv_grid = QGridLayout(board)
        self.inv_grid.setContentsMargins(40, 40, 40, 56)   # inside the panel's decorated border
        self.inv_grid.setSpacing(8)
        main.addWidget(board, 3)
        layout.addLayout(main)

        scroll = QScrollArea()
        scroll.setWidgetResizable(True)
        body = QWidget()
        self.inv_layout = QVBoxLayout(body)
        self.inv_layout.setContentsMargins(0, 0, 8, 0)
        self.inv_layout.setSpacing(6)
        scroll.setWidget(body)
        layout.addWidget(scroll, 1)
        buttons = QHBoxLayout()
        buttons.addWidget(_button("Back to map", self._show_map, primary=True))
        buttons.addWidget(_button("Shop", self._open_shop))
        buttons.addStretch()
        layout.addLayout(buttons)
        return page

    def _show_inventory(self) -> None:
        self.clock.stop()
        gm = self.gm
        p = gm.player
        self._refresh_player(self.inv_player)
        inv = gm.inventory
        worn = {slot: ITEMS[k] for slot, k in inv.equipped.items()}

        # Paper doll (Path of Exile style): weapon | companion over armor | charm, then the belt.
        _clear(self.inv_grid)
        self.inv_hero.setPixmap(self._hero_pixmap(9))
        pet = inv.equipped.get(COMPANION)
        pet_pixmap = sprite_pixmap(pet, 5) if pet else None
        self.inv_companion.setPixmap(pet_pixmap if pet_pixmap else QPixmap())
        self.inv_companion.setVisible(bool(pet_pixmap))
        middle = Qt.AlignmentFlag.AlignCenter
        self.inv_grid.setColumnStretch(0, 1)             # outer columns soak up the spare room,
        self.inv_grid.setColumnStretch(4, 1)             # so the slots stay close together
        self.inv_grid.setHorizontalSpacing(10)
        self.inv_grid.setVerticalSpacing(0)
        # weapon and armour are the same height and side by side; charm over companion beside them
        self.inv_grid.addWidget(self._slot(worn.get(WEAPON), "Weapon", 120, 240, empty_art="empty_weapon"), 0, 1, 2, 1, middle)
        self.inv_grid.addWidget(self._slot(worn.get(ARMOR), "Armor", 120, 240, empty_art="empty_armor"), 0, 2, 2, 1, middle)
        self.inv_grid.addWidget(self._slot(worn.get(CHARM), "Charm", 120, 120, empty_art="empty_charm"), 0, 3,
                              Qt.AlignmentFlag.AlignHCenter | Qt.AlignmentFlag.AlignBottom)
        self.inv_grid.addWidget(self._slot(worn.get(COMPANION), "Companion", 120, 120, empty_art="empty_companion"), 1, 3,
                              Qt.AlignmentFlag.AlignHCenter | Qt.AlignmentFlag.AlignTop)
        self.inv_grid.setRowMinimumHeight(2, 14)         # a little air above the belt
        bag = [(ITEMS[k], n) for k, n in inv.counts.items()]
        total = max(8, -(-len(bag) // 4) * 4)
        belt_box = QWidget()
        belt_box.setObjectName("belt")
        belt = QGridLayout(belt_box)
        belt.setContentsMargins(0, 0, 0, 0)
        belt.setSpacing(6)
        for n_slot in range(total):
            if n_slot < len(bag):
                item, n = bag[n_slot]
                belt.addWidget(self._slot(item, "", 84, 84, f" ×{n}"), n_slot // 4, n_slot % 4)
            else:
                belt.addWidget(self._slot(None, "·", 84, 84), n_slot // 4, n_slot % 4)
        rows = total // 4
        belt_box.setFixedSize(4 * 84 + 3 * 6, rows * 84 + (rows - 1) * 6)   # known size from the start
        self.inv_grid.addWidget(belt_box, 3, 0, 1, 5, Qt.AlignmentFlag.AlignHCenter)

        t = inv.totals()
        self.inv_name.setText(escape(p.name))
        lines = [f"Level {p.level}  ·  Attack {p.attack_power}  ·  Max HP {p.max_hp}  ·  Armor {p.gear_reduction}"]
        extras = []
        if t.xp_pct:
            extras.append(f"+{t.xp_pct}% XP")
        if t.coin_pct:
            extras.append(f"+{t.coin_pct}% coins")
        if t.time:
            extras.append(f"+{t.time}s per timed question")
        if t.dodge_pct:
            extras.append(f"{t.dodge_pct}% dodge")
        if t.heal_on_correct:
            extras.append(f"heal {t.heal_on_correct} HP per correct answer")
        if t.bonus_damage:
            extras.append(f"+{t.bonus_damage} damage")
        if t.phoenix:
            extras.append("phoenix revival")
        if t.start_ward:
            extras.append("starts fights with a ward")
        if extras:
            lines.append("Bonuses: " + ", ".join(extras))
        lines.append(f"Companion: {escape(t.companion)}" if t.companion else "Companion: none")
        self.inv_stats.setText("<br>".join(lines))

        _clear(self.inv_layout)
        spare = [ITEMS[k] for k in sorted(inv.owned) if not inv.is_equipped(k)]
        self.inv_layout.addWidget(_label("In your stash (not equipped)", "section"))
        if not spare:
            self.inv_layout.addWidget(_label("Nothing else. Buy or find more gear!", "caption"))
        for item in spare:
            row = QHBoxLayout()
            label = _label(f"{item_icon_html(item, 28) or item_icon(item) + ' '}<b>{escape(item.name)}</b> — {escape(item.description)}",
                           wrap=True)
            label.setTextFormat(Qt.TextFormat.RichText)
            row.addWidget(label, 1)
            row.addWidget(_button("Equip", lambda _=False, k=item.key: self._equip_inventory(k)))
            holder = QWidget()
            holder.setLayout(row)
            self.inv_layout.addWidget(holder)
        self.inv_layout.addStretch()
        self.stack.setCurrentIndex(INVENTORY)
        self._relayout(self.stack.widget(INVENTORY))
        QTimer.singleShot(0, lambda: self._relayout(self.stack.widget(INVENTORY)))

    def _relayout(self, page) -> None:
        """Make Qt lay the page out now: a page filled while hidden is otherwise laid out
        with stale sizes until the window is moved or resized."""
        for layout in (self.inv_grid, self.inv_layout, page.layout()):
            if layout is not None:
                layout.invalidate()
                layout.activate()
        page.updateGeometry()
        page.adjustSize()

    def _equip_inventory(self, key: str) -> None:
        self.gm.equip(key)
        self._show_inventory()
