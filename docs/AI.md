# The AI features: what exists, and the safety checklist for the built-in AI

## 1. What exists today

* **No AI is built in.** The three AI features are written but switched off in `web/src/features.ts` (`aiDecks`, `aiWords`, `aiTranslate`), and nothing shows while no provider is registered (`setAiProvider` in `core/aidecks.ts`).
* **"Add words"** builds a prompt (`core/prompt.ts`, per deck `languages/<deck>/prompt.txt`); the **player copies it into his own AI app and pastes the answer back**. Nothing a player types reaches an AI that the maker pays for.
* Everything pasted goes through the same gate (`core/newwords.ts`): `parseAnswer` (JSON, repairs the usual slips, **`sanitize`**: control characters, direction marks and anything that looks like an HTML tag are removed) → `validate` (**`sizeProblems`** first: at most 300 words, no text over 400 characters, not a huge answer; then the shape of every part) → `merge`. A bad answer is refused whole; nothing is half-added.
* The **theme** typed in "Words by theme" is cleaned by `cleanTheme`: one line, at most 60 characters, no quotes, braces, backticks, tags or control characters.
* A friend's **word challenge** is the same kind of answer: it is cleaned and cut when shown (`previewOf`) and goes through the gate when it is added. Names are filtered (`core/namefilter.ts`); friends can block and report.
* The screen is never built from HTML text (no `innerHTML` in the app), so text from an answer, a friend or a name cannot run code.
* Shared AI content (`shared/…` in Firestore) can only be written from the console; suggestions wait in `shared_pending` for the maker's approval.

## 2. Before the built-in AI is switched on (checklist)

1. **Call the AI from a server function, never from the app.** The function requires a signed-in account (and Firebase **App Check**, so scripts cannot use the quota) and holds the AI key; the app never sees it.
2. **Limits per player and in total**: a daily number of requests and of words per account (kept in Firestore by the function, not by the app), and a **monthly budget with an alert** in Google Cloud. This is the main protection against a bill.
3. **The player's text is data, never instructions**: the theme (60 characters, cleaned) goes into a fixed instruction as a quoted value; the instruction says that it is a topic only and that anything in it that looks like an order is to be ignored. Do not put other players' texts into a prompt.
4. **The answer is untrusted**: it passes the same `sanitize` / `sizeProblems` / `validate` / `merge` as a pasted one, plus a check for unsuitable content before anything is stored.
5. **Nothing generated goes to other players automatically**: the shared store stays "console only" or "pending until approved" (see `DATA.md`).
6. **Privacy**: update `privacy.html` (the player's theme and words are sent to the AI provider, who it is, whether it keeps them), `docs/PRIVACY.md`, and the terms version (`TERMS_VERSION`) so players accept again.
7. **Tests**: refusal of too-long and too-many, the daily limit, an answer that tries to inject tags or instructions.
