# Data, accounts and sync

Where every piece of data lives, who can read or change it, and how two devices end up with the same cards.
Written from the code (`web/src/repo.ts`, `store.ts`, `sync.ts`, `core/cloud.ts`, `core/account.ts`, `core/friends.ts`, `core/presence.ts`)
and the rules files (`firestore.rules`, `firestore.strict.rules`, `database.rules.json`). The rules files are the truth for access.

## 1. The four places data lives

| Place | What | Who sees it |
|---|---|---|
| **The site** (`web/dist`, built from the repo) | the app, the **starter decks** (`users/_template/<deck>/…`), `users/index.json`, `languages/<deck>/` (AI prompt and common-word bank), art, translations | everyone (it is a public website) |
| **The phone** (IndexedDB, fallback `localStorage`, fallback memory) | your cards with levels, your settings, statistics, dungeon save, the sign-in token | only that browser |
| **Firestore** (project `wordsnswords`, plain REST calls) | the online copy of a name's additions, progress, stats and dungeon; accounts; friends; reports | see section 4 |
| **Realtime Database** | who is online, tower-duel invitations and floors (short-lived) | friends only |

The repo's own `users/<name>/<deck>/` folders are for the PC app and for tests. **Real players' words are not put on the site**:
the build copies only `users/_template` (the starter decks) so a name's words stay private (`web/tools/build.mjs`). The browser tests
add fake names through `USERS_DIR`.

## 2. On the phone

`store.ts` is a small key-value store: IndexedDB database `flashcards-web`, store `kv`; if that fails `localStorage` (keys start `fc:`);
if that fails a plain in-memory map. Keys (a name is a lower-case slug such as `devoriah`, a deck is `<learned>-<spoken>`, e.g. `fr-en`):

| Key | Content |
|---|---|
| `settings` | theme, menu language, order of the Study categories, toggles (shared by all names) |
| `auth`, `profile/<uid>` | the sign-in session and which name the account has |
| `device` | a random id of this phone (statistics are kept per device) |
| `u/<name>/<deck>/words` | the cards (word, translation, sentence, level, fails, extras such as the word lists) |
| `u/<name>/<deck>/source` | the folder the cards came from (the name's own folder or the starter deck, with the level) |
| `…/additions`, `…/ops` | words added with AI, and the log of deleted / edited cards |
| `…/stats`, `…/statsOthers` | counters of this device and of the other devices |
| `…/dungeon`, `…/dungeonT` | the dungeon save and its time stamp |
| `…/meta`, `…/level`, `…/orders`, `…/pt` | last backup time, chosen CEFR level, kept shuffled orders, per-card change times |
| `u/<name>/hero` (and gender) | the hero's look |
| `reports` | "report a mistake" notes waiting to be sent |
| `dict/<id>`, `ui-dict:<lang>` | caches (AI dictionary entries, menu translations) |

**Card levels.** `null` = new, `0` To verify, `1` Learning, `2` Almost there, `3` Known, `4` Archived (only a Known card can be archived).
Each card also has a `fails` counter. Lists a card belongs to are kept in its `extra.lists`.

## 3. First start of a name and a deck

1. The app reads `users/index.json` (written at build time) to see which decks a name has on the site.
2. A name with no cards yet gets a **starter deck** from `users/_template/<deck>/`: A1 is the folder itself; A2, B1, B2 are the subfolders
   `a2/`, `b1/`, `b2/`; a level falls back to the nearest list below it that the deck has (`repo.ts` `starterFolders`).
3. The cards are copied to the phone. The grammar tables (`verbs.json`, `nouns.json`, `adjectives.json`), `examples.json` and
   `sentences.json` are **not** copied: they are read from the site each time and merged with the words added on the phone (`core/derive.ts`).
4. Grammar tables exist only for decks whose learned language is Polish, French, Latvian, Dutch, Japanese or Korean; the other languages
   have cards, examples and sentences only.

## 4. Online: Firestore

Everything is plain REST (no Firebase library). The web API key in `firebase-config.json` is public by design; **the Firestore rules are what protect the data**.
Each rules file is published by hand in the Firebase console (Firestore → Rules → Publish). Realtime Database rules (`database.rules.json`) likewise.

### 4.1 Rules files

* `firestore.rules` = **transition rules**: documents of a name that nobody has claimed yet (no `owner` field) stay open, so nobody loses
  data while players move to accounts. Documents with an owner can only be read or written by that account.
* `firestore.strict.rules` = the same, but **every** access needs a signed-in owner. Publish it when everybody has signed in.
  The only differences are in `additions` (see the diff of the two files).

### 4.2 Collections

| Collection / document | Content | Access |
|---|---|---|
| `additions/<name>__<deck>` | the list: `parts` (ids), `ops`, `progress`, `stats`, `dungeon`, `updated`, `owner` | one document by exact name; **no listing**; owner only once claimed |
| `additions/<name>__<deck>__p<hash>` | one part = one checked AI answer (immutable, the id is a hash of the content) | same |
| `names/<slug>` | who owns a name: `{uid, name}`, created once, first come first served | any signed-in account can read one; create by the future owner; delete by the owner |
| `profiles/<uid>` | which name an account has (**one name per account**) | only that account |
| `consents/<uid>` | which version of the terms the account accepted and when (`version`, `at`) | owner only (read, write, delete) |
| `reports/<uid>__…` | "report a mistake" on a card | create-only; read in the Firebase console |
| `userreports/<uid>__…` | "report this player" | create-only; console |
| `shared/<kind>__<key>` | what the built-in AI wrote once, for everybody (off: `features.ts`) | read by signed-in accounts; written only from the console |
| `shared_pending/…`, `shared_reports/…` | suggestions and complaints about shared items | create-only; console |
| `dictionary/<id>` | shared AI dictionary | read-only for apps |
| `friends/<uid>__<otherUid>` | one person's half of a friendship; both halves = friends | each side reads its own halves and those pointing at it |
| `social/<uid>` | the card friends see (name, level, title, hero look, pet, what is learned, last seen) | the owner and accepted friends only |
| `blocks/<uid>__<otherUid>` | players you blocked | owner only |
| `challenges/<from>__<to>` | one card sent to a friend; one pending per pair | the two players |

Size limits are enforced by the rules (for example the `additions` fields are each limited to between 20 000 and 600 000 characters; a challenge to 8 kB).
Documents may only contain the listed fields.

### 4.3 Realtime Database (`database.rules.json`)

* `presence/<uid>`: `{t, on, f}` — the database's own clock, the activity (`study|review|dungeon|tower|duel|other`) and the tower floor.
  A phone writes about once a minute while the app is open; "online" means the last write is under 2.5 minutes old. "Appear offline" writes nothing.
  Readable by the owner and by the friends listed in `friends/<uid>` (the owner writes that list).
* `inbox/<to>/<from>`: a duel invitation. The sender must be in the receiver's friend list.
* `duels/<id>` (`<uidA>__<uidB>`): state `invited → go | declined`, and each player's floor (can rise by at most 1 per write, at most every 2.5 s).

### 4.4 What a stranger can and cannot do

* Cannot list names, cards or players; can only fetch a document whose exact id they know, and only if it is unowned (transition) or theirs.
* A signed-in account can check whether a name exists (`names/<slug>`), send friend requests (needs a real name of its own), and write its own reports.
* Friends see only the `social` card. Words, progress and dungeon saves are never shared with friends.

## 5. Accounts and names

* An account (Google or e-mail, `core/auth.ts`) takes **one name**. `claimName` (`core/account.ts`): check the account has no other name,
  reserve `names/<slug>` (fails with "taken" if another account was first), write `profiles/<uid>`, then **stamp** the name's existing
  documents with `owner = uid` so only this account can use them.
* "Delete the account and everything stored online" removes the documents and frees the name (`deleteNameDocs`, `deleteFriendData`).
* Names are lower-case slugs ("Devoriah" → `devoriah`); the same slug is the folder name in `users/`.

## 6. Sync: how two devices become the same

`sync.ts` runs a sync at start, after changes (about 20 s later, many changes become one sync) and on demand. `syncOnline` (`core/cloud.ts`):

1. Download the manifest (`additions/<name>__<deck>`). If it cannot be read completely, **nothing changes** and the status is "waiting".
2. Download only the **parts** (added words) this phone lacks. A part's id is a hash of its content, so a part is never edited, only added.
3. **Merge**, each kind of data with its own rule so that nothing is lost:
   * additions: the union of both lists;
   * ops (delete / edit / restore of cards): an append-only log; the entry with the **latest time** wins for each card; a deleted card does not come back from the site or the online copy;
   * progress (level, fails, word lists of each card): the **newer change per card** wins (ties are broken the same way on every device);
   * statistics: each device keeps its own counters online; what you see is the **sum of all devices**;
   * dungeon save: **the newer save wins** (play on one device at a time).
4. Upload what is only here (new parts first, then the manifest). If something could not be sent the status stays "waiting" and it is retried later.

Backup export/import (`core/backup.ts`) holds words, settings, stats, the dungeon save and hero, the added words and the ops, so a restore loses nothing; a plain PC `words.json` can be imported too.

## 7. Things that are easy to get wrong

* Changing a rules file in the repo does **nothing** until it is published in the Firebase console.
* Never publish `firestore.strict.rules` while some players still use unclaimed names: they would be locked out of their online copy.
* The site zip contains only starter decks; do not add real users' words to `users/_template`.
* Deck ids are `<learned>-<spoken>` (`ko-en` = learn Korean, you speak English).
* The Firebase debug log and service-account keys must never be committed.
