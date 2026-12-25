# Releasing and publishing

Two jobs: **make a release** (version, changelog, tests, zips) and **publish** (site, rules). They are separate on purpose:
the site can be published by the pipeline, the Firebase rules never are.

## 1. Version numbers

`VERSION` (root) is the only place to change it: `x.y.z` (x = rebuilds the game or breaks old saves, y = big feature, z = small change).
It appears in the PC window title and in the phone under **More → About** (injected at build time as `__APP_VERSION__`).
Every change: raise it and add a section **above** the previous one in `CHANGELOG.md` (`## 1.90.0`, bullets in plain English for players).

The service worker has its own hash (a 10-character hash of all site files, `web/tools/build.mjs`): the phone detects a new site by that, not by the number.

## 2. Making a release (the checklist)

1. Bump `VERSION`; add the `CHANGELOG.md` section.
2. Replace the old version in the golden files (they contain it):
   `sed -i 's/<old>/<new>/' web/tests/sprite_golden.json web/tests/dungeon_golden.json web/tests/golden.json`
3. From `web/`: `npx tsc --noEmit` and `npm test` (unit tests, TypeScript against Python results).
4. From the root: `python3 -m pytest -q desktop/tests`.
5. From `web/`: `npm run e2e` (39 browser tests with an emulated phone; about 3-5 minutes; it builds its own copy with fake names).
6. From `web/`: `npm run build` — the real site in `web/dist` (do this **after** e2e, which overwrites `dist` with its fixture build).
7. Zip the project and the site:
   * `zip -qr WordsNSwords_<v>.zip . -x "local/*" "*/node_modules/*" "node_modules/*" "*__pycache__*" ".git/*" "web/dist/*" ".pytest_cache/*" "*/.pytest_cache/*"`
   * `(cd web/dist && zip -qr ../../WordsNSwords_site_<v>.zip .)`

New UI text needs entries in `web/public/i18n/pl.json`, `lt.json` and `fr.json` (the English text is the key; `{}` marks a changing part). The unit tests require
identical `{}` counts, identical Polish/Lithuanian key sets and French as a superset.

After a **game rule change** in Python: `cd web && python3 tools/export_dungeon_data.py && python3 tools/make_dungeon_golden.py`, then `npm test`.
**Warning:** `export_dungeon_data.py` overwrites `web/src/dungeon/data.json` and does not know the web-only items and monsters; re-merge them or do not run it.

## 3. Publishing the site

The workflow `.github/workflows/firebase-hosting.yml` runs on every push to `main`/`master` (and by hand): install tools → `npm audit` (informational) →
Python tests → unit tests → type check → browser tests → `npm run build` → **SBOM** (CycloneDX JSON for the web build tools and the PC app's Python packages, kept as the run's `sbom` artifact for 90 days; it never blocks a deploy) → deploy to Firebase Hosting channel `live` (project `wordsnswords`,
secret `FIREBASE_SERVICE_ACCOUNT_WORDSNSWORDS`). A failing test stops the deploy.
The web install uses `npm ci` when `web/package-lock.json` is committed (reproducible), otherwise `npm install`.

By hand: `firebase login`, `cd web && npm install && npm run build`, then from the root `firebase deploy --only hosting`. Or upload the contents of the site zip.
Hosting settings are in `firebase.json`: security headers on everything, `no-cache` for html/js/css/json, one day of caching for art and icons.
The `Content-Security-Policy-Report-Only` header only reports: look at the browser console on the live site before making it enforcing.

Players get a new site automatically: the app checks when it opens, when it comes back to the front and when the phone reconnects, and offers "Update" (More → About → Check for updates does it on request).
The old version keeps running until the player taps Update or reopens the app.

## 4. Publishing the rules (manual, never automatic)

| File | Where | When |
|---|---|---|
| `firestore.rules` (transition) | Firebase console → Firestore → Rules, or `firebase deploy --only firestore:rules` | after any change of it |
| `firestore.strict.rules` | same | only when **all** players have accounts |
| `database.rules.json` | Realtime Database → Rules, or `firebase deploy --only database` | after any change |

A new collection in the app does not work until its rules are published (writes are refused). See `DATA.md`.

## 5. Secrets and things that must never be committed

* `firebase-debug.log` (it contained an OAuth token once: revoke it if it ever leaks), service-account JSON keys, `.env` files.
* Real players' words (`users/<name>/` other than `_template`) are not put on the site by the build.
* If GitHub blocks a push for a secret, **do not use the "allow secret" link**: remove the secret from the history and revoke it.
* The Firebase web API key in `web/public/firebase-config.json` is public by design, but should be restricted to the site's address in Google Cloud Console.

## 6. One-time and occasional tasks

* Google sign-in: add `https://wordsnswords.web.app` and `https://wordsnswords.firebaseapp.com` to the OAuth client's authorized JavaScript origins.
* Art: `python3 tools/import_art.py <folder>` (see README "Artwork"); it never changes the originals.
* The Dungeon guide tables: `python3 tools/make_dungeon_doc.py`.
