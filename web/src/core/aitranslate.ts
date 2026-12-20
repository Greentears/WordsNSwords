/**
 * The menus in a language the app has no translation for, written by the built-in AI (not available yet: features.aiTranslate).
 *
 * The app's texts are English (they are the keys of public/i18n/fr.json). They are sent in requests of 40; every answer is
 * checked (all texts there, same `{}` parts) and only the good translations are kept, so a bad answer never breaks a menu:
 * a text without a translation simply stays English. What is written is kept on the phone after every request, so a stop
 * (or a closed app) loses nothing and the next try only asks for what is missing.
 */
import { features } from "../features";
import { aiLanguage, aiProvider, type AiProvider } from "./aidecks";
import { sharedStore } from "./shared";

export const aiTranslateAvailable = (): boolean => features.aiTranslate && (aiProvider() !== null || sharedStore() !== null);
export const TEXTS_PER_REQUEST = 40;

const placeholders = (s: string): number => (s.match(/\{\}/g) ?? []).length;

export function translatePrompt(languageName: string, texts: string[]): string {
  return `Translate the texts of a language-learning app's menus, buttons and messages from English into ${languageName}.

Rules:
- Answer with ONE JSON object and nothing else (you may put it in one \`\`\`json code block). Its keys are the English texts EXACTLY as given below, its values are the ${languageName} translations.
- Keep every "{}" exactly as it is, the same number of times (it stands for a number or a name that is put there later). It may move to where ${languageName} needs it.
- Keep leading and trailing symbols and emoji, line breaks (\\n) and punctuation style. Do not translate "WordsNSwords", names of letters like "A1" or "B2", or file names.
- Short button texts stay short. Write the way a friendly app writes to a learner: natural, not word for word.
- Use only straight double quotes in the JSON, and escape any double quote inside a text.

TEXTS:
${JSON.stringify(texts, null, 1)}`;
}

/** The JSON object in an AI answer (a code fence or text around it is fine), or null. */
export function parseObject(answer: string): Record<string, unknown> | null {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(answer);
  const body = (fenced ? fenced[1] : answer).trim();
  const start = body.indexOf("{"), end = body.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try { const o = JSON.parse(body.slice(start, end + 1)); return o && typeof o === "object" && !Array.isArray(o) ? o as Record<string, unknown> : null; } catch { return null; }
}

/** The good translations of an answer, and what was wrong with the others. */
export function checkTranslations(texts: string[], answer: Record<string, unknown> | null): { good: Record<string, string>; problems: string[] } {
  const good: Record<string, string> = {}, problems: string[] = [];
  if (!answer) return { good, problems: ["the answer is not a JSON object"] };
  for (const text of texts) {
    const v = answer[text];
    if (typeof v !== "string" || !v.trim()) problems.push(`missing: ${JSON.stringify(text)}`);
    else if (placeholders(v) !== placeholders(text)) problems.push(`the number of "{}" differs in ${JSON.stringify(text)}`);
    else good[text] = v;
  }
  return { good, problems };
}

/** A menu translation that came from outside (the shared database): only texts we know, with the same `{}` parts. */
export function cleanMenu(texts: string[], data: unknown): Record<string, string> {
  if (!data || typeof data !== "object" || Array.isArray(data)) return {};
  return checkTranslations(texts, data as Record<string, unknown>).good;
}

export interface TranslateOptions {
  language: string;                 // code, e.g. "es"
  provider: AiProvider;
  texts: string[];                  // the English texts
  have?: Record<string, string>;    // translations kept from an earlier try: only the rest is asked
  /** Called with everything translated so far after every request (keep it on the phone here). */
  save?: (dict: Record<string, string>) => Promise<void> | void;
  retries?: number;
  onProgress?: (done: number, total: number) => void;
  onRetry?: (attempt: number) => void;
  signal?: AbortSignal;
}
export interface TranslateResult { dict: Record<string, string>; missing: number; stopped: "done" | "cancelled" | "unavailable" }

export async function translateMenus(o: TranslateOptions): Promise<TranslateResult> {
  const name = aiLanguage(o.language)?.name ?? o.language;
  const dict: Record<string, string> = { ...(o.have ?? {}) };
  const todo = o.texts.filter((x) => dict[x] === undefined);
  const chunks: string[][] = [];
  for (let i = 0; i < todo.length; i += TEXTS_PER_REQUEST) chunks.push(todo.slice(i, i + TEXTS_PER_REQUEST));
  const retries = o.retries ?? 2;
  const left = () => o.texts.filter((x) => dict[x] === undefined).length;
  o.onProgress?.(0, chunks.length);
  for (let i = 0; i < chunks.length; i++) {
    if (o.signal?.aborted) return { dict, missing: left(), stopped: "cancelled" };
    let pending = chunks[i];
    for (let attempt = 0; attempt <= retries && pending.length; attempt++) {
      let answer: string;
      try { answer = await o.provider.complete(translatePrompt(name, pending), o.signal); }
      catch { return { dict, missing: left(), stopped: o.signal?.aborted ? "cancelled" : "unavailable" }; }
      const r = checkTranslations(pending, parseObject(answer));
      Object.assign(dict, r.good);
      pending = pending.filter((x) => dict[x] === undefined);
      if (pending.length && attempt < retries) o.onRetry?.(attempt + 1);
    }
    await o.save?.(dict);
    o.onProgress?.(i + 1, chunks.length);
  }
  return { dict, missing: left(), stopped: "done" };
}
