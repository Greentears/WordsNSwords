# WordsNSwords

Vocabulary flashcards with a small dungeon game, as a PC app and as a phone app, sharing one set of word lists.

```
users/<name>/<deck>/     your cards on THIS computer (words.json, verbs.json, …). Not in git: the words live online
users/_template/<deck>/  the starter deck a new name begins with (the only words in git)
desktop/                 the PC app (Python, PySide6)
web/                     the phone app (TypeScript, installable PWA)
tests/fixtures/pl-en/    a frozen copy of a word list, used by the tests of both apps
local/                   your progress on THIS computer (levels, dungeon save). Not in git.
```

* **Names.** Both apps ask for a name on first start. It is your hero's name and picks your words and your folder
  `users/<name>` on the PC (lower case, no accents or spaces: "Devoriah" -> `users/devoriah`). A name with words
  online starts from the starter deck and gets the rest by itself; a new name starts from the starter deck.
* **New name.** Two steps: *I speak* (phone's language first) and *I want to learn* (the decks whose meanings are in that language). A deck id is `<learned>-<meanings>`, so `en-pl` is for Polish speakers learning English.
* **Level.** A new name is asked its level (A1 beginner … C2 proficient; skip if you like). It is kept per name and
  language (More -> Profile -> Level), is in the backup, and only shapes the AI prompts for new words.
* **Decks.** `pl-en` (Polish -> English) and `fr-en` (French -> English). A deck is a folder; a name with several
  decks is asked which language to open (More -> Profile -> Language to switch).
* **Progress stays local.** Levels, fail counts, statistics and the dungeon save (each deck has its own hero) live
  on each device. To move them between phone and PC: *More -> Profile -> Export backup* on one, then
  *More -> Profile -> Import* (phone) or *File -> Import backup* (PC) on the other. The two use the same file format.
* **Words live online (Firebase), not in git.** Add words (AI answers), edit and delete cards in the apps: every
  device with the name gets them. Do not edit `words.json` by hand and expect it to travel: use *Edit card…* /
  *Add words…*. The first time the PC app syncs a deck, it sends the words of the files (all except the starter
  deck's) online. Only the starter decks (`users/_template`) are published with the site, so nobody can read your
  words from the site.
* **Moving away from git for your words (once).** 1) Open the PC app and let it sync (status bar: Synced). 2) In
  GitHub Desktop commit the new `.gitignore`, then in a terminal in the repo: `git rm -r --cached users/devoriah users/pacixii`
  (your names) and commit: the files stay on your computer, git just stops tracking them. 3) Publish the site.
  Before this, a phone keeps its own copy anyway. Keep making backups (*More -> Profile -> Export backup*): the online copy has no history.

## Keep your words online (Firebase)

What you do on a phone or on the PC is saved there and, once this is set up, also online, so it follows the name to every
device: **words added with AI** (with their tables and sentences), **deleted and edited cards**, and **progress** (levels
and fails; when two devices disagree, the newer change of each card wins), **statistics** (added up over the devices)
and the **dungeon save** with the hero (the newer save wins: play on one device at a time). Nothing to press: it happens by itself when
the app opens, a little after you answer cards, when you leave the app and after adding words, and it waits for a
connection when offline. Until it is set up, everything simply stays on the device.

1. Go to <https://console.firebase.google.com>, **Add project** (no Analytics needed).
2. **Build -> Firestore Database -> Create database** (production mode, any region).
3. **Rules** tab: paste the content of `firestore.rules` (see *Accounts* below for the stricter file) and **Publish** (publish it again after an update of the app
   that changes the rules, like 1.15.0).
4. **Project settings -> General -> Your apps -> Web app (</>)**: register an app, copy `projectId` and `apiKey`.
5. Put them in `web/public/firebase-config.json`: `{ "projectId": "...", "apiKey": "..." }`, rebuild, deploy.

How it is stored: one small list per name and language (`<name>__<language>`: which parts exist, the deleted / edited
cards, the progress) and one document per added answer (`<name>__<language>__p<hash>`). A phone downloads only the parts
it does not have, so a name can grow without any document getting too big. Answers saved by older versions in one big
field are moved into parts the first time a newer app syncs.

The apiKey of a web app is not a secret (the rules are what protect the data), so it can live in the site.

### Accounts (1.29.0)

Each name belongs to one account (e-mail + password, and Google if you set it up). Only the owner can read or change
the name's online data. Apple sign-in is not included.

1. Firebase console -> **Build -> Authentication -> Sign-in method**: enable **Email/Password** and, for the Google
   button, **Google**. Under **Settings -> Authorized domains** add the domain of the site.
2. For Google, copy the **web client ID** (Google provider -> Web SDK configuration) into
   `web/public/firebase-config.json` as `"googleClientId"`. Without it there is simply no Google button.
3. **Migration of the existing names** (make a backup first):
   1. Publish `firestore.rules` (transition: documents without an owner stay open, owned ones are private).
   2. Every person opens the new app, signs in (Profile -> Account, or the reminder) and their existing name is
      claimed: the documents get an `owner` stamp, nothing is lost. One name per account.
   3. In the console check that every document of `additions` has an `owner`.
   4. Publish `firestore.strict.rules`: from now on only owners have access.

The PC app is not changed and cannot sign in: with the strict rules its online sync is refused. Real Firebase sign-in
and the rules were tested only against a simulation, so try them with one account first.

**The PC app uses the same online copy** (it reads `web/public/firebase-config.json`, or `local/firebase-config.json`
if you want a different one on this computer). It syncs when it opens, about 20 seconds after you answer cards, every
5 minutes, with *File -> Sync with the online copy now*, and a last time when you close it. Because the PC keeps its
words in the files of `users/`, what comes from the phones is **written into those files**: words added on a phone
(with their tables, examples and sentences) are added, cards deleted on a phone are removed (with their tables,
examples and sentences), edits are applied, and progress is merged into `local/<name>/<deck>/progress.json` (newer
change per card), statistics are added up in `stats.json` and a newer dungeon save replaces `dungeon_progress.json`. Words you add on the PC (File -> Add words…) are sent online, so the phone has them without waiting
for a publish. The PC remembers what it already applied in `local/<name>/<deck>/cloud.json` (not in git). The word files are no longer in git, so there is nothing to commit after a sync. On the PC use **Card -> Edit card…** (Ctrl+E: meaning and example sentence) and **Card -> Delete card…** (Ctrl+Z: Undo delete); they change the
files of `users/` right away (a deleted card goes with its tables, examples and sentences) and reach the phones through the online copy. Undo
delete works for the last deleted card; later, add the card again (File -> Add words…).

**Edit / delete a card (phone).** The "⋯" button on a card (Study) or a search result opens *Edit card* (meaning,
example sentence, its translation) and *Delete card* (asks first, then an *Undo* button appears for a few seconds).
The changes are re-applied after *Update words*, so a deleted card does not come back. The PC app has the same in its
*Card* menu. The phone's backup file (More → Profile → Export backup) includes the added words, the deleted / edited cards
and the progress, so a restore loses nothing.

## Menu language (phone)

The phone menu follows the language the deck's meanings are written in: Polish → English shows English, English → Polish
shows Polish, Latvian → Lithuanian shows Lithuanian. Change it in **More → Profile → Menu language** (Automatic, English, Polski,
Lietuvių); the app restarts. Texts live in `web/public/i18n/pl.json` and `lt.json` (the English text is the key, `{}` is a
changing part). To add a language: add a file like `pl.ts`, list it in `web/src/i18n.ts` and add a test row. Cards, the
game's item / monster names and the PC app stay as they are.

## Common words (phone)

*Add words → Common words* adds a random pick of very useful words that you don't have yet, from `languages/<deck>/common.json`
(an array of cards: `word`, `translation`, `sentence`, `sentence_translation`, and for Polish / French verbs a `verb` table).
When a deck's list is used up the tab offers an AI prompt for more. To grow a list yourself, add entries to that file; `npm test` checks that the whole list passes the same validation as an AI answer.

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
   grammar: an AI can get a rare declension wrong), then commit and push. On the phone: *More -> Profile -> Update words*.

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
   "past_all": [8 strings: ja (masculine), ja (feminine), ty (masculine), ty (feminine), my (men), my (women),
   wy (men), wy (women)] (e.g. byłem, byłam, byłeś, byłaś, byliśmy, byłyśmy, byliście, byłyście; irregular stems
   included: iść gives szedłem, szłam, ... and móc gives mogłem, mogłam, ...; for reflexive verbs keep "się",
   e.g. "bałem się"),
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

### English → Polish

For a Polish speaker learning English (level A1 starter deck). English has no declension tables here, so the deck is words, example sentences and practice sentences only; the prompt asks for empty `verbs`, `nouns` and `adjectives`.

<!-- prompt:en-pl -->
````text
You are helping me build an English -> Polish vocabulary deck (I am a Polish speaker learning English). For the words at the end, write ONE JSON object
and nothing else: no explanation, no markdown fence.

DICTIONARY FORM FIRST (most important rule):
The words I give you may be in ANY form: a conjugated verb ("goes", "went"), a plural ("children"), a comparative ("better"). Before anything else,
convert each one to its dictionary form and make the CARD that form:
  - verb -> the base form without "to" ("goes" -> "go"),
  - noun -> singular, without an article ("children" -> "child"),
  - adjective -> the basic form ("better" -> "good").
The "translation" is the meaning of the dictionary form, in Polish (a Polish infinitive "iść", not "idę"). Never make a card for an inflected form.
If two of my words give the same dictionary form, make ONE card. The form I typed may appear in the card's example sentence.
If I wrote alternatives with " / ", keep them exactly. Fixed phrases ("good morning", "how are you?") are allowed as one card.

"words": one entry per word:
  {"word": "<English card text>", "translation": "<short Polish meaning>",
   "sentence": "<one natural English sentence using the word, level A2-B1>",
   "sentence_translation": "<its Polish translation>"}
  - translation: concise; alternatives separated by " / "; write verbs as a Polish infinitive (e.g. "być").

"verbs", "nouns", "adjectives": English has no declension tables in this deck, so these three are ALWAYS [] (empty).

"examples": {"<card text exactly>": [two more natural sentences {"en": "<English>", "pl": "<Polish>"} using the word in
  different situations]}

"sentences": 5 to 10 short practice sentences that combine several of the words:
  [{"en": "<English>", "pl": "<Polish>", "words": ["<card text of each word used>"]}]

FORMAT (important, the answer is checked by a program):
- The top level is ONE object with exactly these six keys: "words", "verbs", "nouns", "adjectives", "examples",
  "sentences". Always include all six; use [] (or {} for "examples") when there is nothing for a key.
- "words", "verbs", "nouns", "adjectives" and "sentences" are ALWAYS arrays [ ... ], even with a single entry.
- "examples" is an object whose keys are card texts and whose values are ARRAYS of two sentence objects:
  "examples": {"<card>": [{...}, {...}]}  (never a single object).
- Use only straight double quotes ". Never curly quotes (" " ' ') and never a backslash before a bracket or
  any other character: write [ and ], not \[ and \].
- Put the ENTIRE JSON inside ONE code block (```json ... ```), as one single block that is never split. The copy
  button of a code block copies the text exactly; text outside a code block gets mangled (backslashes before
  [ ] and _ , curly quotes). Write nothing before or after the block, and no bold or other markdown inside it.

Rules: valid JSON (double quotes, no trailing commas, no comments, Polish letters (ą ć ę ł ń ó ś ź ż) as normal UTF-8 text). Every
"card" and every item in "words" lists must be written exactly like the "word" of an entry in "words". Do not
invent forms; if unsure, give the most standard form.

WORDS:
- go
- children
- better
````
<!-- /prompt:en-pl -->

### English → French

For a French speaker learning English: starter lists of about 60 (A1), 46 (`a2/`) and 46 (`b1/`) cards, chosen by the level picked on the first screen (B2 and above also get the B1 list), plus a list of common words to pick from. The A1 list skips the very first basics. Same layout as the Polish one: no tables, only words, example sentences and practice sentences.

<!-- prompt:en-fr -->
````text
You are helping me build an English -> French vocabulary deck (I am a French speaker learning English). For the words at the end, write ONE JSON object
and nothing else: no explanation, no markdown fence.

DICTIONARY FORM FIRST (most important rule):
The words I give you may be in ANY form: a conjugated verb ("goes", "went"), a plural ("children"), a comparative ("better"). Before anything else,
convert each one to its dictionary form and make the CARD that form:
  - verb -> the base form without "to" ("goes" -> "go"),
  - noun -> singular, without an article ("children" -> "child"),
  - adjective -> the basic form ("better" -> "good").
The "translation" is the meaning of the dictionary form, in French (a French infinitive "aller", not "je vais"; a noun WITH its French article: "la maison"). Never make a card for an inflected form.
If two of my words give the same dictionary form, make ONE card. The form I typed may appear in the card's example sentence.
If I wrote alternatives with " / ", keep them exactly. Fixed phrases ("good morning", "how are you?") are allowed as one card.

"words": one entry per word:
  {"word": "<English card text>", "translation": "<short French meaning>",
   "sentence": "<one natural English sentence using the word, level A1-A2>",
   "sentence_translation": "<its French translation>"}
  - translation: concise; alternatives separated by " / "; write verbs as a French infinitive (e.g. "être") and nouns with their article (e.g. "le chien").

"verbs", "nouns", "adjectives": English has no declension tables in this deck, so these three are ALWAYS [] (empty).

"examples": {"<card text exactly>": [two more natural sentences {"en": "<English>", "fr": "<French>"} using the word in
  different situations]}

"sentences": 5 to 10 short practice sentences that combine several of the words:
  [{"en": "<English>", "fr": "<French>", "words": ["<card text of each word used>"]}]

FORMAT (important, the answer is checked by a program):
- The top level is ONE object with exactly these six keys: "words", "verbs", "nouns", "adjectives", "examples",
  "sentences". Always include all six; use [] (or {} for "examples") when there is nothing for a key.
- "words", "verbs", "nouns", "adjectives" and "sentences" are ALWAYS arrays [ ... ], even with a single entry.
- "examples" is an object whose keys are card texts and whose values are ARRAYS of two sentence objects:
  "examples": {"<card>": [{...}, {...}]}  (never a single object).
- Use only straight double quotes ". Never curly quotes (" " ' ') and never a backslash before a bracket or
  any other character: write [ and ], not \[ and \].
- Put the ENTIRE JSON inside ONE code block (```json ... ```), as one single block that is never split. The copy
  button of a code block copies the text exactly; text outside a code block gets mangled (backslashes before
  [ ] and _ , curly quotes). Write nothing before or after the block, and no bold or other markdown inside it.

Rules: valid JSON (double quotes, no trailing commas, no comments, French letters (é è ê à â ç î ï ô ù û ë œ) as normal UTF-8 text). Every
"card" and every item in "words" lists must be written exactly like the "word" of an entry in "words". Do not
invent forms; if unsure, give the most standard form.

WORDS:
- go
- children
- better
````
<!-- /prompt:en-fr -->

## Publishing with Firebase Hosting

The repository has `firebase.json` (serves `web/dist`, sets the security headers, no-cache for code files) and `.firebaserc` (project `wordsnswords`).

1. `firebase login`, then from the repository root: `cd web && npm install && npm run build && cd ..`
2. `firebase deploy --only hosting` -> the app is at `https://wordsnswords.web.app` (and `.firebaseapp.com`).
3. Google sign-in: in Google Cloud Console -> APIs & Services -> Credentials -> the Web OAuth client, add both addresses under *Authorized JavaScript origins*.
4. Automatic publishing: add a repository secret `FIREBASE_SERVICE_ACCOUNT_WORDSNSWORDS` (a service account JSON key with the *Firebase Hosting Admin* role). The workflow `firebase-hosting.yml` then tests and deploys on every push to main or master (and from the Actions tab: *Run workflow*). The secret is created for you by `firebase init hosting:github`; if the deploy step says the secret is empty, add it again under Settings -> Secrets and variables -> Actions.
5. Rules are published separately and on purpose: `firebase deploy --only firestore:rules` and `firebase deploy --only database` (the Realtime Database rules, `database.rules.json`).

The `Content-Security-Policy-Report-Only` header only reports; open the browser console on the live site, use sign-in, sync and the dungeon, and fix anything it lists before turning it into `Content-Security-Policy`.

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

## Documentation

* `docs/DATA.md`: where data lives, accounts, Firestore / Realtime Database rules, how devices sync.
* `docs/STUDY.md`: cards and levels, quizzes, answer checking, grammar tables, word lists, adding words.
* `docs/DUNGEON.md`: the dungeon (words needed, fights, stats, monsters, items, modes).
* `docs/DECKS.md`: the deck files and the checklist for adding a language.
* `docs/AI.md`: what the AI features are today, the checks on pasted answers, and the safety checklist for the built-in AI.
* `docs/PRIVACY.md`: the personal data the app handles, who sees it, and how it is erased (keep `privacy.html` in step).
* `docs/RELEASE.md`: version, changelog, tests, zips, publishing the site and the rules.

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

The full rules of the dungeon (words required, fights, stats, monsters, items, modes) are in `docs/DUNGEON.md`
(written by `python3 tools/make_dungeon_doc.py` from the game data).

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


## Translations

The menu texts are written in English in the code; `web/public/i18n/pl.json` and `lt.json` hold the translations (English text -> translation, `{}` for a changing part). They are downloaded when a language is first needed and kept by the service worker. To add a language: add `xx.json` next to them and a line in `UI_LANGUAGES` (`web/src/i18n.ts`). A missing translation simply shows the English text. `npm run i18n:missing` (in `web/`) lists what is still untranslated.
