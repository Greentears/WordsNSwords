# Studying: cards, quizzes, lists and grammar

How the learning side of the phone app works. Written from `web/src/core/deck.ts`, `quiz.ts`, `answer.ts`, `grammar.ts`, `sentences.ts`,
`wordlists.ts`, `core/tables.ts` and the screens in `web/src/ui/`. The dungeon has its own guide (`DUNGEON.md`).

## 1. The five tabs

| Tab | What it does |
|---|---|
| **Study** | flip cards; categories, shuffle, word lists, tools (alphabet tables, "All words", direction switch) |
| **Review** | four kinds of practice: **Type**, **Blank**, **Sentences**, **Grammar** |
| **Dungeon** | the game (opens at 20 words) |
| **Search** | find cards |
| **More** | settings, profile, backup, help, friends, updates |

## 2. A card and its levels

A card has: the word (learned language), its translation, an example sentence with translation, a **level**, a **fails** counter and extras
(word lists, who sent it). Levels:

| Level | Name | Meaning |
|---|---|---|
| new (`null`) | new | never studied |
| 0 | To verify | marked "don't know" |
| 1 | Learning | |
| 2 | Almost there | |
| 3 | Known | |
| 4 | Archived | out of the way: not studied, not asked in the dungeon; only a Known card can be archived |

The learner moves a card between levels himself while studying (the level buttons shown under a flipped card, `FlashcardDeck.mark`; swiping only goes to the next or previous card). **Nothing moves cards automatically**,
and quizzes and the dungeon do not change levels; a wrong answer in a quiz raises the card's `fails` counter, which feeds the **Failed** category
(it shows only when some card has failed) and "Clear all failed marks" in More.

## 3. Study categories

The chips on the Study screen are: **All, To verify, Learning, Almost there, Known, New, Archived, Failed, My lists**. The ⇅ button opens a sheet where the learner
reorders them (the order is stored in the settings; "My lists" stays last by default and the app never opens on it). The card order inside a category is
kept when it was shuffled (`savedOrders`). "Shuffle when opening" (More → Study) shuffles the first category each time the app starts.
The direction (learned→spoken or reverse) is a toggle on the Study screen and in More.

## 4. Review

### 4.1 Type
A word is shown, the learner types the other side. Setup: which levels (default To verify + Learning + Almost there), how many cards (or all), or the **smart mix**,
and whether accents may be ignored. Smart mix = a weighted sample of the learning levels: **Almost there 45, Learning 35, To verify 20** (`MIX_WEIGHTS`, largest-remainder
allocation; if a level has too few cards the others fill in).

### 4.2 Blank (cloze)
A sentence of the card (or an extra example) with the word replaced by `_____`; the meaning is shown next to it. Only cards whose sentence contains the word
in some form can be used (`clozeAllowed`); the form tables help to find inflected forms.

### 4.3 Sentences
Practice with whole sentences from `sentences.json`. Sentences made of words you are still learning come first (`sentenceWeight`). An **autoplay** mode reads each sentence aloud,
pauses 1.5 s, shows and reads the translation, pauses 2.5 s and goes on, hands-free.

### 4.4 Grammar
Fill-in-the-blank on **verbs, nouns, adjectives** made from the deck's own tables (`verbs.json`, `nouns.json`, `adjectives.json`): tenses, cases, imperatives, adjective forms
(depends on the language, see section 6).

### 4.5 Test me on a list
On a word list (More / Study → My lists) "Test me" runs a typed quiz of every card of the list. The last result (right, asked, time) is saved per list.

## 5. How an answer is checked (`core/answer.ts`)

* The expected answer may contain alternatives separated by ` / ` and optional parts in brackets; each alternative, with and without the bracket text, is accepted. A leading "to " is optional for English verbs.
* Comparison is on a normalised text (case, spaces, punctuation). If the answer is right **only after removing accents** it counts as right but is shown as "not exact" with the correct spelling (this can be switched off per quiz).
* **Japanese** (`core/japanese.ts`): kana, kanji or romaji are accepted. **Korean** (`core/korean.ts`): Hangul (spaces and punctuation ignored) or romanization.
* The dungeon and the grammar quiz use the same checking.

## 6. Languages and grammar tables

Deck id = `<learned>-<spoken>`. Grammar tables exist when the learned language is **Polish, French, Latvian, Dutch, Japanese or Korean**; others have cards, examples and sentences only.

| Language | Tables |
|---|---|
| Polish | verbs (present, past with genders, imperative), nouns (7 cases, singular and plural), adjectives (m/f/n/plural) |
| French | verbs (present, passé composé, imparfait, futur, conditionnel), nouns, adjectives with agreement |
| Latvian | verbs (present, past, future, imperative), nouns (cases), adjectives |
| Dutch | verbs (present, past, perfect), nouns (de / het), adjectives (basic, +e, comparative, superlative) |
| Japanese | verb forms (polite, negative, polite negative, past, polite past, te-form) and adjective forms, shown with romaji; kana tables in Study |
| Korean | tenses (present, formal, past, future, negative, request) and adjective forms, shown vertically (one person); Hangul tables in Study → "가 ㅎ" |

For Japanese and Korean, "Show romaji / romanization" in More → Study controls the Latin letters under the text.
Voice (the 🔊 button) uses the browser's voices per language (`core/speech.ts`); on Android the device needs the language voice installed.

## 7. Word lists

A learner's own groups of cards ("Test on Friday, unit 5"). The list names are stored **on the card** (`extra.lists`), so they sync and back up like everything else.
A card can be in several lists. Deleting a list only removes the name from the cards. Names are limited to 40 characters. In the dungeon a list becomes the **List Boss**.

## 8. Adding words

| Way | Needs |
|---|---|
| Random useful words (More → Add words) | nothing: picked from `languages/<deck>/common.json`, skipping words you have or deleted (up to 20 at a time) |
| Paste an AI answer | the learner copies the deck's prompt (`languages/<deck>/prompt.txt`), pastes it in an AI chat, pastes the answer back; the app **checks and merges** it (`core/newwords.ts`, same rules as the PC code) |
| Import a backup / a `words.json` | a file |
| Friend's challenge | a friend sends one word (see `DATA.md`) |

The built-in AI features (decks, words, translations) are written but **switched off** (`web/src/features.ts`).

## 9. Reporting a mistake

Card menu → report: a small document goes to the `reports` collection (create-only; the owner reads it in the Firebase console). A report that could not be sent waits on the phone and is retried.
Texts are AI-made and not checked by native speakers: the app says so in More → About.

## 10. Other settings worth knowing

Theme (system, light, dark and several decorated ones), menu language (English, Polish, Lithuanian, French are shipped; the translations were not checked by native speakers),
"Show extra sentences", "Show grammar tables", level (CEFR, decides the starter list), and Profile → backup/restore, statistics, resets.
