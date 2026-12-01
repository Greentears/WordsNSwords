# Changelog

Version `x.y.z`, kept in the `VERSION` file (the only place to change it). It shows in the PC window title and under
**More → About** on the phone.

- **x** (major): a change that rebuilds the game or breaks old saves.
- **y** (big): a new feature or content (a mode, dungeons, a screen).
- **z** (small): fixes, balance, wording, pictures.

Raise the number with every change and add a line here.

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
