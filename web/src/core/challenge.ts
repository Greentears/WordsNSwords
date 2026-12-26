// A word challenge: you ask your AI for 3 useful words for a friend's level, pick one and send it. Nothing here talks to the network.
import { isLevel, levelText, withLevel } from "./prompt";
import { sanitize } from "./newwords";

/** Topics the three words are spread over, so that two challenges do not give the same kind of word. */
export const TOPICS = ["home and family", "food and drink", "work and study", "travel and places", "feelings and personality", "health and the body", "shopping and money",
  "nature and weather", "time and plans", "communication and opinions", "hobbies and free time", "town and transport"];

export function pickTopics(n = 3, rnd: () => number = Math.random): string[] {
  const pool = [...TOPICS];
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  return pool.slice(0, n);
}

/** What replaces the word list in the prompt. A friend with no level gets words between A2 and B1. */
export function challengeRequest(o: { language: string; level: string; topics: string[] }): string {
  const level = isLevel(o.level) ? `level ${levelText(o.level)}` : "a level between A2 (elementary) and B1 (intermediate)";
  return [
    `(There is no word list this time: YOU choose the words.) Choose exactly 3 ${o.language} words, suited to a learner at ${level}.`,
    `They are a gift for a friend who learns ${o.language}: pick useful, common words that learner is likely to meet, not the very first basics. Give each in its dictionary form, no duplicates, and take one word from each of these topics: ${o.topics.join("; ")}.`,
    "Never choose rude, offensive or sensitive words.",
    "Then treat the words you chose exactly as if I had typed them in this list, and apply every rule above to them.",
  ].join("\n");
}

/** The whole prompt: the deck's prompt with the request in place of the word list. */
export function challengePrompt(basePrompt: string, o: { language: string; level: string; topics: string[] }): string {
  return withLevel(basePrompt, o.level).replace("{WORDS}", () => challengeRequest(o));
}

/** The first card of an answer (what the receiver sees before accepting). */
export function previewOf(data: string): { word: string; translation: string; sentence: string; sentence_translation: string } | null {
  try {
    const w = ((JSON.parse(data) as { words?: unknown[] }).words ?? [])[0] as Record<string, unknown> | undefined;
    if (!w || typeof w.word !== "string" || typeof w.translation !== "string") return null;
    const cut = (x: unknown) => sanitize(String(x ?? "")).slice(0, 300);
    return { word: cut(w.word), translation: cut(w.translation), sentence: cut(w.sentence), sentence_translation: cut(w.sentence_translation) };
  } catch { return null; }
}

/** The answer with the sender's name put on its card, so the card can be marked "From Ann" once it is added. */
export function withSender(data: string, name: string): string | null {
  try {
    const j = JSON.parse(data) as { words?: Record<string, unknown>[] };
    if (!Array.isArray(j.words) || !j.words.length) return null;
    j.words = j.words.map((w) => ({ ...w, from: name.slice(0, 40) }));
    return JSON.stringify(j);
  } catch { return null; }
}
