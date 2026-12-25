# Privacy: what personal data the app handles

For the maker (the data controller): a map of every piece of personal data, where it lives, who can see it, how long it stays and how it is erased.
The public texts are `web/public/privacy.html` and `terms.html` (linked from the sign-in screen and More). **Keep them in step with this file and with the code**;
if a feature starts handling new data, update the policy first and its "Last updated" date. This is a working document, not legal advice.

Controller: Jonathan Berrewaerts (Belgium). Processor: Google (Firebase Authentication, Cloud Firestore, Realtime Database, Hosting). Legal basis: the contract made by creating an account
(running the app for the player). Minimum age: 13 (the GDPR age of digital consent in Belgium).

## 1. Inventory

| Data | Personal? | Where | Who can see it | Kept | Erased by "Delete account" |
|---|---|---|---|---|---|
| E-mail address, password hash, Google sign-in id | yes | Firebase Authentication | the maker (console); never other players | until deletion | yes (`deleteAuthAccount`) |
| Account id (`uid`) ↔ name (`profiles`, `names`) | yes | Firestore | the owner; any signed-in account can check whether a name exists | until deletion | yes |
| Words, levels, statistics, dungeon save (`additions…`) | yes (learning data) | Firestore, and the phone | the owner | until deletion | yes |
| Acceptance of the terms (`consents`): version and time | yes | Firestore, and the phone | the owner | until deletion | yes |
| Friends card (`social`): name, level, title, hero look, pet, language and CEFR level, last seen | yes | Firestore | the owner and accepted friends | until deletion | yes |
| Friendship halves (`friends`), blocks (`blocks`) | yes | Firestore | the people concerned (blocks: owner only) | until deletion | yes (both directions) |
| Word challenges (`challenges`) | yes (a card the player chose to send) | Firestore | sender and receiver | until the receiver closes it | yes |
| Online status (`presence`), friend list for it (`friends/<uid>`), duel invitations (`inbox`), duels (`duels`) | yes | Realtime Database | the owner; friends (status only) | status overwritten each minute, removed when hidden; duels are short-lived | status, friend list and own inbox: yes (since 1.91.0). Duel records: not explicitly (they hold names and floors; they are removed when a new duel with the same person starts) |
| Card reports (`reports`): uid, deck, word, note | yes (uid, note) | Firestore | the maker only | as long as needed | **no** (kept for moderation; deleted by the maker) |
| Player reports (`userreports`): uid, target uid and name, reason, note | yes | Firestore | the maker only | as long as needed | **no** (same) |
| Settings, caches, sign-in token | partly | the phone only | the device owner | until the site data is cleared | no (local) |
| IP address and request logs | yes | Firebase Hosting / Google | Google | per Google | no |

Not collected: advertising or analytics identifiers, location, contacts, payment data (there are no payments yet), the player's real name (only the chosen name).
The player's words are **not** sent to any AI service (the AI features are switched off in `web/src/features.ts`; if they are switched on, the policy must say so first).

## 2. Rights and how to meet them

* **Access / copy:** More → backup exports the words, settings, stats, dungeon save and hero as a file; other data on request by e-mail.
* **Rectification:** the player edits his own words and name in the app.
* **Erasure:** More → Profile → Delete account (`deleteAccountData`: Firestore documents, friends data, live data, then the sign-in account). Reports are handled by hand: search the Firebase console for the player's `uid` in `reports` and `userreports` and delete on request.
* **Complaint:** the Belgian Data Protection Authority (gegevensbeschermingsautoriteit.be) or the authority of the player's country.
* **Children:** under 13 not allowed; on a report, delete the account.

## 3. Things to remember

* Nobody can list or search players; a friend request needs the exact name. Do not add a search or a public profile without updating the policy.
* The contact e-mail address in the policy and terms is public. A dedicated address for the app keeps a personal one out of it.
* Rules decide who can read what (`firestore.rules`, `database.rules.json`, see `DATA.md`); a rules change that opens a collection is a privacy change.
* Moderation: the maker reads `reports` and `userreports` in the console; names are filtered on creation (`core/namefilter.ts`), friends can block and report.
* **Terms acceptance:** the sign-in form has a required box ("I am at least 13 years old and I accept the terms and the privacy policy") for "Create account". Anybody else
  (a new Google account, an account from before, or after the texts changed) gets a one-time screen (`termsGate`) before the app opens. The record is `consents/<uid>` (`version`, `at`),
  also kept on the phone and sent again later if it could not be sent. **When you change `terms.html` or `privacy.html` in a way that matters (new data, paid extras, new rules), change the date
  on both pages and `TERMS_VERSION` / `TERMS_DATE_TEXT` in `web/src/core/terms.ts` together** (a test checks that they agree): every player is then asked to accept again. A small wording fix does not need a new version.
* Deleting an account does not erase old duel records or the reports; mention this if asked.
