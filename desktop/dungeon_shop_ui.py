from __future__ import annotations

from html import escape
from PySide6.QtCore import Qt, QTimer
from PySide6.QtWidgets import QFrame, QHBoxLayout, QMessageBox, QPushButton, QScrollArea, QVBoxLayout, QWidget
from dungeon import config
from dungeon.items import ARMOR, CHARM, COMPANION, ITEMS, WEAPON
from dungeon_widgets import SHOP, _button, _clear, _label, item_icon_html


class ShopMixin:
    """The shop page of the dungeon window: buy, sell and equip."""

    # -- shop
    def _build_shop(self) -> QWidget:
        page, layout = self._page()
        header = QHBoxLayout()
        header.addWidget(_label("Shop", "title"))
        header.addStretch()
        self.shop_coins = _label(name="name")
        header.addWidget(self.shop_coins)
        layout.addLayout(header)
        tabs = QHBoxLayout()
        self.buy_tab = QPushButton("Buy")
        self.sell_tab = QPushButton("Sell")
        for tab, mode in ((self.buy_tab, "buy"), (self.sell_tab, "sell")):
            tab.setObjectName("dungeon")
            tab.setCheckable(True)
            tab.clicked.connect(lambda _=False, m=mode: self._set_shop_mode(m))
            tabs.addWidget(tab)
        tabs.addStretch()
        layout.addLayout(tabs)
        self.shop_note = _label(name="subtitle", wrap=True)
        layout.addWidget(self.shop_note)

        self.shop_scroll = QScrollArea()
        self.shop_scroll.setWidgetResizable(True)
        body = QWidget()
        self.shop_layout = QVBoxLayout(body)
        self.shop_layout.setContentsMargins(0, 0, 8, 0)
        self.shop_layout.setSpacing(6)
        self.shop_scroll.setWidget(body)
        layout.addWidget(self.shop_scroll, 1)
        layout.addWidget(_button("Back to map", self._show_map, primary=True))
        return page

    def _open_stats(self) -> None:
        from stats_ui import StatsDialog
        StatsDialog(self.gm, self).exec()
        self._show_map()

    def _open_shop(self) -> None:
        self.shop_mode = "buy"
        self._show_shop()

    def _set_shop_mode(self, mode: str) -> None:
        self.shop_mode = mode
        self._show_shop()

    def _show_shop(self, note: str = "") -> None:
        self.clock.stop()
        keep = self.shop_scroll.verticalScrollBar().value()
        selling = self.shop_mode == "sell"
        self.buy_tab.setChecked(not selling)
        self.sell_tab.setChecked(selling)
        default = (f"Sell your things for {round(config.SELL_FRACTION * 100)}% of their price."
                   if selling else "Items are used during fights. Equipment is permanent.")
        self.shop_note.setText(note if isinstance(note, str) and note else default)
        self.shop_coins.setText(f"🪙 {self.gm.player.coins}   ·   Lv {self.gm.player.level}")
        _clear(self.shop_layout)
        if selling:
            self._fill_sell_tab()
            return
        entries = self.gm.shop()
        sections = (
            ("One-time items", lambda e: not e.item.is_equipment),
            ("Weapons", lambda e: e.item.slot == WEAPON),
            ("Armor", lambda e: e.item.slot == ARMOR),
            ("Charms", lambda e: e.item.slot == CHARM),
            ("Companions (one at a time)", lambda e: e.item.slot == COMPANION),
        )
        for title, pick in sections:
            self.shop_layout.addWidget(_label(title, "section"))
            for entry in entries:
                if pick(entry):
                    self.shop_layout.addWidget(self._shop_row(entry))
        self.shop_layout.addStretch()
        self.stack.setCurrentIndex(SHOP)
        QTimer.singleShot(0, lambda: self.shop_scroll.verticalScrollBar().setValue(keep))

    def _shop_row(self, entry) -> QFrame:
        item = entry.item
        row = QFrame()
        row.setObjectName("shoprow")
        layout = QHBoxLayout(row)
        layout.setContentsMargins(10, 6, 10, 6)
        extra = f"  ·  you have {entry.count}" if entry.count else ""
        price = (f"<span style='color:#f2c14e'>{item.price} coins</span>  ·  level {item.level}"
                 if item.shop else "<span style='color:#f2c14e'>Tower trophy</span>")
        icon = item_icon_html(item)
        text = _label(f"<b>{icon}{escape(item.name)}</b> — {escape(item.description)}<br>"
                      f"{price}{extra}", wrap=True)
        text.setTextFormat(Qt.TextFormat.RichText)
        layout.addWidget(text, 1)
        if entry.owned:
            if entry.equipped:
                button = QPushButton("Equipped")
                button.setEnabled(False)
            else:
                button = _button("Equip", lambda _=False, k=item.key: self._equip(k))
        elif entry.problem:
            button = QPushButton(entry.problem)
            button.setEnabled(False)
        else:
            button = _button("Buy", lambda _=False, k=item.key: self._buy(k), primary=True)
        button.setMinimumWidth(140)
        layout.addWidget(button)
        return row

    def _fill_sell_tab(self) -> None:
        entries = self.gm.sellable()
        if not entries:
            self.shop_layout.addWidget(_label("You have nothing to sell.", "caption"))
        for entry in entries:
            item = entry.item
            row = QFrame()
            row.setObjectName("shoprow")
            layout = QHBoxLayout(row)
            layout.setContentsMargins(10, 6, 10, 6)
            icon = item_icon_html(item)
            extra = (f"  ·  you have {entry.count}" if not item.is_equipment
                     else "  ·  equipped" if entry.equipped else "")
            text = _label(f"<b>{icon}{escape(item.name)}</b> — {escape(item.description)}<br>"
                          f"<span style='color:#f2c14e'>Sells for {entry.value} coins</span>{extra}",
                          wrap=True)
            text.setTextFormat(Qt.TextFormat.RichText)
            layout.addWidget(text, 1)
            button = _button(f"Sell for {entry.value}", lambda _=False, k=item.key: self._sell(k))
            button.setMinimumWidth(140)
            layout.addWidget(button)
            self.shop_layout.addWidget(row)
        self.shop_layout.addStretch()
        self.stack.setCurrentIndex(SHOP)

    def _sell(self, key: str) -> None:
        item = ITEMS[key]
        if item.is_equipment and self.gm.inventory.is_equipped(key) or item.price >= 1000:
            answer = QMessageBox.question(
                self, "Sell", f"Sell {item.name} for {self.gm.inventory.sell_value(item)} coins?")
            if answer != QMessageBox.StandardButton.Yes:
                return
        try:
            note = self.gm.sell(key)
        except ValueError as exc:
            note = str(exc)
        self._show_shop(note)

    def _buy(self, key: str) -> None:
        try:
            note = self.gm.buy(key)
        except ValueError as exc:
            note = str(exc)
        self._show_shop(note)

    def _equip(self, key: str) -> None:
        self.gm.equip(key)
        self._show_shop(f"Equipped {ITEMS[key].name}.")
