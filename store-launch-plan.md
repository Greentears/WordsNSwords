# Plan: WordsNSwords in the Play Store / App Store (parked, nothing implemented)

Status: idea only. Today the app is a free PWA on Netlify; added words optionally go to Firebase (name-based, no sign-in).

## Goal
Real users on Android and iPhone, each with their own account and their own words in a database, the 20 starter words per language pair made by AI, grammar and sentences included.

## Costs (estimates, USD, checked Nov 2026, before VAT)
- Fixed: Apple Developer $99/year (~$8/month), Google Play $25 once, domain ~$1/month.
- Firestore: free up to 50k reads + 20k writes per day; beyond that ~$0.03 per 100k reads, ~$0.09 per 100k writes. Storage pennies.
- AI (Claude): Haiku 5.5 $0.10 / $0.50 per million tokens in/out, Sonnet 5.5 $2 / $10. 100 added words (~35k output tokens) is ~$0.02 on Haiku, ~$0.35 on Sonnet.
- Rough monthly total: 1,000 active users $15-30; 10,000 users $60-210; 100,000 users $520-2,000 (AI dominates, Haiku assumed).

## Phases
1. **Decide (before any code)**: free or paid; which language pairs at launch; how many AI words per user per day; GDPR responsibilities (Belgium); whether to publish on one store first (Android is cheaper and easier).
2. **Accounts**: Firebase Authentication (email + password, or Google/Apple sign-in; Apple requires "Sign in with Apple" if other social logins are offered). Replace name-only identity by a user id. Firestore rules: a user reads/writes only `users/{uid}/...`. Password reset by email. In-app "delete my account and data" (required by both stores and GDPR).
3. **Data model**: `users/{uid}/decks/{deck}` for words and added tables, progress and dungeon save in the same place (so a new phone restores everything). Keep offline-first: IndexedDB stays the working copy, Firestore syncs in the background; merge rule for conflicts (union of additions, last-write-wins for progress with timestamps).
4. **Server side AI** (Firebase Cloud Functions, Blaze plan with a card, near-zero cost at low volume): one function "generate words" that holds the Anthropic key, uses the existing per-deck prompts in `languages/<deck>/prompt.txt`, validates the answer with the same checks as the app (`newwords`), and stores the result. Per-user daily limit, Firebase App Check against abuse, budget alert on the cloud account.
5. **Shared dictionary** (biggest saving): cache each generated word per language pair (`dictionary/{pair}/{word}`); the first user pays for the AI, later users get it free; a native speaker can correct an entry once for everyone. Mark entries as "AI" vs "checked".
6. **Starter decks**: generate the 20 words (+sentences, grammar) per language pair once with Sonnet, have a native speaker review, ship as the template (as `users/_template/<deck>` today). No per-user AI call for onboarding.
7. **Packaging**: wrap the PWA with Capacitor for Android and iOS (native shell, push-free). iOS needs a Mac or a cloud build service (Codemagic / EAS free tiers, or ~$30-50/month). Apple can reject thin website wrappers (guideline 4.2): add native touches (offline, haptics, share sheet, proper icon and launch screen).
8. **Store requirements**: privacy policy page, Play "data safety" form, Apple privacy labels, screenshots, descriptions per language, support email, age rating, content rights for the dungeon art and the AI-generated content. New personal Google Play accounts need a closed test with 12 testers for 14 days before production.
9. **Operations**: Firebase budget alerts, crash reporting (Crashlytics, free), analytics (optional, needs consent in the EU), backup/export of Firestore, monitoring of AI cost per day.
10. **Money (optional)**: free tier with a daily AI word limit; paid tier or one-time purchase for more AI words. Stores take 15-30% of in-app purchases.

## Risks and open questions
- AI grammar for Latvian and other smaller languages can be wrong: keep the "check by a native speaker" step and the "AI" label.
- The AI cost grows with added words, not with users: limits and the shared dictionary are the control.
- Moving from name-only identity to accounts means a migration path for existing friends' data (claim a name once with a password).
- Time: the largest cost is the owner's time (accounts, store review rounds, support).

## Suggested order if started
Accounts (2) -> data model (3) -> Android only (7-8) -> server AI with limits (4) -> shared dictionary (5) -> iOS -> payments (10).
