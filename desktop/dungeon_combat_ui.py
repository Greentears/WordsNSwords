from __future__ import annotations

import language
from html import escape
from PySide6.QtCore import Qt, QTimer
from PySide6.QtGui import QPixmap
from PySide6.QtWidgets import QFrame, QHBoxLayout, QLabel, QLineEdit, QPushButton, QVBoxLayout, QWidget
from dungeon.battle import ACTIVE, DEFEAT, VICTORY, AnswerResult
from dungeon.items import ARMOR, COMPANION, ITEMS, WEAPON
from dungeon_widgets import (
    BAD,
    COMBAT,
    GOOD,
    NEUTRAL,
    _bar,
    _button,
    _clear,
    _label,
    _set_bar,
    hero_pixmap,
    item_tip,
    sprite_pixmap,
)


class CombatMixin:
    """The fight page of the dungeon window: question, timer, items and the result of each answer."""

    # -- combat
    def _build_combat(self) -> QWidget:
        page, layout = self._page()
        panel, self.fight_player = self._player_panel()
        layout.addWidget(panel)

        arena = QFrame()
        arena.setObjectName("arena")
        arena_row = QHBoxLayout(arena)
        arena_row.setContentsMargins(20, 10, 20, 10)
        self.hero_sprite = QLabel()
        self.hero_sprite.setPixmap(self._hero_pixmap(7))
        self.hero_sprite.setAlignment(Qt.AlignmentFlag.AlignCenter)
        self.monster_sprite = QLabel()
        self.monster_sprite.setAlignment(Qt.AlignmentFlag.AlignCenter)
        self.monster_name = _label(name="name")
        self.monster_name.setAlignment(Qt.AlignmentFlag.AlignCenter)
        self.monster_abilities = _label(name="ability", wrap=True)
        self.monster_abilities.setAlignment(Qt.AlignmentFlag.AlignCenter)
        self.monster_hp = _bar("enemyhp")
        monster_col = QVBoxLayout()
        monster_col.addWidget(self.monster_name)
        monster_col.addWidget(self.monster_sprite)
        monster_col.addWidget(self.monster_hp)
        monster_col.addWidget(self.monster_abilities)
        self.companion_icon = _label(name="companion_icon")
        self.companion_icon.setAlignment(Qt.AlignmentFlag.AlignCenter)
        self.companion_label = _label(name="ability")
        self.companion_label.setAlignment(Qt.AlignmentFlag.AlignCenter)
        self.hero_name = _label(name="name")
        self.hero_name.setAlignment(Qt.AlignmentFlag.AlignCenter)
        self.hero_hp = _bar("hp")
        hero_col = QVBoxLayout()     # same layout as the monster's: name, picture, health bar
        hero_col.addWidget(self.hero_name)
        stand = QHBoxLayout()        # the companion stands next to the hero, not below him
        stand.addStretch(1)
        bottom = Qt.AlignmentFlag.AlignBottom          # both stand on the same line, whatever their heights
        stand.addWidget(self.hero_sprite, 0, bottom)
        pet_box = QWidget()
        pet_box.setObjectName("belt")                   # transparent, like the other holders
        pet_col = QVBoxLayout(pet_box)
        pet_col.setContentsMargins(0, 0, 0, 0)
        pet_col.setSpacing(2)
        pet_col.addWidget(self.companion_label)         # the name above, so the picture stands level with his feet
        pet_col.addWidget(self.companion_icon)
        self.pet_box = pet_box
        stand.addWidget(pet_box, 0, bottom)
        stand.addStretch(1)
        hero_col.addLayout(stand)
        hero_col.addWidget(self.hero_hp)
        arena_row.addLayout(hero_col, 1)
        arena_row.addWidget(_label("VS", "title"))
        arena_row.addLayout(monster_col, 1)
        layout.addWidget(arena)

        self.fight_feedback = _label(name="feedback", wrap=True)
        layout.addWidget(self.fight_feedback)
        caption_row = QHBoxLayout()
        self.prompt_caption = _label(name="caption")
        self.timer_label = _label(name="timer")
        caption_row.addWidget(self.prompt_caption)
        caption_row.addStretch()
        caption_row.addWidget(self.timer_label)
        layout.addLayout(caption_row)
        self.prompt = _label(name="prompt", wrap=True)
        layout.addWidget(self.prompt)
        self.hint_label = _label(name="hint", wrap=True)
        self.hint_label.setTextFormat(Qt.TextFormat.RichText)
        self.hint_label.hide()
        layout.addWidget(self.hint_label)

        self.answer_edit = QLineEdit()
        self.answer_edit.returnPressed.connect(self._submit)
        layout.addWidget(self.answer_edit)

        buttons = QHBoxLayout()
        self.submit_button = _button("Attack", self._submit, primary=True)
        self.skip_button = _button("Skip", self._skip)
        buttons.addWidget(self.submit_button)
        buttons.addWidget(self.skip_button)
        buttons.addStretch()
        buttons.addWidget(_button("Back to map", self._leave_fight))
        layout.addLayout(buttons)

        self.item_row = QHBoxLayout()
        layout.addLayout(self.item_row)
        return page

    def _hero_pixmap(self, scale: int) -> QPixmap:
        """The hero as he looks with the weapon and armor he currently wears."""
        worn = self.gm.inventory.equipped
        return hero_pixmap(scale, self.hero_gender, bool(worn.get(WEAPON)), bool(worn.get(ARMOR)))

    def _start_fight(self) -> None:
        self.hero_sprite.setPixmap(self._hero_pixmap(7))
        spec = self.gm.battle.monster.spec
        self.monster_sprite.setPixmap(sprite_pixmap(spec.key, 6))
        self.monster_name.setText(spec.name + ("  (boss)" if spec.boss else ""))
        self.monster_abilities.setText(" · ".join(spec.abilities_for(language.name())))
        companion = self.gm.inventory.equipped.get(COMPANION)
        if companion:
            self.companion_icon.setPixmap(sprite_pixmap(companion, 4))
        self.companion_icon.setVisible(bool(companion))
        self.pet_box.setVisible(bool(companion))
        self.companion_label.setText(ITEMS[companion].name if companion else "")
        self.fight_feedback.setText(f"A {spec.name} blocks your way!")
        self.fight_feedback.setStyleSheet(f"color: {NEUTRAL};")
        self._refresh_fight()
        self.stack.setCurrentIndex(COMBAT)
        self._ask()

    def _refresh_fight(self) -> None:
        battle = self.gm.battle
        self._refresh_player(self.fight_player)
        p = self.gm.player
        self.hero_name.setText(f"{p.name}  Lv {p.level}")
        _set_bar(self.hero_hp, p.hp, p.max_hp)
        _set_bar(self.monster_hp, battle.monster.hp, battle.monster.max_hp)
        self._refresh_items()

    def _refresh_items(self) -> None:
        _clear(self.item_row)
        carried = self.gm.usable_items()
        if carried:
            self.item_row.addWidget(_label("Items:", "caption"))
        for item, count in carried:
            button = QPushButton(f"{item.name} ×{count}")
            button.setObjectName("item")
            button.setToolTip(item_tip(item))
            button.clicked.connect(lambda _=False, k=item.key: self._use_item(k))
            self.item_row.addWidget(button)
        self.item_row.addStretch()

    def _ask(self) -> None:
        question = self.gm.next_question()
        if question is None:
            self.clock.stop()
            self._message("No words to ask", "No usable cards are left in the deck.", None,
                          button="Back to the map")
            return
        lang = language.name() if question.reverse else language.translation()
        if question.is_cloze:
            self.prompt_caption.setText(f"Fill in the blank (meaning of the missing word: {question.gloss})")
            self.answer_edit.setPlaceholderText(f"Type the missing {language.name()} word and press Enter")
            self.prompt.setStyleSheet("font-size: 22px;")
        else:
            self.prompt_caption.setText(f"Translate into {lang}:")
            self.answer_edit.setPlaceholderText(f"Type the {lang} translation and press Enter")
            self.prompt.setStyleSheet("")
        self.prompt.setText(question.prompt)
        self.hint_label.hide()
        self.answer_edit.clear()
        if question.time_limit:
            self.remaining = question.time_limit
            self._show_time()
            self.clock.start()
        else:
            self.clock.stop()
            self.timer_label.setText("")
        if question.show_first:  # Scholar's Monocle
            self._show_hint(self.gm.battle.hint_text())
        self.answer_edit.setFocus()

    def _show_time(self) -> None:
        self.timer_label.setText(f"⏳ {self.remaining}s")

    def _tick(self) -> None:
        battle = self.gm.battle
        if battle is None or battle.state != ACTIVE or battle.question is None:
            self.clock.stop()
            return
        self.remaining -= 1
        self._show_time()
        if self.remaining <= 0:
            self.clock.stop()
            self._apply(self.gm.timeout())

    def _submit(self) -> None:
        text = self.answer_edit.text().strip()
        if not text or self.gm.battle is None or self.gm.battle.state != ACTIVE:
            return  # an empty Enter is ignored; use Skip to give up
        self._apply(self.gm.answer(text))

    def _skip(self) -> None:
        if self.gm.battle is not None and self.gm.battle.state == ACTIVE:
            self._apply(self.gm.skip())

    def _show_hint(self, text: str) -> None:
        self.hint_label.setText("💡 " + escape(text).replace("\n", "<br>"))
        self.hint_label.show()

    def _use_item(self, key: str) -> None:
        result = self.gm.use_item(key)
        self.fight_feedback.setText(result.message)
        self.fight_feedback.setStyleSheet(f"color: {GOOD if result.ok else BAD};")
        if not result.ok:
            return
        if result.hint:
            self._show_hint(result.hint)
        self._refresh_fight()
        if result.result is not None:      # Passage Scroll: on to the next word
            self._ask()
        elif result.state == VICTORY:
            self.clock.stop()
            self._show_outcome(self.gm.outcome, lead=result.message)
            return
        self.answer_edit.setFocus()

    def _apply(self, result: AnswerResult) -> None:
        self.clock.stop()
        self.fight_feedback.setText(result.message)
        self.fight_feedback.setStyleSheet(f"color: {GOOD if result.correct else BAD};")
        self._refresh_fight()
        self._flash(self.monster_sprite if result.correct else self.hero_sprite)
        if result.state == VICTORY:
            self._show_outcome(self.gm.outcome, lead=result.message)
        elif result.state == DEFEAT:
            self._defeat(result.message)
        else:
            self._ask()

    def _flash(self, sprite: QLabel) -> None:
        sprite.setStyleSheet("background: #7a2530; border-radius: 6px;")
        QTimer.singleShot(180, lambda: sprite.setStyleSheet(""))

    def _leave_fight(self) -> None:
        self.clock.stop()
        self.gm.leave()
        self._show_map()
