# Changelog

Version `x.y.z`, kept in the `VERSION` file (the only place to change it). It shows in the PC window title and under
**More → About** on the phone.

- **x** (major): a change that rebuilds the game or breaks old saves.
- **y** (big): a new feature or content (a mode, dungeons, a screen).
- **z** (small): fixes, balance, wording, pictures.

Raise the number with every change and add a line here.

## 1.17.0
- PC: **Card → Edit card…** (Ctrl+E: meaning, example sentence and its translation) and **Card → Delete card…** (asks first). They change the files of `users/<name>/<deck>/` right away (a deleted card goes with its tables, examples and sentences; the last card of a deck can't be deleted) and are sent through the online copy to the phones, like the phone's own edit / delete.

## 1.16.0
- **The PC app uses the online copy too** (same Firebase documents as the phone; port in `desktop/cloud.py`, `cloud_data.py`, `cloud_files.py`, `cloud_state.py`, window glue in `ui_cloud.py`). It syncs on start, ~20 s after answering cards, every 5 minutes, with File → *Sync with the online copy now* and when closing. Words added on a phone are written into `users/<name>/<deck>/` (cards, tables, examples, sentences), cards deleted / edited on a phone are removed / changed in those files, progress is merged both ways (newer change per card). Words added on the PC are sent online. Works only when `web/public/firebase-config.json` is filled in (or `local/firebase-config.json`); otherwise nothing changes.
- The PC and the phone must give the same part ids and merge results: `web/tests/cloud_golden.json` (made by the TypeScript code with `npm run golden:cloud`) is checked by both test suites.

## 1.15.0
- **Online storage in parts.** Before, all words added with AI sat in one document that would fill up after about 400 added words. Now every added answer is its own small document and one list per name names them; a phone downloads only the parts it does not have. Deleted / edited cards are kept in their shortest form. Older data is moved over automatically. **Publish the new `firestore.rules`.**
- **Progress follows the name.** Levels and fails are sent online (the newer change of each card wins) a little after you answer cards, when you leave the app and when it opens, and arrive on your other phone.
- **Site delivers every word.** The 32 words that were only on the PC are now on the phone too (*Update words* adds them, levels are kept); no more special copy when building the site.
- **Cleaner code.** `state.ts` split into `core/languages.ts`, `core/derive.ts`, `core/progress.ts`, `repo.ts`, `sync.ts`; PC `ui.py` and `dungeon_ui.py` split into smaller modules (same behaviour). Tests renamed by feature (`test_dungeon_*`, `study-offline`, `quizzes-settings`).
- **Checks on GitHub.** Before publishing, the workflow now also runs the type check and every browser test.
- Removed: the old pl/en fallback when reading sentence / example files (files all use the deck's own keys), the migration of data from before names existed, `tools/add_words.py` (use Add words in the apps) and an unused tool.

## 1.14.1
- Phone: the backup now holds everything of a name: besides cards, progress, settings, statistics and the dungeon (with the hero), also the **words added with AI (their grammar tables and sentences)** and the **deleted / edited cards**, plus the language of the cards. *Replace everything* restores all of it exactly; the merge options also bring in the added words and the deletions. If the backup is from another language, the added words are left out (the toast says so). Older backups still import as before.

## 1.14.0
- Phone: **Edit card** and **Delete card**. A "⋯" button on the Study card (next to the speaker) and on every Search result opens the menu. Delete asks first ("Its grammar tables and progress go with it"), then shows an **Undo** button for a few seconds. Edit changes the meaning, the example sentence and its translation (the word itself stays).
- Deletions and edits are remembered as a list of changes (`ops`): they are kept on the phone, sent to the online copy next to the added words (new `ops` field, `firestore.rules` updated: publish the new rules), and replayed after every sync and every "Update words", so a deleted card does not come back and an edited meaning is not overwritten. Adding a deleted word again brings it back.

## 1.13.5
- Add-words prompts (French, Polish, Latvian): a new first rule *dictionary form first*: whatever form is typed (conjugated verb, plural, feminine...), the card must be the infinitive / singular / masculine singular, with the meaning of that form, and every verb, noun and adjective card must have its table. Found because a French learner typed "arpentent" and got a card for the conjugated form without any verb table.
- The add-words check (phone and PC) now refuses an answer where a new single-word card means e.g. "they walk around" (a conjugated form) or is a verb ("to ...") without its entry in "verbs", with a message that tells what to ask the AI.

## 1.13.4
- Phone: the *Update words from the repository* button is only shown for a name that has its own word list in the repository. Names that began with a starter deck (and have no folder in `users/`) no longer see a button that could only fail.

## 1.13.3
- The GitHub Pages workflow now runs the Python tests with pytest (it ran only part of them) and the icon test no longer needs an image library.

## 1.13.2
- New app icon (the framed WS tile with the sword) for the phone app (home screen, browser tab, Android round/maskable version) and the PC window. The original image and the cut tile are in `web/tools/`.

## 1.13.1
- The GitHub *Send for review* button, the token box and the pull-request code are removed from the PC app too (and from the README). The Firestore rules now allow reading one document by its exact name only, so nobody can list the names.

## 1.13.0
- Words added on the phone are now kept online in Firebase (Firestore, set up once with `firestore.rules` and `web/public/firebase-config.json`, see README) and follow the name to other devices; no button needed. The GitHub "Send for review" button and the token box are gone from the phone. The PC app is unchanged.

## 1.12.0
- **Latvian grammar** for the starter deck: verbs in present, past and future with the conjugation group and the single 3rd-person form, nouns with the 7 cases and the declension number (1–6), the pronoun es / mēs, and adjectives with the normal and the definite (labais) endings. Shown under the cards, used by the grammar quiz and the sentence quiz, and the Latvian add-words prompt now asks for this format and the add-words check understands it. In the French and Latvian decks the sentences in `examples.json` / `sentences.json` use the language codes as keys (`fr` / `en`, `lv` / `lt`) instead of `pl` / `en`; the old keys are still read and old answers are converted.

## 1.11.0
- New starter deck **Latvian → Lithuanian** (`lv-lt`, 20 beginner words with examples and practice sentences), with its own add-words prompt, Latvian letters and voice. Labels in both apps now follow the deck's language pair instead of Polish/English.

## 1.10.0
- Add words: over 8 words the prompt asks the AI for a text file (`new_words.txt`) instead of a long chat answer, and both apps can load that file ("Load the answer from a text file…") and check it straight away.

## 1.9.1
- Add words: the prompt now asks for the JSON inside one code block (copying a plain chat answer adds backslashes before brackets).
- The pasted answer can have text around it or a code fence; a cut-off answer now gets a clear message instead of a JSON error.

## 1.9.0
- Version number shown in the app (PC title bar, phone About).
- Fix: the add-words prompt is stricter and a pasted answer with curly quotes, escaped brackets or wrong nesting is repaired.

## 1.8.0
- Three new dungeons (Ember Forge, Crystal Caverns, Void Observatory) and the gate: clear a dungeon to unlock the next.
- Balance pass on all dungeon fights and bosses (`tools/simulate_dungeons.py`).

## 1.7.0
- PC fight: the companion stands beside the hero; item hover bubbles; hero art back to full pictures per gear.

## 1.6.0
- Grammar quiz (fill in the ending/tense) for Polish and French; daily challenge.

## 1.5.0
- New-user flow with a language choice; new inventory layout; WordsNSwords name everywhere.
