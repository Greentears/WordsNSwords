// Switches for features that are built but not open yet.
export const features = {
  /** Decks written by the built-in AI for any language pair (core/aidecks.ts, "Another language…" on the start screen).
   *  Keep false until the AI is built in: even when this is true nothing shows while no provider is registered. */
  aiDecks: false,
  /** "Write them with the AI" in Add words (mine / by theme / common words), same AI as above. */
  aiWords: false,
  /** Menus translated by the built-in AI into a language the app has no translation for (core/aitranslate.ts). */
  aiTranslate: false,
};
