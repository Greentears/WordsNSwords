"""Vocabulary Dungeon window (PySide6). All game rules live in the `dungeon` package;
this file only shows the state of `GameManager` and forwards the player's actions."""
from __future__ import annotations

import language
from html import escape
from version import VERSION
from PySide6.QtCore import Qt, QTimer
from PySide6.QtGui import QColor, QGuiApplication, QLinearGradient, QPainter, QPixmap
from PySide6.QtWidgets import (
    QDialog,
    QFrame,
    QGridLayout,
    QHBoxLayout,
    QLabel,
    QPushButton,
    QStackedWidget,
    QVBoxLayout,
    QWidget,
)
from dungeon import config
from dungeon.items import ITEMS
from dungeon.manager import GameManager, RoomOutcome
from dungeon.models import BOSS, REST, TREASURE
from art import OUTDOOR_DUNGEONS, background_file, scene_file
from dungeon_shop_ui import ShopMixin
from dungeon_inventory_ui import InventoryMixin
from dungeon_combat_ui import CombatMixin
from dungeon_widgets import (
    ArtPanel,
    BAD,
    COMBAT,
    GOOD,
    HeroChoice,
    INVENTORY,
    ITEM_ICONS,
    MAP,
    MESSAGE,
    NEUTRAL,
    SHOP,
    SLOT_ICONS,
    STYLE,
    _PIXMAPS,
    _asset_dir,
    _bar,
    _button,
    _clear,
    _label,
    _set_bar,
    _slot_border,
    _slot_frame_style,
    art_pixmap,
    hero_pixmap,
    item_icon,
    item_icon_html,
    item_pixmap,
    item_tip,
    sprite_pixmap,
)  # noqa: F401  (re-exported: everything that used to live in this module)



class DungeonWindow(ShopMixin, InventoryMixin, CombatMixin, QDialog):
    def paintEvent(self, event) -> None:
        super().paintEvent(event)
        page = self.stack.currentIndex()
        if page not in (MAP, COMBAT, MESSAGE):
            return
        if page == MAP:                      # the dungeon whose page you are looking at, even a locked one
            key = self.dungeon_key
        else:
            dungeon = getattr(self.gm, "dungeon", None)
            if dungeon is None:
                return
            key = self._scene if (self._scene and page == MESSAGE) else dungeon.key
        if key not in self._backdrops:
            path = background_file(key)
            self._backdrops[key] = QPixmap(str(path)) if path else QPixmap()
        picture = self._backdrops[key]
        if picture.isNull():
            return
        painter = QPainter(self)
        scaled = picture.scaled(self.size(), Qt.AspectRatioMode.KeepAspectRatioByExpanding,
                                Qt.TransformationMode.SmoothTransformation)
        painter.drawPixmap((self.width() - scaled.width()) // 2, (self.height() - scaled.height()) // 2, scaled)
        scene = bool(self._scene and page == MESSAGE)
        if scene:           # rest / treasure picture: dark only behind the text at the top, bright below
            fade = QLinearGradient(0, 0, 0, self.height() * 0.6)
            fade.setColorAt(0, QColor(8, 6, 14, 200))
            fade.setColorAt(1, QColor(8, 6, 14, 15))
            painter.fillRect(self.rect(), fade)
        else:
            painter.fillRect(self.rect(), QColor(8, 6, 14, 165))   # dark layer so the text stays readable
        painter.end()

    def __init__(self, deck, save_path, parent=None, hero_name=None, examples_path=None,
                 hero_gender=None):
        super().__init__(parent)
        self.hero_gender = hero_gender
        self.setWindowTitle(f"Vocabulary Dungeon · WordsNSwords v{VERSION}")
        self.setStyleSheet(STYLE)
        screen = QGuiApplication.primaryScreen().availableGeometry()      # roomier, but never bigger than the screen
        self.resize(min(1100, screen.width() - 60), min(960, screen.height() - 80))
        self.setMinimumSize(760, 720)
        self.gm = GameManager(deck, save_path, hero_name=hero_name, examples_path=examples_path)
        self.gm.language = language.name()
        self.dungeon_key = self._default_dungeon()
        self.shop_mode = "buy"
        self.remaining = 0

        self.clock = QTimer(self)
        self.clock.setInterval(1000)
        self.clock.timeout.connect(self._tick)

        self.stack = QStackedWidget()
        self._backdrops: dict[str, QPixmap] = {}
        self._scene: str | None = None        # rest / treasure picture for the room just cleared
        self.stack.addWidget(self._build_map())
        self.stack.addWidget(self._build_combat())
        self.stack.addWidget(self._build_message())
        for index in (MAP, COMBAT, MESSAGE):               # let the dungeon scenery show through
            self.stack.widget(index).setObjectName("pageart")
        self.stack.addWidget(self._build_shop())
        self.stack.addWidget(self._build_inventory())
        self.stack.currentChanged.connect(lambda _index: self.update())
        layout = QVBoxLayout(self)
        layout.setContentsMargins(0, 0, 0, 0)
        layout.addWidget(self.stack)
        self._show_map()

    def _default_dungeon(self) -> str:
        """Resume the dungeon in progress, else the first open one that isn't finished yet."""
        statuses = self.gm.dungeons()
        for pick in (lambda s: s.in_progress and not s.unavailable and s.kind == "story",
                     lambda s: not s.unavailable and not s.completed and s.kind == "story",
                     lambda s: not s.unavailable and s.kind == "story",
                     lambda s: not s.unavailable):
            for s in statuses:
                if pick(s):
                    return s.key
        return statuses[0].key

    # ------------------------------------------------------------------ pages
    def _page(self) -> tuple[QWidget, QVBoxLayout]:
        page = QWidget()
        page.setObjectName("page")
        layout = QVBoxLayout(page)
        layout.setContentsMargins(28, 22, 28, 22)
        layout.setSpacing(12)
        return page, layout

    def _player_panel(self) -> tuple[QFrame, dict[str, QWidget]]:
        panel = QFrame()
        panel.setObjectName("panel")
        row = QHBoxLayout(panel)
        row.setContentsMargins(14, 10, 14, 10)
        widgets: dict[str, QWidget] = {
            "name": _label(name="name"), "hp": _bar("hp"), "xp": _bar("xp"),
            "coins": _label(name="name"),
        }
        row.addWidget(widgets["name"])
        row.addWidget(_label("HP", "caption"))
        row.addWidget(widgets["hp"], 1)
        row.addWidget(_label("XP", "caption"))
        row.addWidget(widgets["xp"], 1)
        row.addWidget(widgets["coins"])
        return panel, widgets

    def _refresh_player(self, widgets: dict[str, QWidget]) -> None:
        p = self.gm.player
        widgets["name"].setText(f"{p.name}  Lv {p.level}")
        _set_bar(widgets["hp"], p.hp, p.max_hp)
        _set_bar(widgets["xp"], p.xp, p.xp_needed)
        widgets["coins"].setText(f"🪙 {p.coins}" + (f"     ✨ {p.stat_points} stat point(s) to spend" if p.stat_points else ""))

    # -- map
    def _build_map(self) -> QWidget:
        page, layout = self._page()
        self.map_title = _label(name="title")
        self.map_desc = _label(name="subtitle", wrap=True)
        self.dungeon_row = QGridLayout()
        layout.addLayout(self.dungeon_row)
        layout.addWidget(self.map_title)
        layout.addWidget(self.map_desc)
        panel, self.map_player = self._player_panel()
        layout.addWidget(panel)
        self.gear_label = _label(name="caption", wrap=True)
        layout.addWidget(self.gear_label)

        self.rooms_box = QFrame()
        self.rooms_box.setObjectName("panel")
        self.rooms_layout = QVBoxLayout(self.rooms_box)
        self.rooms_layout.setContentsMargins(12, 10, 12, 10)
        self.rooms_layout.setSpacing(2)
        layout.addWidget(self.rooms_box, 1)

        self.map_missed = _label(name="missed")
        self.map_stats = _label(name="caption", wrap=True)
        layout.addWidget(self.map_missed)
        layout.addWidget(self.map_stats)

        buttons = QHBoxLayout()
        self.enter_button = _button("Begin", self._enter_dungeon, primary=True)
        buttons.addWidget(self.enter_button)
        buttons.addWidget(_button("Inventory", self._show_inventory))
        self.stats_button = _button("Stats", self._open_stats)
        buttons.addWidget(self.stats_button)
        buttons.addWidget(_button("Shop", self._open_shop))
        buttons.addStretch()
        buttons.addWidget(_button("Leave dungeon", self.reject))
        layout.addLayout(buttons)
        return page

    def _pick_dungeon(self, key: str) -> None:
        self.dungeon_key = key
        self._show_map()
        self.update()

    def _show_map(self) -> None:
        self.clock.stop()
        gm = self.gm
        self.stats_button.setText(f"Stats ({gm.player.stat_points})" if gm.player.stat_points else "Stats")
        statuses = {s.key: s for s in gm.dungeons()}
        status = statuses[self.dungeon_key]
        dungeon = gm.defs[self.dungeon_key]

        _clear(self.dungeon_row)
        for n, st in enumerate(statuses.values()):
            if st.kind == "daily":
                text = f"📅 {st.name}" + ("  ✔" if st.completed else "")
            elif st.unavailable:
                text = f"🔒 {st.name}"
            elif st.endless:
                text = f"{st.name}  (best floor {st.best})"
            else:
                text = st.name + ("  ✔" if st.completed else "")
            button = QPushButton(text)
            button.setObjectName("dungeon")
            button.setCheckable(True)
            button.setChecked(st.key == self.dungeon_key)
            button.clicked.connect(lambda _=False, k=st.key: self._pick_dungeon(k))
            self.dungeon_row.addWidget(button, n // 3, n % 3)

        self.map_title.setText(status.name)
        suffix = f"  (needs level {status.min_level})" if status.min_level > 1 else ""
        self.map_desc.setText(status.description + suffix + (f"\n{status.note}" if status.note else ""))
        self._refresh_player(self.map_player)
        p = gm.player
        bits = [f"Attack {p.attack_power}"]
        if p.gear_reduction:
            bits.append(f"Armor {p.gear_reduction}")
        names = [ITEMS[k].name for k in gm.inventory.equipped.values()]
        bits.append("Equipped: " + (", ".join(names) if names else "nothing"))
        carried = sum(gm.inventory.counts.values())
        bits.append(f"{carried} item{'s' if carried != 1 else ''} in your bag")
        self.gear_label.setText("   ·   ".join(bits))

        _clear(self.rooms_layout)
        if status.endless:
            self._show_tower_floors(dungeon, status)
            finished = False
        else:
            finished = status.room >= status.total_rooms
            for i, room in enumerate(dungeon.rooms):
                self._room_label(i, room, "done" if finished or i < status.room else
                                 "current" if i == status.room else "todo")

        n = gm.missed_count
        self.map_missed.setText(f"Words to practise: {n}" if n else "No missed words. Nice!")
        s = gm.stats
        self.map_stats.setText(
            f"Monsters defeated: {s['monsters_defeated']}   ·   "
            f"Correct: {s['correct_answers']}   Wrong: {s['wrong_answers']}   ·   "
            f"Deaths: {s['deaths']}   ·   Dungeons completed: {s['dungeons_completed']}"
        )
        if status.unavailable:
            self.enter_button.setText(status.unavailable)
        elif status.endless:
            self.enter_button.setText(f"Continue (floor {status.room + 1})" if status.in_progress
                                      else "Climb the tower")
        else:
            self.enter_button.setText(
                "Play again" if finished else "Continue" if status.in_progress else "Begin")
        self.enter_button.setEnabled(not status.unavailable)
        self.stack.setCurrentIndex(MAP)

    def _room_label(self, index: int, room, state: str) -> None:
        icon = {BOSS: "👑", TREASURE: "💰", REST: "🔥"}.get(room.kind, "⚔")
        mark = {"done": "✔", "current": "▶"}.get(state, "·")
        who = f"  ({config.MONSTERS[room.monster].name})" if room.is_fight else ""
        loot = f"  🎁 {ITEMS[room.drop].name}" if room.drop else ""
        title = room.title if room.title.startswith("Floor") else f"Room {index + 1}: {room.title}"
        label = _label(f"{mark}  {icon}  {title}{who}{loot}", "room")
        label.setProperty("state", state)
        self.rooms_layout.addWidget(label)

    def _show_tower_floors(self, dungeon, status) -> None:
        """An endless dungeon: show the floor before, the current one and the next few."""
        first = max(0, status.room - 1)
        for i in range(first, status.room + 6):
            self._room_label(i, dungeon.room(i), "done" if i < status.room else
                             "current" if i == status.room else "todo")
        self.rooms_layout.addWidget(_label(f"Best floor so far: {status.best}", "caption"))

    def _enter_dungeon(self) -> None:
        if not self.gm.has_words:
            self._message("No words to ask",
                          "The deck has no usable cards (archived cards and cards without a "
                          "translation are skipped).", None, button="Back to the map")
            return
        try:
            self.gm.select_dungeon(self.dungeon_key)
        except ValueError:
            return
        self._enter_room()

    def _enter_room(self) -> None:
        outcome = self.gm.enter_room()
        if outcome is not None:  # treasure or rest room, resolved at once
            self._show_outcome(outcome)
            return
        self._start_fight()


    # -- messages (victory, defeat, treasure, rest, completion)
    def _build_message(self) -> QWidget:
        page, layout = self._page()
        layout.addStretch()
        self.msg_sprite = QLabel()
        self.msg_sprite.setAlignment(Qt.AlignmentFlag.AlignCenter)
        self.msg_title = _label(name="title")
        self.msg_title.setAlignment(Qt.AlignmentFlag.AlignCenter)
        self.msg_body = _label(wrap=True)
        self.msg_body.setAlignment(Qt.AlignmentFlag.AlignCenter)
        self.msg_body.setTextFormat(Qt.TextFormat.RichText)
        layout.addWidget(self.msg_sprite)
        layout.addWidget(self.msg_title)
        layout.addWidget(self.msg_body)
        buttons = QHBoxLayout()
        buttons.addStretch()
        self.msg_primary = QPushButton()
        self.msg_primary.setObjectName("primary")
        self.msg_primary.clicked.connect(lambda: self._on_message(0))
        self.msg_secondary = QPushButton()
        self.msg_secondary.clicked.connect(lambda: self._on_message(1))
        buttons.addWidget(self.msg_primary)
        buttons.addWidget(self.msg_secondary)
        buttons.addStretch()
        layout.addLayout(buttons)
        layout.addStretch()
        self._callbacks = [self._show_map, self._show_map]
        return page

    def _message(self, title: str, body: str, sprite: str | None, button: str = "Continue",
                 on_primary=None, secondary: str | None = None, on_secondary=None) -> None:
        self.clock.stop()
        self._scene = None
        if sprite:
            self.msg_sprite.setPixmap(sprite_pixmap(sprite, 8))
            self.msg_sprite.show()
        else:
            self.msg_sprite.hide()
        self.msg_title.setText(title)
        self.msg_body.setText(body)
        self.msg_primary.setText(button)
        self.msg_secondary.setText(secondary or "")
        self.msg_secondary.setVisible(bool(secondary))
        self._callbacks = [on_primary or self._show_map, on_secondary or self._show_map]
        self.stack.setCurrentIndex(MESSAGE)
        self.msg_primary.setFocus()

    def _on_message(self, index: int) -> None:
        self._callbacks[index]()

    @staticmethod
    def _html(lines: list[str]) -> str:
        return "<br>".join(escape(line) for line in lines if line)

    def _failed_lines(self) -> list[str]:
        """After a review fight: every word you failed, with its meaning."""
        if self.gm.dungeon is None or self.gm.dungeon.kind != "review":
            return []
        failed = self.gm.review_failed_words
        if not failed:
            return ["", "No words failed. Perfect review!"]
        return ["", f"Words you failed ({len(failed)}):", *[f"{word} = {meaning}" for word, meaning in failed]]

    def _show_outcome(self, outcome: RoomOutcome, lead: str = "") -> None:
        if outcome.dungeon_completed:
            self._completion(outcome)
            return
        titles = {TREASURE: "Treasure!", REST: "A moment of rest"}
        sprite = {TREASURE: "treasure", REST: "rest"}.get(outcome.kind)
        title = titles.get(outcome.kind, "Victory!")
        scene = None
        if sprite is not None and scene_file(sprite, self.gm.dungeon.key):   # a picture of the place
            scene = f"{sprite}_" + ("outdoor" if self.gm.dungeon.key in OUTDOOR_DUNGEONS else "indoor")
            sprite = None
        elif sprite is None:
            sprite = self.gm.battle.monster.spec.key if self.gm.battle else None
        self._message(title, self._html([lead, *outcome.messages]), sprite,
                      button="Next floor" if self.gm.dungeon.endless else "Next room",
                      on_primary=self._enter_room,
                      secondary="Back to map", on_secondary=self._to_map)
        self._scene = scene
        self.update()

    def _to_map(self) -> None:
        self.gm.leave()
        self._show_map()

    def _defeat(self, lead: str) -> None:
        self._message("Defeated...",
                      self._html([lead, "You wake up at the dungeon entrance, fully healed. "
                                  "The monster has recovered too.", *self._failed_lines()]),
                      "hero", button="Try again", on_primary=self._retry,
                      secondary="Back to map", on_secondary=self._to_map)

    def _retry(self) -> None:
        self.gm.retry()
        self._start_fight()

    def _completion(self, outcome: RoomOutcome) -> None:
        run = outcome.run
        p = self.gm.player
        review = self.gm.dungeon is not None and self.gm.dungeon.kind == "review"   # its reward is already listed once above
        lines = [
            *outcome.messages, "",
            f"Monsters defeated: {run.get('monsters', 0)}",
            *([f"Missed words cleared: {run['cleared']}"] if run.get("cleared") else []),
            f"Correct answers: {run.get('correct', 0)}   Wrong answers: {run.get('wrong', 0)}",
            *([] if review else [f"XP earned: {run.get('xp', 0)}   Coins earned: {run.get('coins', 0)}"]),
            f"You are now level {p.level} with {p.coins} coins.",
            f"Words to practise: {self.gm.missed_count}",
            *self._failed_lines(),
        ]
        sprite = self.gm.battle.monster.spec.key if self.gm.battle else "hero"
        self._message("Dungeon completed!", self._html(lines), sprite, button="Back to map",
                      on_primary=self._to_map, secondary="Visit the shop",
                      on_secondary=self._open_shop)

    # --------------------------------------------------------------- closing
    def reject(self) -> None:
        # Esc during a fight returns to the map instead of closing the window.
        if self.stack.currentIndex() == COMBAT:
            self._leave_fight()
            return
        if self.stack.currentIndex() in (SHOP, INVENTORY):
            self._show_map()
            return
        self.clock.stop()
        self.gm.leave()
        super().reject()

    def closeEvent(self, event) -> None:
        self.clock.stop()
        self.gm.leave()
        super().closeEvent(event)
