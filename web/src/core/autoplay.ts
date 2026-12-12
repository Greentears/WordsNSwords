// Hands-free sentence practice: say each sentence, a short pause, show and say its translation, a longer pause, the next one.
// The speaking and waiting are passed in, so the order and the stopping are tested without a phone.
import type { SpeakResult } from "./speech";

export const PAUSE_BEFORE_TRANSLATION = 1500;   // ms
export const PAUSE_BETWEEN = 2500;              // ms (shorter pauses are hard to follow, longer ones make it drag)

export interface AutoplayEnv {
  count: number;
  start: number;
  speakSentence(i: number): Promise<SpeakResult>;
  /** null when this phone has no voice for the translation: it is then only shown, not read */
  speakTranslation: ((i: number) => Promise<SpeakResult>) | null;
  sleep(ms: number): Promise<void>;
  cancelled(): boolean;
  phase(i: number, phase: "listen" | "reveal"): void;
}
export type AutoplayEnd = { state: "done" } | { state: "cancelled"; at: number } | { state: "failed"; at: number; why: SpeakResult };

export async function runAutoplay(env: AutoplayEnv): Promise<AutoplayEnd> {
  for (let i = env.start; i < env.count; i++) {
    if (env.cancelled()) return { state: "cancelled", at: i };
    env.phase(i, "listen");
    const first = await env.speakSentence(i);
    if (env.cancelled() || first === "cancelled") return { state: "cancelled", at: i };
    if (first !== "ok") return { state: "failed", at: i, why: first };
    await env.sleep(PAUSE_BEFORE_TRANSLATION);
    if (env.cancelled()) return { state: "cancelled", at: i };
    env.phase(i, "reveal");
    if (env.speakTranslation) {
      const second = await env.speakTranslation(i);
      if (env.cancelled() || second === "cancelled") return { state: "cancelled", at: i };
    } else await env.sleep(PAUSE_BETWEEN);   // nothing to listen to: time to read it
    await env.sleep(PAUSE_BETWEEN);
  }
  return { state: "done" };
}
