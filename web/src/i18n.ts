// The language of the menus. Texts are written in English in the code; `t(text)` gives the translation when there is one.
//  * Exact texts are looked up as they are ("Add words").
//  * Texts with a changing part use `{}` in the dictionary ("Restored {} cards."): the parts are put into the translation as
//    {1}, {2} … (or {} in order), and a part that is itself a known text ("Polish", "To verify") is translated too.
//  * Leading symbols (🔴, ✎, ●) stay as they are.

/** A language code: the four the app ships ("en", "pl", "lt", "fr") or one the built-in AI translated the menus into. */
export type UiLang = string;
export const UI_LANGUAGES: Record<string, string> = { en: "English", pl: "Polski", lt: "Lietuvių", fr: "Français" };
const DICTS: Record<string, Record<string, string>> = {};
/** Languages the AI translated the menus into (kept on the phone): name for the pickers. */
const generated = new Map<string, string>();
export const uiLangName = (code: string): string => UI_LANGUAGES[code] ?? generated.get(code) ?? code;
export const isShippedLang = (code: string): boolean => code in UI_LANGUAGES;
/** Where AI translations are kept (the phone's storage; set by the app). */
export interface DictCache { load(lang: string): Promise<{ dict: Record<string, string>; name: string } | undefined>; }
let cache: DictCache | null = null;
export function setDictCache(c: DictCache | null): void { cache = c; }
/** Use a translation made by the AI (and keep it known as a menu language). */
export function registerGenerated(lang: string, name: string, dict: Record<string, string>): void { generated.set(lang, name); registerDict(lang, dict); }
/** Use these translations for `lang` (what `ensureDict` does with a downloaded file; the tests use it directly). */
export function registerDict(lang: UiLang, dict: Record<string, string>): void { DICTS[lang] = dict; if (lang === current) patterns = null; }
export const hasDict = (lang: string): boolean => lang === "en" || lang in DICTS;
/** Make sure the translations of `lang` are loaded: false when they could not be (the menus then stay in English). */
export async function ensureDict(lang: UiLang, fetchFn: typeof fetch = (...a) => fetch(...a)): Promise<boolean> {
  if (lang === "en" || DICTS[lang]) return true;
  if (!isShippedLang(lang)) {                       // a language the AI translated the menus into earlier
    const kept = await cache?.load(lang).catch(() => undefined);
    if (!kept) return false;
    registerGenerated(lang, kept.name, kept.dict);
    return true;
  }
  try {
    const res = await fetchFn(`i18n/${lang}.json`);
    if (!res.ok) return false;
    const dict = await res.json();
    if (typeof dict !== "object" || dict === null || Array.isArray(dict)) return false;
    registerDict(lang, dict as Record<string, string>);
    return true;
  } catch { return false; }
}

let current: UiLang = "en";
export const uiLang = (): UiLang => current;
export const isUiLang = (v: unknown): boolean => typeof v === "string" && (v in UI_LANGUAGES || generated.has(v));
export function setUiLang(lang: UiLang): void { current = lang; patterns = null; misses.clear(); }

/** The menu language a deck suggests: the language its meanings are written in ("pl-en" -> English, "en-pl" -> Polish). */
export function langOfDeck(deckId: string): UiLang {
  const meant = deckId.split("-")[1];
  return isUiLang(meant) ? meant : "en";
}
/** The language of the phone, used before a deck is chosen. */
export function langOfBrowser(): UiLang {
  const l = (typeof navigator !== "undefined" ? navigator.language : "").slice(0, 2).toLowerCase();
  return isUiLang(l) ? l : "en";
}

interface Pattern { re: RegExp; to: string; weight: number }
let patterns: Pattern[] | null = null;
const misses = new Set<string>();
/** Texts that were asked for but have no translation (for tests). */
export const missingTexts = (): string[] => [...misses];

function build(): Pattern[] {
  const out: Pattern[] = [];
  for (const [from, to] of Object.entries(DICTS[current] ?? {})) {
    if (!from.includes("{}")) continue;
    // a changing part cannot reach over the end of a sentence (". "), except the very last part of the text
    const pieces = from.split("{}").map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
    const inner = "((?:(?![.!?]\\s).)+?)";
    let src = pieces[0];
    for (let i = 1; i < pieces.length; i++) src += (i === pieces.length - 1 && pieces[i] === "" ? "(.+?)" : inner) + pieces[i];
    const re = new RegExp("^" + src + "$", "s");
    out.push({ re, to, weight: from.replace(/\{\}/g, "").length });
  }
  return out.sort((a, b) => b.weight - a.weight);       // the most specific text first ("Show the {} side first" before "{} first")
}

function lookup(text: string, depth: number): string | null {
  const dict = DICTS[current] ?? {};
  const exact = dict[text];
  if (exact !== undefined) return exact;
  if (depth > 2) return null;
  patterns ??= build();
  for (const p of patterns) {
    const m = p.re.exec(text);
    if (!m) continue;
    const parts = m.slice(1).map((x) => translate(x, depth + 1));
    let i = 0;
    return p.to.replace(/\{(\d*)\}/g, (_s, n: string) => parts[(n ? Number(n) : ++i) - 1] ?? "");
  }
  return null;
}

function translate(text: string, depth: number): string {
  const lead = /^[^\p{L}\p{N}]*/u.exec(text)![0];
  const rest = text.slice(lead.length);
  if (!rest) return text;
  const hit = lookup(rest, depth);
  if (hit !== null) return lead + hit;
  if (rest.includes(" · ")) return lead + rest.split(" · ").map((x) => translate(x, depth + 1)).join(" · ");   // "A: 1 · B: 2"
  if (depth < 2 && /\s\(/.test(rest)) return lead + rest.split(/\s(?=\()|(?<=\))\s/).map((x) => translate(x, depth + 1)).join(" ");   // "Streak: 3 days (today's reward +20%)"
  if (depth < 2) {                                                // several sentences: "Correct! You dealt 4 damage. The Goblin is defeated!"
    const sentences = rest.split(/(?<=[.!?])\s+/);
    if (sentences.length > 1) return lead + sentences.map((x) => translate(x, depth + 1)).join(" ");
  }
  if (/\p{L}{3}/u.test(rest)) misses.add(text);
  return text;
}

/** The text in the menu language (the text itself when there is no translation). */
export function t(text: string): string {
  return current === "en" || !text ? text : translate(text, 0);
}
