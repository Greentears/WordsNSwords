# WordsNSwords

Vocabulary flashcards with a small dungeon game, as a PC app and as a phone app, sharing one set of word lists.

```
users/<name>/<deck>/     your cards: words.json, verbs.json, nouns.json, adjectives.json, sentences.json, examples.json
users/_template/<deck>/  the starter deck a new name begins with
desktop/                 the PC app (Python, PySide6)
web/                     the phone app (TypeScript, installable PWA)
tests/fixtures/pl-en/    a frozen copy of a word list, used by the tests of both apps
local/                   your progress on THIS computer (levels, dungeon save). Not in git.
```

* **Names.** Both apps ask for a name on first start. It is your hero's name and picks the folder `users/<name>`
  (lower case, no accents or spaces: "Devoriah" -> `users/devoriah`). A name without a folder can start from the
  starter deck.
* **Decks.** `pl-en` (Polish -> English) and `fr-en` (French -> English). A deck is a folder; a name with several
  decks is asked which language to open (More -> Language to switch).
* **Progress stays local.** Levels, fail counts, statistics and the dungeon save (each deck has its own hero) live
  on each device. To move them between phone and PC: *More -> Export backup* on one, then
  *More -> Import* (phone) or *File -> Import backup* (PC) on the other. The two use the same file format.
* **Words come from the repository.** Edit `users/<name>/pl-en/words.json`, commit, push. The phone shows the new
  version after the next publish: *More -> Update words from the repository*; levels are kept.

## Keep your words online (Firebase)

What you do on a phone or on the PC is saved there and, once this is set up, also online, so it follows the name to every
device: **words added with AI** (with their tables and sentences), **deleted and edited cards**, and **progress** (levels
and fails; when two devices disagree, the newer change of each card wins). Nothing to press: it happens by itself when
the app opens, a little after you answer cards, when you leave the app and after adding words, and it waits for a
connection when offline. Until it is set up, everything simply stays on the device.

1. Go to <https://console.firebase.google.com>, **Add project** (no Analytics needed).
2. **Build -> Firestore Database -> Create database** (production mode, any region).
3. **Rules** tab: paste the content of `firestore.rules` and **Publish** (publish it again after an update of the app
   that changes the rules, like 1.15.0).
4. **Project settings -> General -> Your apps -> Web app (</>)**: register an app, copy `projectId` and `apiKey`.
5. Put them in `web/public/firebase-config.json`: `{ "projectId": "...", "apiKey": "..." }`, rebuild, deploy.

How it is stored: one small list per name and language (`<name>__<language>`: which parts exist, the deleted / edited
cards, the progress) and one document per added answer (`<name>__<language>__p<hash>`). A phone downloads only the parts
it does not have, so a name can grow without any document getting too big. Answers saved by older versions in one big
field are moved into parts the first time a newer app syncs.

The apiKey of a web app is not a secret (the rules are what protect the data), so it can live in the site. Anyone who
knows a name can read and change that name's data; for a group of friends that is the trade-off for having no
sign-in.

**The PC app uses the same online copy** (it reads `web/public/firebase-config.json`, or `local/firebase-config.json`
if you want a different one on this computer). It syncs when it opens, about 20 seconds after you answer cards, every
5 minutes, with *File -> Sync with the online copy now*, and a last time when you close it. Because the PC keeps its
words in the files of `users/`, what comes from the phones is **written into those files**: words added on a phone
(with their tables, examples and sentences) are added, cards deleted on a phone are removed (with their tables,
examples and sentences), edits are applied, and progress is merged into `local/<name>/<deck>/progress.json` (newer
change per card). Words you add on the PC (File -> Add words…) are sent online, so the phone has them without waiting
for a publish. The PC remembers what it already applied in `local/<name>/<deck>/cloud.json` (not in git). After a sync
that changed the word files, look at the changes in GitHub Desktop, commit and push as usual. On the PC use **Card -> Edit card…** (Ctrl+E: meaning and example sentence) and **Card -> Delete card…**; they change the
files of `users/` right away (a deleted card goes with its tables, examples and sentences, and GitHub keeps the old
version) and reach the phones through the online copy. If you need a deleted card back, add it again (File -> Add words…)
or restore the file from git.

**Edit / delete a card (phone).** The "⋯" button on a card (Study) or a search result opens *Edit card* (meaning,
example sentence, its translation) and *Delete card* (asks first, then an *Undo* button appears for a few seconds).
The changes are re-applied after *Update words*, so a deleted card does not come back. The PC app has the same in its
*Card* menu. The phone's backup file (More → Export backup) includes the added words, the deleted / edited cards
and the progress, so a restore loses nothing.

## Adding words with an AI

> **In the apps:** phone → More → *Add words*; PC → File → *Add words…*. Type the words, copy the prompt (built from
> `languages/<deck>/prompt.txt`, the same file the blocks below show), paste the AI's answer and press *Check and add*.
> Problems are listed and can be copied back to the AI. The prompt blocks below are generated:
> edit `languages/<deck>/prompt.txt`, then run `python tools/sync_readme_prompts.py`.


The cards, the sentences and the grammar tables are JSON files in `users/<name>/<deck>/`. An AI chat (any
assistant) can write them for you if you give it the format. The **tables depend on the language**: Polish has
conjugation (present, past, imperative) and seven-case declension tables; French has five tenses (présent, passé
composé, imparfait, futur simple, conditionnel) and plain noun / adjective forms. The apps show both.

1. Copy the prompt below into the AI chat and replace the word list at the end.
2. Save the AI's answer (only the JSON) as a text file, for example `answer.json`.
3. Check it and add it to your deck: PC → File → *Add words…* (paste the answer, *Check and add*), or on the phone
   More → *Add words*. The app checks every field (number of forms, genders, aspects, cards that match) and adds only
   what is new. Words that already exist are skipped, so your own edits stay. If something is wrong it lists the
   problems and changes nothing: paste the list back to the AI and ask for a corrected answer.
4. On the PC, look at the changes in GitHub Desktop, **skim the grammar tables** (the check looks at the shape, not the
   grammar: an AI can get a rare declension wrong), then commit and push. On the phone: *More -> Update words*.

### Prompt for a Polish -> English deck (`pl-en`)

<!-- prompt:pl-en -->
````text
You are helping me build a Polish -> English vocabulary deck. For the words at the end, write ONE JSON object
and nothing else: no explanation, no markdown fence.

DICTIONARY FORM FIRST (most important rule):
The words I give you may be in ANY form: a conjugated verb ("idą", "czytałem"), a plural or a case form ("koty", "z kotem"), a feminine or plural adjective ("ładne"). Before anything else, convert each one to its
dictionary form and make the CARD that form:
  - verb -> infinitive ("idą" -> "iść"; reflexive verbs keep "się"),
  - noun -> nominative singular ("koty" -> "kot"),
  - adjective -> masculine nominative singular ("ładne" -> "ładny").
The "translation" is the meaning of the dictionary form ("to go", not "they go"). Never make a card for an inflected
form. If two of my words give the same dictionary form, make ONE card. The form I typed may appear in the card's
example sentence. If I wrote alternatives with " / ", keep them exactly.
EVERY verb card must have its entry in "verbs", every noun card its entry in "nouns", every adjective card its
entry in "adjectives". Before answering, check: number of cards that are verbs = number of "verbs" entries (same for
nouns and adjectives).

"words": one entry per word:
  {"word": "<Polish card text>", "translation": "<short English meaning>",
   "sentence": "<one natural Polish sentence using the word, level A2-B1>",
   "sentence_translation": "<its English translation>"}
  - The card text is the dictionary form: verbs in the infinitive (reflexive verbs keep "się", e.g. "bać się"),
    nouns in the nominative singular, adjectives in the masculine nominative singular. If I wrote alternatives
    with " / " (for example "kwaśny / kwaśno"), keep them exactly.
  - translation: concise; alternatives separated by " / "; verbs start with "to ".

"verbs": for every verb card:
  {"card": "<the card text exactly>", "verbs": [{"infinitive": "...", "aspect": "imperfective" or "perfective",
   "forms": [6 strings: ja, ty, on/ona/ono, my, wy, oni/one] (present tense for imperfective, simple future for
   perfective), "past": [5 strings: on, ona, ono, oni (men plural), one (other plural)],
   "imperative": [3 strings: ty, my, wy]}]}
  If the card names an aspect pair, list both verbs in "verbs".

"nouns": for every noun and numeral card:
  {"card": "<exactly>", "nouns": [{"lemma": "...", "gender": "m" or "f" or "n" or "pl" or "num",
   "singular": [7 strings], "plural": [7 strings]}]}
  Case order: mianownik, dopełniacz, celownik, biernik, narzędnik, miejscownik, wołacz. Numerals: gender "num"
  and plural = 7 x null. A noun without a singular (or plural) gets 7 x null for it. Where two forms are
  correct, write "form1 / form2".

"adjectives": for every adjective card:
  {"card": "<exactly>", "adjectives": [{"lemma": "...", "forms": {"m": [7], "f": [7], "n": [7], "pl": [7]}}]}
  Same case order. Where two forms are correct, write "form1 / form2".

Adverbs, fixed phrases, conjunctions, prepositions and other words that do not change get NO entry in verbs,
nouns or adjectives.

"examples": {"<card text exactly>": [two more natural sentences {"pl": "...", "en": "..."} using the word in
  different situations]}

"sentences": 5 to 10 short practice sentences that combine several of the words:
  [{"pl": "...", "en": "...", "words": ["<card text of each word used>"]}]

FORMAT (important, the answer is checked by a program):
- The top level is ONE object with exactly these six keys: "words", "verbs", "nouns", "adjectives", "examples",
  "sentences". Always include all six; use [] (or {} for "examples") when there is nothing for a key.
- "words", "verbs", "nouns", "adjectives" and "sentences" are ALWAYS arrays [ ... ], even with a single entry.
  The list inside an entry (its own "verbs" / "nouns" / "adjectives") is an array too, even with one item.
- "examples" is an object whose keys are card texts and whose values are ARRAYS of two sentence objects:
  "examples": {"<card>": [{...}, {...}]}  (never a single object).
- Use only straight double quotes ". Never curly quotes (" " ' ') and never a backslash before a bracket or
  any other character: write [ and ], not \[ and \].
- Put the ENTIRE JSON inside ONE code block (```json ... ```), as one single block that is never split. The copy
  button of a code block copies the text exactly; text outside a code block gets mangled (backslashes before
  [ ] and _ , curly quotes). Write nothing before or after the block, and no bold or other markdown inside it.

Rules: valid JSON (double quotes, no trailing commas, no comments, Polish letters as normal UTF-8 text). Every
"card" and every item in "words" lists must be written exactly like the "word" of an entry in "words". Do not
invent forms; if unsure, give the most standard form.

WORDS:
- bać się
- biletomat
- kwaśny / kwaśno
````
<!-- /prompt:pl-en -->

### Prompt for a French -> English deck (`fr-en`)

French has its own tables (five tenses, noun and adjective forms). The keys of
`examples` and `sentences` are called `pl` and `en` in every language (they mean "the language you learn" and
"English"), so that all decks share one format.

<!-- prompt:fr-en -->
````text
You are helping me build a French -> English vocabulary deck. For the words at the end, write ONE JSON object
and nothing else: no explanation, no markdown fence.

DICTIONARY FORM FIRST (most important rule):
The words I give you may be in ANY form: a conjugated verb ("arpentent", "mangeons"), a plural ("les chevaux"), a feminine or plural adjective ("belles"), a past participle. Before anything else, convert each one to its
dictionary form and make the CARD that form:
  - verb -> infinitive ("arpentent" -> "arpenter"; reflexive: "se méfier"),
  - noun -> singular with its article ("les chevaux" -> "le cheval"),
  - adjective -> masculine singular ("belles" -> "beau").
The "translation" is the meaning of the dictionary form ("to pace about", not "they pace about"). Never make a card for an inflected
form. If two of my words give the same dictionary form, make ONE card. The form I typed may appear in the card's
example sentence. If I wrote alternatives with " / ", keep them exactly.
EVERY verb card must have its entry in "verbs", every noun card its entry in "nouns", every adjective card its
entry in "adjectives". Before answering, check: number of cards that are verbs = number of "verbs" entries (same for
nouns and adjectives).

"words": [{"word": "<French card text>", "translation": "<short English meaning>",
           "sentence": "<one natural French sentence, level A2-B1>", "sentence_translation": "<English>"}]
  - Nouns with their article: "la maison", "le chat", "l'ami / l'amie". Verbs in the infinitive
    (reflexive verbs with se: "se méfier").
  - translation: concise; alternatives separated by " / "; verbs start with "to ".
"verbs": for every verb in "words":
  [{"card": "<card text exactly>", "verbs": [{"infinitive": "<infinitive>",
     "tenses": {"present": [6 forms], "passe_compose": [6 forms], "imparfait": [6 forms],
                "futur": [6 forms], "conditionnel": [6 forms]}}]}]
  - Each tense has exactly 6 forms with their pronoun, in this order: je, tu, il/elle, nous, vous, ils/elles.
    Write "j'" before a vowel: "j'ai mangé". Reflexive verbs keep their pronoun: "je me méfie", "tu t'es méfié(e)".
  - passe_compose = auxiliary + past participle. With être (and reflexive verbs) show the agreement as
    "(e)" / "(e)s" / "(e)(s)": "il/elle est parti(e)", "nous sommes parti(e)s", "vous êtes parti(e)(s)".
  - futur = futur simple. conditionnel = conditionnel présent.
"nouns": for every noun in "words":
  [{"card": "<card text exactly>", "nouns": [{"lemma": "<noun without article>", "gender": "m" or "f",
     "singular": "<with article: l'enjeu>", "plural": "<with article: les enjeux>" or null if it has no plural}]}]
"adjectives": for every adjective in "words":
  [{"card": "<card text exactly>", "adjectives": [{"lemma": "<masculine singular>",
     "forms": {"ms": "<masculine singular>", "fs": "<feminine singular>", "mp": "<masculine plural>", "fp": "<feminine plural>"}}]}]
"examples": {"<card text exactly>": [two more sentences {"fr": "<French>", "en": "<English>"}]}
  (the keys are "fr" for the French sentence and "en" for its English translation)
"sentences": 5 to 10 short practice sentences combining several of the words:
  [{"fr": "<French>", "en": "<English>", "words": ["<card text of each word used>"]}]

FORMAT (important, the answer is checked by a program):
- The top level is ONE object with exactly these six keys: "words", "verbs", "nouns", "adjectives", "examples",
  "sentences". Always include all six; use [] (or {} for "examples") when there is nothing for a key.
- "words", "verbs", "nouns", "adjectives" and "sentences" are ALWAYS arrays [ ... ], even with a single entry.
  The list inside an entry (its own "verbs" / "nouns" / "adjectives") is an array too, even with one item.
- "examples" is an object whose keys are card texts and whose values are ARRAYS of two sentence objects:
  "examples": {"<card>": [{...}, {...}]}  (never a single object).
- Use only straight double quotes ". Never curly quotes (" " ' ') and never a backslash before a bracket or
  any other character: write [ and ], not \[ and \].
- Put the ENTIRE JSON inside ONE code block (```json ... ```), as one single block that is never split. The copy
  button of a code block copies the text exactly; text outside a code block gets mangled (backslashes before
  [ ] and _ , curly quotes). Write nothing before or after the block, and no bold or other markdown inside it.

Rules: valid JSON (double quotes, no trailing commas, no comments, accents as normal UTF-8 text). Every "card"
and every item in a "words" list must be written exactly like the "word" of an entry in "words".
Words that are not verbs, nouns or adjectives (adverbs, phrases) need no table. Do not invent forms; if unsure,
give the most standard form.

WORDS:
- la maison
- manger
````
<!-- /prompt:fr-en -->

### Latvian → Lithuanian

The starter deck has grammar tables in a Latvian-specific format (`desktop/latvian.py`): verbs with the conjugation group and 5 persons (the 3rd person is one form), nouns with 7 cases and the declension number, adjectives with normal and definite endings. The prompt below asks the AI for exactly this.

<!-- prompt:lv-lt -->
````text
You are helping me build a Latvian -> Lithuanian vocabulary deck. For the words at the end, write ONE JSON object
and nothing else: no explanation, no markdown fence.

DICTIONARY FORM FIRST (most important rule):
The words I give you may be in ANY form: a conjugated verb ("mīlu", "gribēja"), a plural or a case form ("draugi", "mājā"), a feminine or plural adjective ("labas"). Before anything else, convert each one to its
dictionary form and make the CARD that form:
  - verb -> infinitive ("mīlu" -> "mīlēt"; reflexive verbs keep "-ties"),
  - noun -> nominative singular ("draugi" -> "draugs"),
  - adjective -> masculine nominative singular ("labas" -> "labs").
The "translation" is the meaning of the dictionary form (a Lithuanian infinitive "mylėti", not "myliu"). Never make a card for an inflected
form. If two of my words give the same dictionary form, make ONE card. The form I typed may appear in the card's
example sentence. If I wrote alternatives with " / ", keep them exactly.
EVERY verb card must have its entry in "verbs", every noun and pronoun card its entry in "nouns", every adjective card its
entry in "adjectives". Before answering, check: number of cards that are verbs = number of "verbs" entries (same for
nouns and adjectives).

"words": one entry per word:
  {"word": "<Latvian card text>", "translation": "<short Lithuanian meaning>",
   "sentence": "<one natural Latvian sentence using the word, level A2-B1>",
   "sentence_translation": "<its Lithuanian translation>"}
  - The card text is the dictionary form: verbs in the infinitive (reflexive verbs keep "-ties", e.g. "mazgāties"),
    nouns in the nominative singular, adjectives in the masculine nominative singular. If I wrote alternatives
    with " / " (for example "labs / labi"), keep them exactly.
  - translation: concise; alternatives separated by " / "; write verbs as a Lithuanian infinitive (e.g. "būti").

"verbs": for every verb card:
  {"card": "<the card text exactly>", "verbs": [{"infinitive": "...", "group": "1" or "2" or "3" or "irregular",
   "tenses": {"present": [5 strings], "past": [5 strings], "future": [5 strings]},
   "imperative": [3 strings: tu, mēs, jūs]}]}
  The 5 forms of a tense are: es, tu, 3rd person, mēs, jūs. The 3rd person is ONE form (it is the same for viņš,
  viņa, viņi and viņas). "group" is the conjugation: "1" (direct, e.g. nest), "2" (-āt, -ot, e.g. domāt),
  "3" (-ēt, -īt with 3rd person without ending, e.g. mīlēt), "irregular" for būt, iet, dot, etc.
  Reflexive verbs (-ties) keep "-ties" in the infinitive and the reflexive ending in every form (mazgājos).

"nouns": for every noun and pronoun card:
  {"card": "<exactly>", "nouns": [{"lemma": "...", "gender": "m" or "f" or "pron", "declension": 1 to 6,
   "singular": [7 strings], "plural": [7 strings]}]}
  Case order: nominatīvs, ģenitīvs, datīvs, akuzatīvs, instrumentālis, lokatīvs, vokatīvs. Write the
  instrumental WITHOUT "ar" (the form after "ar", e.g. "maizi"). The vocative is the usual form (often the same as
  the nominative). "declension" is the Latvian noun declension number (1: -s/-š masculine, 2: -is/-s, 3: -us,
  4: -a/-e feminine, 5: -s feminine, 6: -s as in ūdens, or -us); leave it out for pronouns. A pronoun gets gender
  "pron". A noun without a singular (or plural) gets 7 x null for it. Where two forms are correct, write
  "form1 / form2".

"adjectives": for every adjective card:
  {"card": "<exactly>", "adjectives": [{"lemma": "...",
   "forms": {"m": [7], "f": [7], "mp": [7], "fp": [7]},
   "definite": {"m": [7], "f": [7], "mp": [7], "fp": [7]}}]}
  "forms" are the normal (indefinite) endings (labs, laba, labi, labas); "definite" are the definite forms
  (labais, labā, labie, labās). Same case order as nouns, instrumental without "ar". Give "definite" for every
  adjective that has it; leave it out otherwise. Where two forms are correct, write "form1 / form2".

Adverbs, fixed phrases, conjunctions, prepositions and other words that do not change get NO entry in verbs,
nouns or adjectives.

"examples": {"<card text exactly>": [two more natural sentences {"lv": "<Latvian>", "lt": "<Lithuanian>"} using the word in
  different situations]}

"sentences": 5 to 10 short practice sentences that combine several of the words:
  [{"lv": "<Latvian>", "lt": "<Lithuanian>", "words": ["<card text of each word used>"]}]

FORMAT (important, the answer is checked by a program):
- The top level is ONE object with exactly these six keys: "words", "verbs", "nouns", "adjectives", "examples",
  "sentences". Always include all six; use [] (or {} for "examples") when there is nothing for a key.
- "words", "verbs", "nouns", "adjectives" and "sentences" are ALWAYS arrays [ ... ], even with a single entry.
  The list inside an entry (its own "verbs" / "nouns" / "adjectives") is an array too, even with one item.
- "examples" is an object whose keys are card texts and whose values are ARRAYS of two sentence objects:
  "examples": {"<card>": [{...}, {...}]}  (never a single object).
- Use only straight double quotes ". Never curly quotes (" " ' ') and never a backslash before a bracket or
  any other character: write [ and ], not \[ and \].
- Put the ENTIRE JSON inside ONE code block (```json ... ```), as one single block that is never split. The copy
  button of a code block copies the text exactly; text outside a code block gets mangled (backslashes before
  [ ] and _ , curly quotes). Write nothing before or after the block, and no bold or other markdown inside it.

Rules: valid JSON (double quotes, no trailing commas, no comments, Latvian letters (ā č ē ģ ī ķ ļ ņ š ū ž) as normal UTF-8 text). Every
"card" and every item in "words" lists must be written exactly like the "word" of an entry in "words". Do not
invent forms; if unsure, give the most standard form.

WORDS:
- sveiki
- mīlēt
- labs
````
<!-- /prompt:lv-lt -->

## Publishing the phone app (GitHub Pages)

1. Push this folder to GitHub (GitHub Desktop: *Add local repository*, Commit, Push).
2. Repository *Settings -> Pages -> Source: GitHub Actions*.
3. After the first run of *Publish the phone app* (Actions tab) the app is at
   `https://<your-account>.github.io/<repository>/`. Open it on the phone and choose *Install app* / *Add to Home screen*.

The workflow runs all tests first and only publishes if they pass.

**Moving from the Netlify version:** the phone keeps its data per website address, so the new address starts empty.
In the old app: *More -> Export backup*. In the new app: type your name, then *More -> Import -> Replace everything*.

## Running things

* PC: `desktop/run.bat` (Windows) or `python desktop/main.py` (needs `pip install -r desktop/requirements.txt`).
* Phone app in a browser: `cd web && npm install && npm run build && npm run serve`.
* Tests: `python -m pytest -q desktop/tests`, `cd web && npm test && npm run typecheck && npm run e2e` (the same ones run on GitHub before the site is published).
* Add words from an AI answer: in the apps (PC: File → Add words…, phone: More → Add words), see "Adding words with an AI".
* After changing a game rule in Python: `cd web && python tools/export_dungeon_data.py && python tools/make_dungeon_golden.py`,
  then `npm test` (the TypeScript port must give the same results).

See `desktop/README.md` and `web/README.md` for the details of each app.

## Artwork

Pictures are optional: anything without one keeps its drawn pixel sprite or emoji.
To add or change art, put your original PNGs in any folder (names like `ice_golem_1024.png`, the
size/version at the end is ignored) and run

    python3 tools/import_art.py <folder>

It removes stray dots, resizes, and writes `desktop/assets/art/` (PC, PNG) and `web/public/art/` (phone,
WebP) plus `web/src/art.json`. Your originals are never changed. Hero looks: `main_character` (male),
`Character_F_1024` (female), plus `_sword`, `_armour`, `_armour_sword` variants. The hero is chosen once,
the first time a player enters the dungeon, and can't be changed.

## Hearing words

Study cards have a 🔊 button (PC: "Hear", key H) that reads the word being learned aloud with the
device's own voice. On the phone it uses the browser's voices (Android: Settings → Text-to-speech);
on the PC the Windows voices (Settings → Time & language → Speech: add Polish or French if missing).

## Daily Challenge

A short dungeon (fight, fight, rest, fight, fight, boss) that is the same for everyone on a given date: the date
seeds which monsters appear and "today's twist" (glass cannons, iron hides, fury, mirror day, sentence day, feast
day). The monsters' strength follows your level when you start the day's run. You can finish it once a day; finishing
it on consecutive days builds a streak that adds up to +50% to the completion reward. Rules: `desktop/dungeon/daily.py`
(copied exactly in `web/src/dungeon/daily.ts`, checked by the golden test).

## Grammar quiz

Study → Grammar quiz… (Ctrl+G) on the PC, Review → Grammar on the phone. Fill-in-the-blank questions made from your own
`verbs.json`, `nouns.json` and `adjectives.json`: Polish tenses, imperatives, cases and adjective forms; French tenses,
plurals and adjective agreement. Missing accents are accepted with a note; a reflexive "się" may be left out; French subject
pronouns may be typed or not. Rules: `desktop/grammar.py` (copied in `web/src/core/grammar.ts`, checked by `web/tests/grammar_golden.json`).

## Hero pictures

Each hero (`m`, `f`) has four full pictures: bare, `_sword`, `_armour`, `_armour_sword`; the game shows the one
that matches the gear worn. Armour and weapon pictures (`items/`) are only used for inventory icons.
Import with `python3 tools/import_art.py <folder>`.

## More dungeons and the gate

Eight story dungeons now run in a chain: Cellar → Forest, Library → Citadel → Cathedral → **Ember Forge** (level 16) →
**Crystal Caverns** (level 21) → **Void Observatory** (level 26). A dungeon with `requires="..."` in `desktop/dungeon/dungeons.py`
stays locked (🔒) until that one has been cleared once. The three new ones wait for their pictures
(`ember_forge`, `crystal_caverns`, `void_observatory` backgrounds and 12 monsters: see `tools/import_art.py`); until then a
stand-in is shown. Remove a monster from `AWAITING_ART` in `desktop/tests/test_art.py` once its picture is in.

Balance: `python tools/simulate_dungeons.py` prints, for every story fight, how many words you answer and the share of
your HP you lose (at 80 % accuracy). Bosses aim at about 50-60 %, ordinary fights at 5-25 %.

## Version number

`VERSION` (x.y.z: x major, y big, z small) is the one place to change it; the history is in `CHANGELOG.md`. It shows in the
PC window title and in the phone under **More → About**. Raise it with every change and add a line to the changelog.
