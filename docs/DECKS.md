# Decks: the files, and how to add a language

A **deck** is one language pair: the id is `<learned>-<spoken>` (`pl-en` = learn Polish, you speak English; `ko-en` = learn Korean, you speak English).

## 1. What a deck is made of

```
users/_template/<deck>/            the starter deck, level A1 (this is what a new player gets)
    words.json                     the cards
    verbs.json  nouns.json  adjectives.json     grammar tables (only for languages that have them)
    examples.json                  more sentences per card
    sentences.json                 practice sentences made of several cards
    a2/  b1/  b2/                  optional starter lists for higher levels, same file names inside
languages/<deck>/
    prompt.txt                     the AI prompt the app shows in "Add words" (also copied into README by tools/sync_readme_prompts.py)
    common.json                    the bank of very common words for "Add random useful words"
```

Starter decks now (words in the A1 list, extra levels): Korean 177 (A2, B1, B2), Japanese 125 (A2, B1, B2), English→French 60 (A2, B1), Dutch 41 (A2, B1, B2),
English→Polish 38, Polish 32, French 20, Latvian 20. (Recount with a short script if you need exact numbers.)
`users/<name>/<deck>/` folders (for real players) hold the same files but are **not** published on the site (see `DATA.md`).

**Each level list holds only NEW cards**: nothing already in an earlier list (the app merges the lists a player chose, never replaces).

## 2. File formats

* `words.json`: `[{"word", "translation", "sentence", "sentence_translation"}]`. `translation` may hold alternatives separated by ` / `; optional text in brackets is allowed.
  The app adds `level`, `fails` and extras (lists) when it stores a card; old files with `known: true/false` are still read (`true` → Known, `false` → To verify).
* `verbs.json`: `[{"card": "<word of a card>", "verbs": [{"infinitive", ...forms}]}]`; the form fields depend on the language:
  * Polish: `aspect`, `forms` (6 present forms), `past` (5) or `past_all` (8), `imperative`;
  * French / Dutch / Latvian / Japanese / Korean: `tenses: {<tense>: [forms]}` (French and Dutch 6 forms per tense, Japanese and Korean 1).
* `adjectives.json`: `[{"card", "adjectives": [{"lemma", "forms": {...}}]}]`; `forms` is `{m, f, n, pl}` lists of 7 case forms for Polish, `{ms, fs, mp, fp}` strings for French,
  and a map of strings (`present`, `formal`, `past`, `negative`, `modifier`, `adverb`) for Korean, which also has `"type"`.
* `nouns.json`: `[{"card", "nouns": [{"lemma", "gender", "singular", "plural"}]}]`: for Polish `singular` and `plural` are lists of the 7 cases, for French plain strings
  with the article; `[]` where a language has no noun tables (Korean, Japanese).
* `examples.json`: `{ "<card>": [ {"<learned code>": "sentence", "en": "translation"}, ... ] }` — about two more sentences per card (the key of the translation is the spoken language code).
* `sentences.json`: `[{"<learned code>": "...", "<spoken code>": "...", "words": ["<card>", ...]}]`; **every word in `words` must be a card of the same list.**
* The exact shape per language is checked by `core/newwords.ts` (the same check an AI answer must pass). When in doubt, copy the structure of an existing deck of the same family.

## 3. Checklist: adding a new language

1. **Data**
   * `users/_template/<deck>/` with the six files above (use `[]` / `{}` where there are no tables).
   * `languages/<deck>/prompt.txt` (copy the tail of an existing prompt, rewrite the head for the new language), then `python3 tools/sync_readme_prompts.py`.
   * `languages/<deck>/common.json` (at least 40 words; each must pass the AI-answer check).
2. **Language wiring** (search the code for an existing language such as `"ko"` to find every place):
   * `web/src/core/languages.ts`: `DECK_NAMES`, `languageInfo` (name, code, special letters for the answer box), `TRANSLATION_NAMES` if the spoken language is new.
   * `web/src/core/speech.ts`: the voice language tag (`ko: "ko-KR"`).
   * `web/src/repo.ts`: the list of languages with grammar tables, if the deck has tables.
   * `web/src/core/tables.ts`: tenses, labels, a `GrammarSet` and its loaders; `web/src/ui/tables.ts` if the layout differs.
   * `web/src/core/newwords.ts`: `languageOf`, the keys of the language and the table checks.
   * Special scripts (like Japanese and Korean): answer checking in `core/answer.ts`, `dungeon/answers.ts` and `core/grammar.ts`; romanization in `core/romaji.ts`; alphabet tables screen; the "Show romaji" setting.
3. **Tests**: add the deck to the lists in `web/tests/common.test.ts` and `web/tests/prompt.test.ts`; add a test file for any new script logic.
4. **Translations**: new UI texts need `pl.json`, `lt.json`, `fr.json` entries (see `RELEASE.md`).
5. **Release**: version bump, changelog, the checklist of `RELEASE.md`. Then open the app as a new player and choose the deck.

## 4. Adding levels to an existing deck

Create `a2/`, `b1/` or `b2/` inside the starter deck with the six files; the cards must be new (not in A1 or a lower level). The app picks the folders by the player's chosen level
(`starterFolders` in `repo.ts`: A2 → `a2`; B1 → `b1` then `a2`; B2, C1, C2 → `b2`, `b1`, `a2`).

## 5. Quality notes

* The translations, sentences and tables are written by AI and **not verified by native speakers**; the app says so in More → About, and players can report a card.
* The check of an answer verifies the **shape** (counts, fields, cards that match), not the grammar. Skim tables of rare forms before publishing.
* For Korean the conjugations were generated by rules (`ㅂ, ㄷ, 르, ㅅ, ㅡ` irregulars, 하다 verbs) and romanization follows the Revised Romanization as pronounced.
