// Translating the menus with the built-in AI (core/aitranslate.ts) behind the waiting screen. Switched off until the AI exists.
import { translateMenus, aiTranslateAvailable, cleanMenu } from "../core/aitranslate";
import { sharedId, sharedStore } from "../core/shared";
import { aiLanguage, aiProvider } from "../core/aidecks";
import { hasDict, isShippedLang, registerGenerated } from "../i18n";
import { kvGet, kvSet } from "../store";
import { waitingScreen } from "./waiting";

export const dictKey = (lang: string): string => `ui-dict:${lang}`;
interface Kept { dict: Record<string, string>; name: string; complete: boolean }

let sources: string[] | null = null;
/** The English texts of the app: the keys of the biggest dictionary we ship. */
export async function sourceTexts(fetchFn: typeof fetch = (...a) => fetch(...a)): Promise<string[]> {
  if (sources) return sources;
  const res = await fetchFn("i18n/fr.json");
  if (!res.ok) throw new Error("no texts");
  sources = Object.keys(await res.json());
  return sources;
}

/** Does this language still need its menus translated? (not shipped, and nothing complete kept on the phone) */
export async function menusNeedTranslation(lang: string): Promise<boolean> {
  if (!lang || isShippedLang(lang) || !aiLanguage(lang)) return false;
  if (hasDict(lang)) { const kept = await kvGet<Kept>(dictKey(lang)); return !kept?.complete; }
  const kept = await kvGet<Kept>(dictKey(lang));
  return !kept?.complete;
}

/** Translate the menus into `lang` with the waiting screen in `into`. true when every text is translated (or nothing was needed). */
export async function translateMenusWithScreen(lang: string, into: HTMLElement): Promise<boolean> {
  const provider = aiProvider();
  if (!aiTranslateAvailable()) return false;
  const name = aiLanguage(lang)?.name ?? lang;
  let texts: string[];
  try { texts = await sourceTexts(); } catch { return false; }
  const kept = await kvGet<Kept>(dictKey(lang));
  // somebody made it before: the database first, so no AI credit is spent
  const id = sharedId("menu", lang), store = sharedStore();
  const shared = store ? cleanMenu(texts, await store.get(id)) : {};
  const have = { ...(kept?.dict ?? {}), ...shared };
  if (texts.every((x) => have[x] !== undefined)) { await kvSet(dictKey(lang), { dict: have, name, complete: true } satisfies Kept); registerGenerated(lang, name, have); return true; }
  if (!provider) {   // the database has only a part (or nothing) and there is no AI: keep what there is
    if (Object.keys(have).length) { await kvSet(dictKey(lang), { dict: have, name, complete: false } satisfies Kept); registerGenerated(lang, name, have); }
    return false;
  }
  const wait = waitingScreen(into, () => { /* the loop sees the signal */ });
  const result = await translateMenus({ language: lang, provider, texts, have, signal: wait.signal,
    save: async (dict) => { await kvSet(dictKey(lang), { dict, name, complete: false } satisfies Kept); registerGenerated(lang, name, dict); },
    onProgress: (done, total) => { wait.note(""); wait.progress(done, total); },
    onRetry: () => wait.note("Trying again…") });
  wait.close();
  const complete = result.missing === 0;
  if (Object.keys(result.dict).length) { await kvSet(dictKey(lang), { dict: result.dict, name, complete } satisfies Kept); registerGenerated(lang, name, result.dict); }
  if (complete && store) await store.submit(id, result.dict);   // offered to everybody once the owner approves it
  return complete;
}
