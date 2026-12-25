# Changelog

Version `x.y.z`, kept in the `VERSION` file (the only place to change it). It shows in the PC window title and under
**More → About** on the phone.

- **x** (major): a change that rebuilds the game or breaks old saves.
- **y** (big): a new feature or content (a mode, dungeons, a screen).
- **z** (small): fixes, balance, wording, pictures.

Raise the number with every change and add a line here.

## 1.92.1
- **The browser no longer offers to translate the app.** The app already speaks the player's language by itself, and a page translation (Chrome, Edge, Samsung Internet) rewrote the text on the screen and broke the buttons. The page now says "do not translate" (`translate="no"` and `<meta name="google" content="notranslate">`). The privacy policy and the terms can still be translated.

## 1.92.0
- **Terms and privacy policy must be accepted.** Creating an account now needs a tick box ("I am at least 13 years old and I accept the terms and the privacy policy"). Everybody else (a new Google account, existing accounts) sees a one-time screen before the app opens, and again whenever the texts change in a way that matters. The app stores which version you accepted and when; it is erased with your account.
- New contact address in the privacy policy, the terms and the card report: wordsnswords@yahoo.fr.
- **For the maker:** the Firestore rules gained a `consents` block (`firestore.rules` and `firestore.strict.rules`): publish them, or the record stays on the phone and is sent later.

## 1.91.0
- **Privacy policy and terms updated** for the Friends features: what friends can see (the card, online status, "Appear offline"), word challenges, duels, reports and blocking, Google Firebase Hosting, and that your e-mail address is never shown to other players. The terms now have a short "Friends and other players" section.
- **Deleting your account now also erases your live data**: online status, the list of friends allowed to see it and waiting duel invitations (before, only the Firestore data was erased). Reports you sent are kept for moderation, as the policy says.
- New `docs/PRIVACY.md` for the maker: every piece of personal data, where it lives and how it is erased.

## 1.90.0
- **The app updates itself.** It looks for a new version when it opens, when you come back to it, and when the phone gets a connection again. When one is ready, a small message "A new version is ready – Update" appears; the app never reloads by itself, so a quiz in progress is never lost. (A new version is installed in the background; the Update button only restarts the app to use it.)
- **More → About → Check for updates** does the same on request and tells you "You have the latest version (v…)" or "Update now". It needs a connection, and the new site files must have been published.

## 1.89.0
- **"My lists" can be moved like the other categories.** On the Study screen, tap the ⇅ button: "My lists" is now in the list of categories with its own ↑ ↓ arrows, so you can put it first, last or anywhere between. It stays last by default, and the app never opens on it by itself.
- New list icon (the three bars) on the Study screen.

## 1.88.0
- **English → Korean now has every level.** What was there before is level A1 (about 175 words). New: **A2** (78 words), **B1** (53) and **B2** (57), each with verb tables (21, 16 and 16 verbs), adjective tables, a sentence for every word, examples and 12 practice sentences. They add the irregular verbs ㅅ (짓다), ㅂ (돕다), 르 (고르다), ㅡ (끄다) and 쉬다-type verbs. The levels are chosen the same way as for the other decks.

## 1.87.0
- **New starter pack: English → Korean (`ko-en`).** For an English speaker learning Korean: about 175 A1 words (greetings, family, food, places, time, numbers in both systems, question words, particles), 29 verb tables, 19 adjective tables, an example sentence for every word, 44 extra examples and 18 practice sentences. Choose "Korean" on the welcome screen.
- **Hangul table.** A new **가 ㅎ** button next to Shuffle (and a row in More → Help) opens all the letters: 14 consonants, 5 double consonants, 10 vowels, 11 compound vowels and the 140 syllable blocks, each with its romanization. Tap a letter to hear it. A few notes on silent ㅇ, final consonants and sound changes.
- **Korean grammar adapted.** Verbs have one form per tense (no persons): polite present (-아/어요), formal (-ㅂ니다), polite past, future (-ㄹ 거예요), negative (안 …) and polite request (-(으)세요). Adjectives: present, formal, past, negative, before a noun and as an adverb. Irregular verbs (ㄷ, ㅂ, ㄹ, 르, ㅡ, 하다, 있다, 이다) are included. The grammar quiz works with them.
- **Romanization under Korean text.** Under every Korean word, form and sentence, switchable in More → Show romanization. It follows the pronunciation (한국말 → hangungmal).
- **Typed answers:** Hangul (spaces do not matter) or romanization ("annyeonghaseyo"). Works in quizzes, the grammar quiz and the dungeon.
- Korean voice, the "add random words" list (68 more words) and the AI prompt for adding words to a Korean deck. New text translated to Polish, Lithuanian and French (my own translations, not checked by native speakers).

## 1.86.0
- **Japanese → French now has every level.** What was there before is level A1 (about 125 words). New: **A2** (53 words), **B1** (47) and **B2** (49), each with verb tables (16 verbs: ichidan, godan, する-verbs), adjective tables, two sentences per word and 10 practice sentences. A2 is daily life (transport, giving and receiving, seasons, health, feelings), B1 is opinions and plans (deciding, choosing, problems, reasons, information), B2 is discussion and abstract topics (proposing, opposing, responsibility, influence, culture). Pick your level when you start a Japanese deck. Sentences are written in kana with spaces, with romaji under them.

## 1.85.1
- **Add words always shows the new words first**, also for "My own words", after pasting the AI's answer or loading its file: you can take words out, and put the new words in a list. The list can be one of your existing lists (a drop-down) or a new one ("New list…").

## 1.85.0
- **Romaji for Japanese:** a small romaji line under every Japanese card, word list row, verb and adjective form, example and practice sentence (`たべる (食べる)` → `taberu`; particles read as spoken: `watashi wa`). Switch it off in More → Study → Show romaji.
- **Japanese tool bar:** the hiragana/katakana button (あ ア) is now next to Shuffle, and the list button says "List" (translated).
- **Japanese adjective forms are listed down the page**, one form per line, instead of a wide row you had to scroll.

## 1.84.2
- **Test names work with an account too:** a name that is `Admin` or ends in "test" (`DevoriahTest`) opens the starter deck of any language. Create a second account (another e-mail) and give it such a name; your real account is untouched.

## 1.84.1
- **Test name "Admin":** type the name `Admin` on the start screen to open the starter deck of any language (More → Profile → Language → Change) without touching your own names. It keeps its progress on that phone only, nothing online.

## 1.84.0
- **New starter deck: Japanese → French (`ja-fr`).** About 125 beginner words (greetings, family, food, places, time, numbers, question words), 21 verbs, 19 adjectives, examples and 16 practice sentences. Words are written in kana with the kanji in brackets, like `たべる (食べる)`.
- **Japanese grammar and tenses.** Verb tables show one form per tense (no persons): polite -masu, plain negative -nai, polite negative -masen, plain past -ta, polite past -mashita and te-form, for ichidan, godan and irregular verbs. です has its own table. i-adjectives and na-adjectives show present, negative, past, past negative, te-form and adverb. The grammar quiz asks these forms.
- **Typed answers accept kana, kanji, katakana or romaji** (`taberu`, `たべる`, `食べる`, `タベル`), in cards, quizzes, the dungeon and the grammar quiz.
- **Hiragana and katakana table:** the あ button on every card of a Japanese deck, and a row in More. Basic, voiced and combined sounds, a Hiragana / Katakana switch, romaji on or off, tap a letter to hear it, and short notes on long vowels, small っ, katakana and particles.
- Also: speech uses a Japanese voice and reads only the kana of a card; the "Add words" prompt and 71 extra words (with verb and adjective tables) for Japanese. Menu texts are translated into Polish, Lithuanian and French (my own translations, not checked by native speakers).

## 1.83.1

- **The layered hero is switched off again** (the thumb looked as if it was in front of the sword). The hero uses his whole pictures as before; the layer code stays, and `src/herolayers.json` is empty. A new version will be shown before it comes back.

## 1.83.0

- **The hero holds his weapon (layers on).** For the girl and the boy, with or without armour, the hero is now drawn as layers: the body, the weapon's own icon with its handle on the hand, and the hand drawn again over the handle, so the sword is really held. It was made from the current pictures (the hanging hand is the fist), so every sword and every armour combines without a picture of its own. It is used for the Wooden Sword, Iron Sword, Steel Blade, Runed Blade and Dragon Fang; every other weapon keeps the old pictures until its handle point is added to `src/herolayers.json`. New layer pictures go in `public/art/heroes/layers/`.
- Gear screen and Buy/Sell fixes of 1.82.0 are unchanged.

## 1.82.0

- **New Gear screen.** The sword and the armour are big square boxes on the left (half and half), the charm and the companion small boxes under them, and the whole hero stands on the right with the companion at his feet.
- **Buy / Sell was unreadable on light themes** (Candy and the other light ones): the dungeon is dark, but the switch kept a pale background, so the label you had not chosen was pale on pale. The dungeon now sets its own surface colours.
- **Iron Sword** stands upright on the same 64 x 128 canvas as the other blades (it was the only one drawn diagonally on a square), so it is the same size everywhere.
- **Layered hero (off until layers exist).** `src/herolayers.json` describes, per gender, a body picture per armour (`bare` and the armour's key), the fist polygon and the grip point. The weapon's icon is placed with its handle on the grip point and the fist (a copy of the body clipped to the polygon) is drawn over it, so the hero holds the weapon. Without an entry the old whole pictures are used. Tests: `tests/herolayers.test.ts`.

## 1.81.0

- **What the AI writes once is kept for everybody (switched off for now).** New shared store (`core/shared.ts`): menu translations, language packs and pair corrections are looked up in the database before any AI is asked, and offered to it afterwards. A phone can only read `shared/<id>`; it writes to `shared_pending` (create-only), and you copy a good document into `shared` in the Firebase console. A "Report a bad translation" button (Menu language) writes to `shared_reports`. **New Firestore rules: publish `firestore.rules` (or the strict file) again.**
- **Starter decks from language packs (`core/packs.ts`, `core/concepts.ts`).** One list of numbered concepts per level (93 for A1, the first list) and one pack per language: the word and example sentence of each concept. A deck for any pair is the two packs joined, so 36 languages need 36 packs, not 1,260 decks. Both directions share the packs; a pair correction wins over the packs; a word repeated in a language is skipped. Levels without concepts still use the old way (the AI writes the deck).
- Checked in a browser with a fake AI and a fake database: the first user spent 48 AI requests (menus and both packs); a second user got the same menus and deck with 0.
- Tests: `tests/packs.test.ts`.

## 1.80.0

- **Menus in any language (switched off for now).** When the built-in AI exists, choosing a menu language the app has no translation for (Profile → Menu language → "Other language…", or the language you speak when starting a new deck) makes the AI translate all menus and texts. It asks 40 texts at a time with the waiting screen, checks every answer (the `{}` places must be kept, otherwise it asks again), and saves after each request, so a stopped try continues where it left off. The translation is kept on the phone, so the AI is only needed once per language. Arabic, Hebrew and Persian switch the page to right-to-left. Polish, Lithuanian and French stay shipped files.
- The menu translations are not in the database: they are `web/public/i18n/{pl,lt,fr}.json`.

## 1.79.0

- **"Write them with the AI" in Add words** (prepared, switched OFF: `features.aiWords` in `web/src/features.ts`, and nothing
  shows until the built-in AI registers itself): for "My new words" and "Words by theme" (and "Common words" once the built-in
  list is used up) the AI is asked in requests of 10 words, with the waiting screen, a retry when an answer is wrong, and
  Cancel (what is written so far is kept). Theme and common words still go through the review list before they are added.

## 1.78.0

- **Waiting screen while the AI writes a deck** (still switched off with the deck maker): a progress bar, the words as
  they arrive, a line "Trying again…" when a batch is asked again, the app's learning tips changing every 7 seconds, and
  Cancel (the words already written are kept).

## 1.77.1

- Build only: the Dungeon browser test no longer depends on font widths (it scrolls the 4th chip into view itself); on the
  build server a failing browser test is tried once more and a failure shows its reason in the run's annotations.

## 1.77.0

- **Decks for any language pair, made by the built-in AI (prepared, switched OFF)**: on the start screen of a new name an
  "Another language…" button opens two pickers (I speak: the phone's language by default; I want to learn: 36 languages),
  then the level, and the AI writes a starter deck (8 themes of 8 words with sentences and examples, every answer checked
  like words you paste in, wrong answers sent back twice). A pair that already has a starter deck uses it, no AI needed.
  Nothing shows until `features.aiDecks` is `true` (`web/src/features.ts`) AND the built-in AI registers itself with
  `setAiProvider` (`web/src/core/aidecks.ts`); a deck of any other language has cards, examples and sentences, no grammar tables.
- A deck id of any other language code now counts as "cards only" (like English) for checking new words.

## 1.76.1

- Test only: the Dungeon browser test waits until a chip is in view before tapping it (it failed once on the build server).

## 1.76.0

Balance pass (PC data and phone, same numbers).

- **Tower trophies need a level to wear**: Sword of the Tower and Warden's Mail 14, Scholar's Crown 16, Stormcaller 22,
  Titan Plate 24, Chrono Amulet 26. Before that they wait in the Stash ("Level N" on the button); they could be worn at any
  level, which made every story dungeon trivial for a level 6 player.
- **Harder late dungeons**: Ember Forge, Crystal Caverns and Void Observatory monsters have 10% more HP and hit 15% harder.
- **Softer first boss**: Dust Moth 150 -> 130 HP, damage 7 -> 6.
- **Tower pays better with depth**: XP per floor grows 5% (was 2%), coins 6% (was 5%).
- **New coin sinks**: Dragon Fang 2100, Dragon Scale Mail 2000, Stone Turtle 3600, Baby Dragon 5900 (about 30% more).
- **Phoenix Feather** costs 600 (was 1000): a defeat costs nothing, so it saves a retry, no more.
- **Treats**: half of the rare treats a companion finds are its own favourite.

## 1.75.0

- **New icons** (phone): the menu bar, the card menu, Study and Sentences buttons, the dungeon (map, rooms, events,
  shop, gear, stats, achievements, pet care, care center, coins, timers, victory), the tips and the first-launch
  guide, friends and the quiz result now use the new pictures instead of emoji. A picture that is missing falls back
  to its emoji.
- New pictures for the companion food, the hazard remedies, the Streak Freeze and the Name Tag, and faded pictures in
  the empty equipment slots.
- **Dark themes get a thin light outline** on every picture (Dark, Dungeon, Forest, Neon, Castle, the system dark mode,
  and always inside the dungeon), so dark icons stay readable. Light themes have none.

## 1.74.0

- **Dutch for French speakers: B1 and B2 starter lists** (42 cards each, with verb, noun and adjective tables, examples
  and sentences). Choosing B1 gives the B1 list, B2 and above give the B2 list; a deck without the level uses the nearest
  list below it.
- **Companions** (phone): a companion only gets hungrier when you fight (a fight costs it 40% of its old hourly appetite),
  never with time. The care center costs 10 coins a started day instead of 30.
- Buying your **first companion** opens a short explanation (Pet care page, hunger, moods, tastes, care center) and
  asks you to confirm before the coins are spent.
- Fix: three dungeon sheets (honour titles, name your companion, the new explanation) had no side margin.

## 1.73.1

- The menu icons have a thin light outline, so the dark pictures stay readable on the dark theme.

## 1.73.0

- **Word lists** (phone): group words to revise, for example for a test. Make a list by pasting the words, from a card's
  menu, from Search (Select mode) or while adding words. Open **More → Word lists** to study a list, take a test on it
  (the last score is kept), add or remove cards, rename or delete it. Study has a "My lists" chip, and Quiz and Sentences
  can draw only from a list. A card can be in several lists; deleting a list never deletes cards. Lists sync with the
  progress.
- **The List Boss** (Dungeon → Challenges): a boss that holds every word of a list you choose (3 to 60 words per fight).
  It pays no coins, XP or loot, it is only for revision, and the words you missed are listed at the end.
- Fix: the Study chips are redrawn when you come back to the tab, so a new list shows at once.
- The list sheet has a Close button.

## 1.72.2
- **New backgrounds** for the Ember Forge, the Crystal Caverns and the Void Observatory: every dungeon now has its own picture (the import tool maps the file name `crystal_cavern` to `crystal_caverns`).
- The Study icon in the main menu is bigger (50 px, it overlaps its box a little so the bar keeps its height).

## 1.72.1
- The main menu icons are bigger (38 px instead of 30, the bar is 8 px taller), and each picture is cropped to its drawing and centred before it is shrunk, so the Study book, which was drawn small on its canvas, now fills its space like the others.

## 1.72.0
- **New art:** 12 monsters of the Ember Forge (ember imp, magma hound, forge golem, forge overlord), the Crystal Caverns (crystal spider, shard wisp, geode crab, crystal queen) and the Void Observatory (void walker, comet wisp, astral knight, void sovereign), and **picture icons for the main menu** (Study, Review, Dungeon, Search, More). The menu keeps its emoji when a picture is missing.
- Stray specks are removed when the art is imported (the import tool did this already; it now also copes with the `_00001` counter in file names and the typo `crystal_quueen`). A check after import found no loose specks left.
- Fixed: a word challenge could open twice (the start-up check and the Friends page), leaving two identical sheets on top of each other.
- Still missing: the backgrounds of the Ember Forge, the Crystal Caverns and the Void Observatory.

## 1.71.2
- Removed the old GitHub Pages workflow (`pages.yml`) and its README section; Firebase Hosting is the only publishing route.

## 1.71.1
- Fixed `database.rules.json`: Firebase refused it (`numChildren` does not exist in Realtime Database rules). The limit of 200 friends per list is gone; each friend key is still limited to 128 characters. A test now checks every method used in the rules against the language's real list.

## 1.71.0
- **Realtime Database** added for live features (config: `databaseURL` in `firebase-config.json`; rules: `database.rules.json`, published with `firebase deploy --only database`). The CSP allows `*.firebasedatabase.app`.
- **Friends: online dot and activity.** A green dot next to a friend who was active in the last 2.5 minutes, "Online" with what he is doing (studying, reviewing, in the dungeon, in the Endless Tower at floor N, in a duel), online friends first, and "N online" in the heading. The list of friends is refreshed every 15 s while the page is open. "Appear offline" removes your presence and hides the dot.
- **Tower duel.** A friend's ⋯ menu → "Tower duel": pick the **standard hero** (level 20, no gear, fair) or **my hero** (as he is now), invite; the friend accepts or declines; after a 3 s countdown both climb the Endless Tower for 10 minutes and see each other's floor live. The higher floor wins; no coins, XP or loot, no items, and the real hero, coins and tower progress are untouched.
- Fixed while testing: the next floor was never entered after a won floor in a duel, and the "Give up" confirmation opened under the duel screen.
- New texts in Polish, Lithuanian and French (own translations, unverified).

## 1.70.0
- **Word challenges** (More → Friends → a friend's ⋯ menu → "Challenge with a word").
  - The friend card now also shows the learner's level (`lvl`). The app builds a prompt for that friend's language and level (A2 to B1 when no level is set), asking the AI for 3 useful words from random topics.
  - You paste the AI's answer, the app checks it, you pick one of the 3 words and send it. The word goes only to the friend, never into your own deck, so you can challenge friends who learn other languages.
  - One pending challenge per friend: a second one waits until the first is answered. You can cancel yours from the same menu.
  - The friend sees a sheet when the app opens (and in the Friends page) with Accept, Not now, Decline and Report. Accepting adds the card through the normal word adding. It is marked "From <name>" and has its own purple background. A word they already have is not added twice. If the word is for another language list, the sheet says to switch in More → Profile first.
  - No XP or coins for sending or accepting. Only friends can send, and the text is size-limited and shown with the AI label.
  - A card added from a challenge keeps the sender's name (`from`) when it is merged into the deck.
- The contact e-mail is no longer shown on the Friends page. The page links to the privacy policy.
- New Firestore collection `challenges`, and the `social` card allows `lvl`: **publish both rules files again.**
- New Polish, Lithuanian and French texts are my own translations.
- New browser test with two phones (`challenge.mjs`).

## 1.69.0
- **Friends** (More → Friends, for signed-in players with a name).
  - Add a friend by typing their exact name. They get a request and accept or decline; nothing is visible before they accept.
  - A friend's card shows the hero (dressed as in the game) with the companion, level and title, the language they learn, and "Online" (active in the last 5 minutes) or "Last seen 3 h ago". The card is updated when the app opens and, while it is used, at most every 5 minutes.
  - "Appear offline" in the Friends page hides the last seen time; friends still see the level and hero.
  - Remove a friend, block a player (no more requests from them) or report one (reasons: name, behaviour, other). Reports go to the Firebase console (`userreports`). The contact address is in the page.
  - Rude names are refused when a new name is reserved (a short filter; names from before are not affected).
  - "Delete my account" now also erases the card, the friendships (both halves) and the blocks.
- **New Firestore rules to publish** (`friends`, `social`, `blocks`, `userreports`; in both rules files). Until they are published the Friends page says it cannot reach the server.
- Menus: new texts in Polish, Lithuanian and French (my own translations, not checked by native speakers).
- Tests: friend flows against a fake Firestore (requests, accepting, who can read a card, blocking, reports, account deletion), the name filter, and a two-phone browser test. The rules themselves are only checked as text; try them in the Firebase Rules Playground or the emulator.

## 1.68.0
- **French menus.** The whole app (1,257 texts) is available in French. It switches on by itself when a French speaker picks "Français" on the first screen, or opens a deck explained in French (Dutch → French, English → French). It can also be chosen in More → Menu language.
- The French texts are my own translation and have not been checked by a native speaker.
- New deck names in the dictionaries: "Dutch → French", "English → French", "Dutch".
- Tests: French has every text the Polish dictionary has, with the same `{}` parts; a browser test checks the welcome screen in French.

## 1.67.1
- Build tools: `@types/node` is now listed in `web/package.json`. It was installed on the development machine but missing from the list, so the type check failed on GitHub ("Cannot find type definition file for 'node'").

## 1.67.0
- English → French (French speakers): starter lists for A2 (46 cards: everyday verbs, work and travel nouns, adjectives, small words) and B1 (46 cards: opinions, work, decisions, linking words, plus French "false friends" such as attend, support, pretend, advice, disappointed), each with examples and practice sentences. The level chosen on the first screen picks the list: A1 or Skip = the basic list, A2 = A2, B1 and above = B1.
- The same rule now works for any deck that has an `a2` and/or `b1` folder (Dutch keeps A2 for B1 and above).

## 1.66.0
- New deck for French speakers learning English (`en-fr`, "English → French"): 60 starter cards at level A1 that skip the very first basics (family, greetings) and cover everyday verbs, places, objects, adjectives and small words, each with two more example sentences and 13 practice sentences; a list of 63 common words to pick from (with a few "false friends" such as sensible, eventually, actually); and the AI prompt for adding words. No grammar tables, as for the other English deck.

## 1.65.0
- Gear screen: the hero now stays in the middle of its frame and the companion stands beside it (before, the two were centered together, which pushed the hero to the left).
- Honour titles are easier to find: the title under the name looks like a button ("🎖 Cellar Cleaner ▾"), a dot appears on it while you have earned a title you have not looked at, the list tags those "New!", and the "New title" message has a "Wear it" button (or "Choose" when there are several).

## 1.64.0
- Dungeon screen: the toolbar (Gear, Stats, Shop, map, trophies, pet) now fits narrow phones; the pet button no longer runs off the right edge.
- The "Continue ..." and "Missed words to review" reminders are gone from the dungeon screen (the "Next goal" line stays).
- Pet care: a pat or a meal makes the companion bounce with sparks and squishes the button; a level-up gets a bigger burst. The "reached level N!" message now shows at once on the pet screen (before, it waited until you left it). No animation if the phone asks for reduced motion.

## 1.63.0
- The 🔊 button on study cards is warmed up too: the first touch on the Study screen wakes the speech engine silently.
- The backup dot on the More tab, "Back up now!" in the Profile row and the backup nagging text are gone. The Backup section now explains that cards, progress, statistics and the dungeon are also kept online, and settings stay on the phone.

## 1.62.0
- Audio sentences: the phone's speech engine is woken with a silent sentence when audio is turned on (or the screen opens with it on), so the first sentence starts without the usual first-use delay. Best effort; it depends on the phone's engine.

## 1.61.0
- Dungeons ask for words: the first story dungeon needs 20, and each next one 10 more (30, 40, 50 ...). The Endless Tower needs 50. The daily challenge and the Review Guru stay at 20. A dungeon you have too few words for is locked and says how many it needs; the to-do line shows the next word goal.
- Replaying a story dungeon you have already cleared pays half the XP and coins (monsters and the completion bonus). Boss drops, the daily challenge, the Review Guru and the Tower are unchanged. The dungeon page says so.
- Web only.

## 1.60.0
- Dungeon hazards (web only). Three dungeons now have an environment that hurts unless you brought the right potion; the potion is bought in the shop, used at the door and protects one whole run (carry up to 3).
  - The Frozen Citadel (level 8): bitter cold. Without a Warming Draught (50 coins) every fight room costs 8% of your health, never your last HP.
  - The Sunken Cathedral (level 12): flooded halls. Without a Breathing Potion (80 coins) you lose 3% of your health after every question.
  - The Ember Forge (level 16): burning forge. Without a Fire Salve (110 coins) every wrong answer sets you alight for the next 2 questions.
- The dungeon page explains the hazard and whether you are ready. Starting without the potion asks first, with a shortcut to the shop. The other dungeons, the daily challenge and the tower are unchanged.

## 1.59.0
- Dungeon fights with the on-screen keyboard open (or a short window): a compact layout so both fighters and both health bars stay in view. The question card is smaller, the ability line is hidden, the letter keys are shorter, and the input, Skip (⏭) and Attack (⚔) share one row. The full layout returns when the keyboard closes.
- Web only.

## 1.58.1
- Dungeon: picking a story dungeon no longer jumps the chip row back to the first dungeon. It keeps its place and keeps the picked one in view.

## 1.58.0
- Dungeon: a Story | Challenges switch. Story holds the 8 story dungeons; Challenges holds three cards: Daily Challenge, Review Guru and Endless Tower, each with its status (ready / missed words / best floor) and level.
- A dot shows on the Challenges tab and on the Daily card until today's daily challenge is done. The "Today's challenge is waiting" banner is gone.
- The little room-icon route strip is removed (the room list below stays).
- Web only.

## 1.57.0
- A short introduction on a new phone, shown once after the first set-up: how to add words, what the dungeon is (and that it opens at 20 words), and a link to the learning advice. A name that was already set up before this version is not shown it.
- More → Help: "How to learn with this app" (8 short tips, plain text) and "Introduction" (shows it again). The advice does not look at what you do, and nothing about it appears at the end of a session or when you first open a feature.
- Browser tests: the test server skips the introduction, except in the new intro test.

## 1.56.0
- Dungeon shop: an item you can't afford, or can't use yet, keeps its price on the button, and the line under the name says what is missing ("Not enough coins: 150 needed, you have 90", "Requires level 8, you are level 6"). The merchant, the shrine and the care center say the same. The PC app shows the same texts.
- Monster abilities reworded: "Regenerates N HP each time you answer wrong" and "Heals itself by half the damage it deals to you (only when it is hurt)", also in the bestiary.
- Dungeon test data regenerated from the PC app (only these texts changed).

## 1.55.0
- Security: one name per account is now enforced. The app looks at the account's own name before reserving a new one, and both Firestore rule files refuse to create a second name for an account that already has a profile (before, a second attempt reserved the name and only then said "taken"). The strict rules also stop signed-out visitors from checking which lists exist. **Publish the new `firestore.rules` (and later `firestore.strict.rules`).**
- New test that reads both rule files and fails if any rule becomes open to everybody (it does not run the rules).
- Build pipeline: the workflow runs with read-only rights except the deploy step, has time limits, and prints a warning for known problems in the build tools (`npm audit`, it does not stop the build). Dependabot opens weekly pull requests for the tools and the actions.

## 1.54.0
- Content check of the French, Latvian, English and Dutch starter and common-word data.
- Dutch: fixed "staan" in the A2 set ("jij stat" / "hij stat" are now "staat"). "brengen" now also means "emmener", with a better French example. A new test checks that every Dutch verb table is consistent (same past for ik/jij/hij, same plural forms).
- French: the common words "year" and "week" no longer start with "the". The example "Ne néglige jamais…" is now translated "Never overlook…".
- English (for Polish speakers): "go" also means "chodzić", and "name" is now "imię / nazwa" (it said "nazwisko", which is a surname).
- Existing decks keep the cards they already have. Only new decks get the corrected starter cards.

## 1.53.0
- Polish verb cards: the past tense now shows all six persons (ja, ty, on/ona/ono, my, wy, oni/one) with the masculine and feminine forms, in a grid that fits the screen. Before, it was one row of five forms (on, ona, ono, oni, one) that ran off the edge, and the first and second person were missing.
- The Polish grammar quiz also asks the past tense for ja, ty, my and wy.
- New optional field `past_all` (8 forms) in the Polish verb tables and in the AI prompt. Without it the app builds the forms from the five stored ones (ó → o in mógł → mogłem, szedłem, osiągnąłem, reflexive "się"). The starter and common-word verbs now carry it. The PC app ignores the field.
- Browser test for the verb grid.

## 1.52.0
- **Audio sentences** in Review → Sentences. If the phone has a voice for the language you learn, a new "Audio sentences" choice appears (Off / Listen / Autoplay). Without such a voice nothing changes and the option is not shown.
  - **Listen:** a card shows only a big 🔊 button and reads the sentence when it appears (the button reads it again). **Reveal** shows the sentence, its translation and all the words used with their meaning and level. Next reads the following sentence.
  - **Autoplay:** hands-free. It reads the sentence, waits 1.5 s, shows and reads its translation (when the phone also has a voice for it, otherwise it only shows it), waits 2.5 s and goes on to the next one. Pause / Play, Previous and Next work at any time, the screen is kept awake where the phone allows it, and it pauses if you leave the app. At the end it returns to the setup.
  - **🐢 Slow** button on the card reads at a slower speed (remembered).
  - If the phone cannot play a sentence after all, a message says so and the text is shown, so the exercise still works.
  - Uses the phone's own text-to-speech; Polish, French, English and Dutch voices are common, Latvian and Lithuanian often missing on Android. I could not try real voices here, only a simulated speech engine.

## 1.51.0
- **Bestiary.** Achievements → "Bestiary" lists all 37 monsters as silhouettes until you beat them. A met monster shows its picture, name and stars (1 star for the first win, 2 for 10 wins, 3 for 50), and tapping it opens its page: your wins, HP, damage, XP and coins, what it can do (armor, poison, enrage, thief, timed questions, and so on) and which dungeons it lives in. Kills are counted from this version on and sync with the rest of your save. Three new titles: **Naturalist** (10 kinds), **Beast Scholar** (25) and **Bestiary Master** (all 37).
- **Small loot after fights.** After a fight there is a 5% chance of finding one cheap consumable (Letter Scroll, Counting Rune or Healing Potion). It never drops while you already carry 3 of that kind, so stocks stay small and the shop (stronger items, gear, food) keeps its purpose. Nothing else changes: bosses still drop gear, pets still get treats.
- The desktop game ignores the bestiary (web-only), like the pets and titles.

## 1.50.0
- **The map opens from a button.** The Dungeon tab has a 🗺 button (next to Gear, Stats, Shop and the trophies) that opens the World map as its own screen; the always-open journey strip is gone from the dungeon page. The dungeon chips are back for quick switching, and the route strip and to-do line stay.
- **Big map picture.** Put the picture at `web/public/art/map/world.webp` and a `layout.json` next to it, and the World map shows the picture with a numbered button on every dungeon (🔒 locked, ✔ cleared, your hero on the current one). The path between dungeons is part of your picture; the game draws none on top. Pinch-free zoom with the − / + buttons; the map scrolls inside its frame. Tapping a dungeon shows it below with "Open this dungeon".
  `layout.json` looks like `{ "image": "world.webp", "nodes": { "cellar": [12.5, 80], "forest": [30, 62] } }` (position in % of the picture: left, top).
- **Placement helper.** Open the site with `#mapcal` at the end of the address, open the World map, and tap where each dungeon is, one after another (it names them). At the end it prints the complete `layout.json` to copy.
- Until the picture exists, the World map shows the drawn journey path as before (the app checks a small `art-map.json` written by the build, so there is no failed download).

## 1.49.0
- **Dungeon map.** The Dungeon tab now has a "Your journey" path with the 8 story dungeons: cleared ones are ticked and linked, locked ones say what they need, and your hero stands on the dungeon you are on. Tap a node to open that dungeon. The Daily Challenge, Review Guru and Endless Tower stay as buttons below.
- **Route strip** above the room list: every room of the open dungeon as a small tile (⚔ fight, 🔥 rest, 💰 treasure, 👑 boss), done ones ticked and the next one marked, so you can see a rest or boss coming. The Tower shows the next 6 floors with boss floors marked.
- **To-do strip:** a dungeon in progress, today's challenge, missed words to review, and the next level goal. Tap one to jump to it.
- Everything is drawn in code, no new pictures. Pictures can be dropped in later without code changes: `art/map/background.webp` (parchment), `art/map/<dungeon key>.webp` (node icon), `art/map/hero.webp` (marker). Until then a node uses the dungeon's background picture where there is one.

## 1.48.0
- **Clear a failed word.** The "⋯" menu of a card that was missed has "Clear failed mark (N×)": the counter goes back to 0 and the card leaves the Failed list (with Undo). **More → Clear all failed marks** does it for every card at once (asks first, with Undo). The change syncs to your other phones like any other progress.
- Checked: when you edit a card's meaning or sentence, the quizzes and the dungeon read the card live, so the next question already uses the new text (a test covers it).

## 1.47.0
- **Dutch now has grammar tables.** Verbs (present, past, perfect with hebben/zijn), nouns (de/het, plural, diminutive) and adjectives (basic, before a noun, comparative, superlative), shown on the cards and asked in the grammar quizzes. The Dutch prompt asks the AI for these tables too. The 41 starter cards and 55 of the 61 common words carry them.
- **Dutch A2 starter set:** 41 new cards (14 verbs, 14 nouns, 10 adjectives, 3 small words) with tables, examples and sentences. When a new name picks level A2 or higher the A2 list is offered instead of the A1 basics. A1 and Skip keep the basics. Other languages have one list for now.
- French common words: tables added for 13 nouns and 2 adjectives that had none.
- The Dutch tables and the A2 texts are my own writing and have not been checked by a native speaker.

## 1.46.0
- **New starter deck: Dutch → French** (for a French speaker learning Dutch): 41 cards (nouns with "de"/"het", verbs as infinitives) with a sentence each, two more examples each and 8 practice sentences, a "common words" list of 61 more words, and the AI prompt for adding your own words. No grammar tables yet (like the English deck): cards, examples and sentences only. Reading aloud uses the phone's Dutch voice.
- The first screen now also offers "Français" (menus stay in English, Polish or Lithuanian; there is no French menu yet).

## 1.45.0
- **The dungeon opens at 20 words.** With fewer cards the Dungeon tab shows a lock, a progress bar ("Words: 12 / 20 (8 more to go)") and an "Add words" button. The count is all the cards of the deck. The starter-words list tells you when removing words would go below 20.
- The "Back up your progress" band on the Study screen is gone. (The small dot on the More tab remains; the backup is still in More.)

## 1.44.0
- **First start: look at the starter words before you begin.** After choosing the language (and level) a new name now sees its starter words as a list with an ✕ on each row; "Start with N words" opens the app with the ones you kept (at least one must stay). Removed starter words are recorded as deleted, so they do not come back when the starter list is updated; they can still be restored by adding the word again.

## 1.43.0
- **Add words: look first, then add.** For "Words by theme" and "Common words" (and any AI answer pasted there) the new words now appear as a list first. Each row has an ✕ to take the word out (↩ puts it back); only then does "Add N words" add them. A removed word takes its grammar table, examples and the sentences that use it with it, and it is not marked as deleted, so it can be picked again later. "My new words" (typing your own words) still adds straight away.

## 1.42.0
- **Report a mistake**: the "⋯" menu of a card has "Report a mistake" (what is wrong: meaning, sentence, sentence translation, grammar table, other, plus an optional note). The report goes online with what the card said; without a connection it waits and is sent later; a phone that is not signed in gets a pre-filled e-mail instead. You read the reports in the Firebase console (collection `reports`).
- The card menu also says whether a card is "Made with AI, not checked by a person yet" or "Checked by a person ✓" (a card with `"checked": true` in its data).
- Groundwork for the **shared dictionary** (collection `dictionary`, one entry per language pair and word, "ai" or "checked"): the phone looks in its own copy first, then online. Nothing writes to it yet; the AI generation comes later.
- **Publish the new Firestore rules** (`firestore.rules` / `firestore.strict.rules`): they add `reports` (create only) and `dictionary` (read only).

## 1.41.0
- **Delete account** (More → Profile): a warning, a new sign-in to prove it is you, then your name, added words, progress and dungeon save are erased online, the name becomes free again and the sign-in account is deleted. What is already on the phone stays on the phone. Both app stores require this.
- Firestore rules (`firestore.rules` and `firestore.strict.rules`) now let an owner delete their own documents, their name and their profile. **Publish the new rules for deletion to work.**
- Privacy policy and terms rewritten to match what the app really does (accounts, what is stored, deletion, age 13+, AI-made content), with links in More → About and on the sign-in screen.
- A notice in the app that translations, sentences, grammar notes and artwork are made with AI and can contain mistakes (More → About, sign-in screen, terms).

## 1.40.1
- Dungeon events are much rarer: about 1 in 8 rooms after a fight in the harder dungeons (1 in 14 in the Endless Tower).
- Pet notes corrected (see 1.36.0 and 1.40.0): a companion already equipped in an older save keeps its old fixed bonus until you open its pet screen or equip it again.

## 1.40.0
- Dungeon **events**. In the harder dungeons (the Cathedral and up, and the Endless Tower from floor 10) something may be waiting after a fight (about 1 in 3 rooms, 1 in 5 in the tower). It blocks the way until you deal with it or walk on:
  - **Wandering Merchant**: three potions or scrolls at 25% off, one of each.
  - **Old Shrine**: give blood (lose 25% of your current HP, gain XP) or leave coins for a full heal.
  - **Locked Chest**: answer one word from your deck to open it for coins (and sometimes a potion). A wrong answer springs a trap that takes 15% of your max HP but never kills you, and the word goes on your missed list.
  An event is saved with the game, so it is still there after a reload. The PC app does not know about events.
- New theme **Ornate**: a dark burgundy and gold look with a double gold frame, filigree corner flourishes on cards and panels, framed buttons, gold primary buttons and serif headings. Drawn with CSS and inline SVG only (no image files).
- Pets: equipping a companion now starts its care (hunger, mood, bond) at once; before, it only started when the pet screen was opened. A companion already equipped in an older save still waits until you open its pet screen or equip it again.

## 1.39.0
- Pet care, phase 4. **Gifts**: a companion that is content, fed and not stuffed leaves a gift every 12 hours (every 8 when it is thriving): usually coins (15 per level, more when thriving), sometimes pet food, and its favourite when thriving. Collect it with the 🎁 button on the pet screen. A pet that was away gets its first gift a few hours after it returns.
- **Stable**: the Care center screen now lists all your companions, with a "Take along" button to switch. Only the pet that is with you gets hungry or leaves gifts.
- Five **pet titles** (21 titles in all): Friend of Beasts (pet level 3), Beastmaster (level 5), Name Giver, Companion Collector (own 3), Gift Receiver (10 gifts).

## 1.38.0
- Pet care, phase 3. **Care center** (🏡 button in the pet screen and the Gear screen): leave a companion there while you are away. Its hunger and mood stand still. You pay when you collect it: 30 coins per started day, for 7 days at most. It comes back fed and calm, keeping its bond and name, to your stash.
- **Name Tag** item (900 coins in the shop, and a very rare monster drop while a companion is looked after): gives a companion a name of up to 14 characters. The name shows on the pet screen, in messages, level-up toasts and in fights. A second tag renames.
- A companion at the care center can't be equipped or sold until you collect it.

## 1.37.0
- Pet care, phase 2. **Bond and levels 1–5**: care (patting, feeding, treats, winning fights while the pet is in a good state) builds a bond, at most 25 points a day. The bond gives the pet a level (Wary, Familiar, Friendly, Devoted, Inseparable) and the companion's bonus grows with it (up to +60%). Higher-level pets are also calmer. A level-up is announced.
- **Rare treats** drop from monsters (about 1 in 25, bosses 1 in 4) while a companion is looked after: Honeycomb, Moonfish, Dragon Jerky, Sunleaf. Each pet has a favourite that pleases it most; the journal notes it.
- Fights now matter to the pet: a win cheers it, a defeat upsets it.
- A sulking pet still gives no bonus however high its level.

## 1.36.0
- Dungeon: **pet care** (phase 1). Open it with the 🐾 button on the map or in the Gear screen when a companion is equipped. A companion gets hungry over time (a written status: Starving … Full, Stuffed) and has a mood. Feed it from the bag, pat it, and learn from its reactions what it likes: the journal records what you notice.
- Each companion has its own nature: how much and when it likes to be petted, what it likes or dislikes to eat, how well it handles a big meal. Overfeeding is possible.
- Mood sets the companion's bonus: happy = boosted, calm = normal, restless = halved, sulking = no bonus and fights pay 10% less. Moods recover with time. A companion that was already equipped before this version keeps its old fixed bonus until you open its pet screen or equip it again; from then on its care counts. A companion you equip from now on starts its care at once.
- Shop: five kinds of pet food (Bird Seed, Dried Fish, Smoked Meat, Crunchy Greens, Sweet Nectar) in a new "Pet food" group.
- Pet records are saved only by the phone version; the PC app does not know them.

## 1.35.0
- Dungeon: **Achievements** screen (🏆 button on the map). Lists every honour title with how to earn it and your progress; locked titles keep their name hidden (???). Tap an earned one to wear it.

## 1.34.0
- Four new themes in **More → Appearance**: Comic (thick outlines, hard shadows), Neon (glowing edges), Castle (stone, double borders, gold buttons) and Candy (pastel, round pills). They change the shape of cards and buttons, not only the colours.
- Honour titles: the list shows only the titles you have earned.
- Fix: the progress bar on the study, quiz and sentence screens was drawn dark in every theme.

## 1.33.0
- Dungeon: **honour titles**. Earn them by reaching levels 5/10/20, daily streaks of 5/10/20/50, finishing dungeons, defeating 50/250 monsters and climbing the Endless Tower. Tap the title under your name (map) or next to name and level (gear, stats) to see them all and wear one.
- Shop: **Streak Freeze** (180 coins). Saves your daily streak when you miss a day, used by itself (one per missed day). Buy one per week, carry at most 3.
- Titles and the weekly limit are saved only by the phone version; the PC app does not know them.

## 1.32.0
- Translations are now one JSON file per language (`web/public/i18n/pl.json`, `lt.json`) instead of code. The app downloads only the language it needs, the service worker keeps it on the phone, so later starts make no request, and `app.js` is about 100 kB smaller. A new language is a new file plus one line in `UI_LANGUAGES`.
- A loading screen: if starting takes more than a moment (the first time a language is downloaded) the "Loading…" text becomes silly sayings. Quick starts never see it. The sayings are English for now (see `npm run i18n:missing`).

## 1.31.1
- `npm run i18n:missing` (in `web/`): lists, per menu language, the texts of the code and the dungeon data that have no translation yet, and dictionary lines that nothing uses any more. It changes nothing and does not fail the tests, so a feature can ship in English and be translated in one batch later.

## 1.31.0
- Add words: the prompt now also gives the AI up to 60 cards you already have (random, never the words being added) and asks it to build at least half of the practice sentences from new words mixed with those. Nothing changes for lists shorter than 8 cards. The prompts in `languages/` (shared with the PC app) are unchanged: the note is added by the phone app.

## 1.30.5
- Dungeon screen-reader labels and tooltips are translated: item buttons (name and description), equipment slots, monster pictures (they read the monster's name instead of its internal key).

## 1.30.4
- The ↺ Restart button is removed from the study tools ("Go again" at the end of a list stays).
- The whole dungeon is translated into Polish and Lithuanian: dungeon, room, monster and item names and descriptions, daily twists, monster abilities, fight and reward messages. A test now checks that none is missing. Translation patterns now pick the most specific text first ("Show the {} side first" no longer becomes "Najpierw: Show the English side").

## 1.30.3
- Copy the prompt: the prompt is loaded when the sheet opens (a copy that waited for the network after the tap was refused by some phones), and when a phone still refuses, the text is shown selected to copy by hand.

## 1.30.2
- The Shuffle button is no longer a toggle: every press makes a new shuffled order (kept as before).
- Appearance: one choice among System, Light, Dark, Dungeon, Parchment and Forest (two could be selected at once).

## 1.30.1
- Privacy policy and terms pages (`privacy.html`, `terms.html`) for the Google sign-in consent screen.

## 1.30.0
- Three new styles in More → Appearance: Dungeon (night purple and torch gold, like the dungeon), Parchment (warm paper) and Forest (deep green).
- The site zip now carries the project's Firebase settings.

## 1.29.0
- Accounts with Firebase Authentication: e-mail + password and Google (needs `googleClientId`). One name per account,
  existing names are claimed without losing progress, a "Protect your progress" reminder, Profile -> Account with
  Sign out. New rules: `firestore.rules` (transition) and `firestore.strict.rules`. Polish and Lithuanian texts.

## 1.28.1
- Removed the **Quick 10** button (quick set) from the Study tools of the phone; it made little sense next to the categories, the shuffle and the word list. (The PC app and the deck logic are unchanged.)

## 1.28.0
- **Clearer start screen (phone).** A new name is now asked in two steps instead of "Polish → English": first **I speak** (English / Polski / Lietuvių, the phone's language first, English when the phone's language has no translation), then **I want to learn** with only the languages that exist for it (English speaker: Polish, French; Polish speaker: English; Lithuanian speaker: Latvian). Choosing the language you speak switches the start screen and menus to it straight away. The start screen itself now follows the phone's language. Language buttons (also for a name that has several languages) show the language in big letters and "I speak: …" under it.
- Tests: the names / decks / onlinename / latvian tests follow the new steps; `tests/e2e/i18n.mjs` checks the start screen for Polish, Lithuanian and an unsupported phone language.

## 1.27.0
- **Profile (phone).** *More* starts with a **Profile** row (name · language · level; it says *Back up now!* when a backup is due). The Profile page, with a *‹ More* back button, gathers what belongs to this name and language: name, language, level, menu language, Statistics, *Update words from the repository*, backup (Export / Import) and the danger zone (reset progress, reset dungeon, erase all data). *More* keeps the daily things: Add words, All words, Archived, Failed words, the study switches, theme and About.
- Test: `tests/e2e/profile.mjs`; the backup, decks, names, prompt and i18n tests now go through the Profile row.

## 1.26.0
- **All words (phone).** A small list of every word with its meaning and level icon. Open it with the **☰** button in the Study tools or **More → Cards → All words**. Filter by category (All including archived, To verify, Learning, Almost there, Known, New, Archived, Failed) or by typing part of a word or meaning (accents and capitals ignored). Tap a word to open its card in Study (inside the chosen category, or its own category when *All* is chosen). Long lists show the first 400. The Study tool buttons are a little narrower so that five fit on a small phone.
- Test: `tests/e2e/wordlist.mjs`.

## 1.25.0
- **Shuffle is kept (phone).** The *Shuffle* button now keeps its order per list (All, Learning, …) when you go to another category and back or close the app; new cards go to the end. The button shows as pressed while the list is shuffled; tap it again to go back to the normal order. *Restart* only goes back to the first card.
- **Move the categories.** The *⇅* chip at the end of the category row opens *Order of the categories* (↑ / ↓). The order is saved; the first category is the one shown when the app opens.
- **Shuffle when opening** (More → Study, on by default): at each opening the first category is shuffled again, so the first card is not always the same. Switch it off to keep the list as it was.
- Tests: `tests/order.test.ts`, `tests/e2e/order.mjs`.

## 1.24.1
- **Common words, when the list is used up:** the add button goes away and the tab says so; the usual *Copy the prompt* / paste-the-answer part appears, with a prompt that asks the AI for more very useful everyday words (at the level you set, leaving out the words you already have). Count box = how many words.

## 1.24.0
- **Add words → Common words (phone).** A third tab adds random very common words from a built-in list (`languages/<deck>/common.json`, 53-59 words per deck, with an example sentence; the Polish and French verbs come with their conjugation tables). Choose how many (1-20) and tap *Add random useful words*: only words you don't have, and did not delete, are added, so you can tap again for more. No AI and no connection needed once the list is cached. The prompt parts are hidden on this tab. Polish and Lithuanian menu texts included.
- Tests: `tests/common.test.ts` (selection, and every list passes the same check as an AI answer), `tests/e2e/common.mjs`.

## 1.23.0
- **Menu language (phone).** The menu now speaks the language of the learner: it follows the language the deck's meanings are written in (a Lithuanian speaker learning Latvian gets Lithuanian, a Polish speaker learning English gets Polish, the others English). **More → Menu language** lets you choose *Automatic*, English, Polski or Lietuvių; the app restarts to apply it. The choice is kept on the phone.
- What is translated: tabs, Study / Review / Search, the card menu, quizzes and sentence practice, Add words (with the level texts), More, statistics, grammar table labels and the dungeon screens. Not translated: the game's own item / monster / room names and battle text, error messages for pasted AI words, and the PC app.
- The Polish and Lithuanian texts are in `web/src/i18n/pl.ts` and `lt.ts` (English text is the key); a native check is welcome. New tests: `tests/i18n.test.ts` (engine, same `{}` parts in every language) and `tests/e2e/i18n.mjs`.
- Dungeon texts: "Stat points to spend: 8" / "Points to spend: 2" (wording made translatable).

## 1.22.0
- **New deck: English → Polish** (`en-pl`) for a Polish speaker learning English, A1 starter with 38 cards: greetings and polite phrases, 10 verbs, 14 nouns, 6 adjectives, two example sentences per card and 12 practice sentences. English has no grammar tables here (the grammar quiz says so); cards, examples, sentence practice, audio (English only, on the button) and the dungeon work as in the other decks. The AI prompt for adding words is in `languages/en-pl/prompt.txt` (and the README).
- The welcome screen now offers four languages.

## 1.21.0
- **New Polish starter deck at level A1** (`users/_template/pl-en`, 32 cards): greetings and polite phrases (cześć, dzień dobry, dziękuję, proszę, przepraszam, tak, nie), 9 verbs (być, mieć, mieszkać, jeść, pić, lubić, iść, robić, mówić), 11 nouns, 5 adjectives, with all their forms, two example sentences per card and 13 practice sentences. It replaces the old 20-card starter. Names that already have their words are not affected. The forms passed the program's checks, but a native speaker should read them once.

## 1.20.0
- Phone: **Add words** has two tabs: **My new words** (as before) and **Words by theme** (write a theme and how many words, copy the prompt: the AI chooses the words and writes the sentences and grammar like for your own words; your own words are excluded).
- **Your level (A1 … C2)**: asked when a new name starts (with what each level means; you can skip), changeable in **More → Level**. The prompt then asks for example sentences at that level, and the theme prompt for words that suit it. It is in the backup. Not set = A2-B1 as before.
- The PC app's Add words window is unchanged for now.

## 1.19.0
- **Your words live online, not in git.** The first time the PC syncs a deck it sends the words in `users/<name>/<deck>/` online (all but the starter deck's, about 50 cards per document, with their tables, examples and sentences). A phone with a name that is only online starts from the starter deck and gets the rest by itself (the welcome screen looks online first). `users/*` is now in `.gitignore` (only `users/_template` is tracked) and the site no longer contains the words of any name, only the starter decks. See the README, "Moving away from git for your words".
- The browser tests build their own copy of the site with test names from `web/tests/fixtures/users` (CI runs them before the real build).

## 1.18.0
- **Statistics and the dungeon save follow the name too** (phone and PC). Statistics are counters: every device keeps its own part online and you see the sum, so nothing is counted twice or lost. The dungeon save (and the hero, if none is chosen yet) is one game: the newer save wins, so play on one device at a time. "Reset dungeon progress" also travels.
- PC: **Card → Undo delete** (Ctrl+Z) puts the last deleted card back with its tables, examples and sentences at their old places. A delete (PC and phone) now goes online a few seconds later, so an Undo needs no second trip.
- **Update `firestore.rules`** in the Firebase console (two new fields: `stats`, `dungeon`); until then these two are simply not saved online.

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
