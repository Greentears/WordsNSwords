"""The online copy in the main window (Qt): sync at start, a little after answering cards, every few minutes, with
File -> "Sync with the online copy now", and a last time when the window closes. The logic is in cloud*.py (tested);
this only runs the network part in a worker thread and applies the result in the main thread."""
from __future__ import annotations

from PySide6.QtCore import QThread, QTimer, Signal
from PySide6.QtWidgets import QApplication, QMessageBox

import cloud
from cloud_state import CloudState, run_sync

SYNC_EVERY_MS = 5 * 60 * 1000       # while the app is open
SYNC_AFTER_ANSWERS_MS = 20 * 1000   # progress is sent a little after the last answer, not on every answer
CLOSE_TIMEOUT = 4                   # seconds per request for the last sync when the window closes


class SyncThread(QThread):
    done = Signal(object)           # cloud.Result, or None when the online copy could not be reached

    def __init__(self, config, doc, snapshot, known, parent=None):
        super().__init__(parent)
        self._args = (config, doc, snapshot, known)

    def run(self):
        self.done.emit(cloud.sync_online(*self._args))


class CloudMixin:
    def _cloud_init(self):
        self.cloud_state: CloudState | None = None
        self.cloud_config = None
        self._cloud_thread = None
        self._cloud_again = False
        self._cloud_manual = False
        self._cloud_started = False
        self._cloud_periodic = QTimer(self)
        self._cloud_periodic.timeout.connect(self.cloud_sync)
        self._cloud_soon = QTimer(self)
        self._cloud_soon.setSingleShot(True)
        self._cloud_soon.timeout.connect(self.cloud_sync)

    def _cloud_attach(self):
        """After every (re)load of the words: connect the progress stamps to the deck."""
        ws = getattr(self, "workspace", None)
        if not ws or not self.deck:
            self.cloud_state = None
            return
        try:
            self.cloud_config = cloud.load_config(ws.root)
            if self.cloud_state is None or self.cloud_state.folder != ws.content_dir:
                self.cloud_state = CloudState(ws.content_dir, ws.slug_name, ws.deck, ws.local_dir / "cloud.json",
                                             stats_path=ws.stats_path, dungeon_path=ws.dungeon_path, hero_path=ws.hero_path)
                self.cloud_state.on_dirty = self._cloud_schedule
            self.cloud_state.attach(self.deck)
        except Exception:                           # the online copy must never keep the words from loading
            self.cloud_state = None
            return
        if self.cloud_config and not self._cloud_started:
            self._cloud_started = True
            self._cloud_periodic.start(SYNC_EVERY_MS)
            QTimer.singleShot(1500, self.cloud_sync)

    def _cloud_soon_after_delete(self):
        """A deleted card goes online a few seconds later (an Undo right after then needs one sync, not two)."""
        if self.cloud_config:
            self._cloud_soon.start(8000)

    def _cloud_schedule(self):
        if self.cloud_config and not self._cloud_soon.isActive():
            self._cloud_soon.start(SYNC_AFTER_ANSWERS_MS)

    def cloud_sync_now(self):
        """File -> Sync with the online copy now."""
        self.cloud_sync(manual=True)

    def cloud_sync(self, manual: bool = False):
        manual = manual is True
        if not self.cloud_state:
            if manual:
                QMessageBox.information(self, "Online copy", "Syncing needs the WordsNSwords folder (users/<name>/…).")
            return
        if not self.cloud_config:
            if manual:
                QMessageBox.information(
                    self, "Online copy",
                    "The online copy is not set up yet. Put the projectId and apiKey of your Firebase project in "
                    "web/public/firebase-config.json (see the README, \"Keep your words online\").")
            return
        if self._cloud_thread is not None:
            self._cloud_again = True
            self._cloud_manual = self._cloud_manual or manual
            return
        self._cloud_manual = manual
        state = self.cloud_state
        thread = SyncThread(self.cloud_config, state.doc, state.snapshot(), state.known(), self)
        thread.done.connect(self._cloud_done)
        thread.finished.connect(self._cloud_thread_finished)
        self._cloud_thread = thread
        thread.start()

    def _cloud_thread_finished(self):
        thread, self._cloud_thread = self._cloud_thread, None
        if thread is not None:
            thread.deleteLater()
        if self._cloud_again:
            self._cloud_again = False
            self.cloud_sync(self._cloud_manual)

    def _cloud_busy(self) -> bool:
        """A quiz / dungeon / dialog is open and uses the deck: wait before changing it."""
        if QApplication.activeModalWidget() is not None:
            return True
        return any(w.isVisible() and w is not self and w.isWindow() and w.windowTitle() for w in QApplication.topLevelWidgets())

    def _cloud_done(self, result):
        if result is None:
            if self._cloud_manual:
                self.statusBar().showMessage("The online copy could not be reached. Your changes stay here and are sent later.", 8000)
            return
        if self._cloud_busy():
            QTimer.singleShot(3000, lambda: self._cloud_done(result))
            return
        state = self.cloud_state
        if state is None:
            return
        report = state.adopt(result)
        if report.files_changed:
            self._load_file(self.json_path)         # also connects the new deck (see _cloud_attach)
        elif report.progress_changed:
            self._update_ui()
        changed = report.files_changed or report.progress_changed
        if changed or self._cloud_manual or not report.saved:
            self.statusBar().showMessage(report.message(), 6000)

    def closeEvent(self, event):
        state = self.cloud_state
        if state is not None and self.cloud_config and (state.dirty or state.pending):
            try:
                run_sync(state, self.cloud_config,
                         lambda method, url, body=None: cloud.default_fetch(method, url, body, timeout=CLOSE_TIMEOUT))
            except Exception:
                pass                                # closing must never fail because of the network
        super().closeEvent(event)
