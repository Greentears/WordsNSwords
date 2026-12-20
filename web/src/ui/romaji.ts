import { h } from "./h";
import { romajiOf, romajiShown } from "../core/romaji";

/** The small romaji line under Japanese text (null for other languages, or when the person switched romaji off). */
export function romajiNote(text: string): HTMLElement | null {
  if (!romajiShown()) return null;
  const r = romajiOf(text);
  return r ? h("span", { class: "romaji", lang: "ja-Latn" }, r) : null;
}
