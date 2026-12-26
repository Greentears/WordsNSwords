// The prompt for the AI: your level changes the example sentences, and "words by theme" lets the AI choose the words.

/** The CEFR levels, as shown when you choose yours. */
export const CEFR: { id: string; name: string; text: string }[] = [
  { id: "A1", name: "Beginner", text: "first words and very simple phrases" },
  { id: "A2", name: "Elementary", text: "simple sentences about everyday things" },
  { id: "B1", name: "Intermediate", text: "you manage most daily situations and talk about familiar topics" },
  { id: "B2", name: "Upper intermediate", text: "you follow complex texts and talk fluently" },
  { id: "C1", name: "Advanced", text: "you use the language flexibly, also for work and study" },
  { id: "C2", name: "Proficient", text: "close to a native speaker" },
];
export const isLevel = (v: unknown): v is string => typeof v === "string" && CEFR.some((l) => l.id === v);
export const levelText = (id: string): string => { const l = CEFR.find((x) => x.id === id); return l ? `${l.id} (${l.name.toLowerCase()}: ${l.text})` : id; };

/** The language prompts write "level A2-B1" for the example sentences: with a level set, that is your level. */
export function withLevel(prompt: string, level: string): string {
  return isLevel(level) ? prompt.replaceAll("level A2-B1", `level ${level}`) : prompt;
}

export const THEME_MAX_WORDS = 40;
export const THEME_MAX_CHARS = 60;
/** The theme as it goes into the prompt: one short line of plain text (no quotes, line breaks, control characters or markup). */
export const cleanTheme = (theme: string): string =>
  theme.replace(/[\u0000-\u001f\u007f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, " ").replace(/<[^>]*>/g, " ").replace(/["`\\{}[\]]+/g, " ").replace(/\s+/g, " ").trim().slice(0, THEME_MAX_CHARS).trim();
const HAVE_LIMIT = 500;

/** What replaces the word list in the prompt when the AI chooses the words. */
export function themeRequest(o: { language: string; theme: string; count: number; level: string; have: string[] }): string {
  const theme = cleanTheme(o.theme);
  const n = Math.max(1, Math.min(THEME_MAX_WORDS, Math.floor(o.count) || 1));
  const level = isLevel(o.level) ? ` suited to a learner at level ${levelText(o.level)}` : "";
  const have = o.have.slice(0, HAVE_LIMIT);
  return [
    `(There is no word list this time: YOU choose the words.) Choose exactly ${n} ${o.language} words on the theme "${theme}"${level}.`,
    "Pick common, useful words and mix nouns, verbs and adjectives where the theme allows; give each in its dictionary form, no duplicates.",
    have.length ? `Do not choose any of the words I already have: ${have.join(", ")}.` : "",
    "Then treat the words you chose exactly as if I had typed them in this list, and apply every rule above to them.",
  ].filter(Boolean).join("\n");
}

export const KNOWN_WORDS_LIMIT = 60;
export const KNOWN_WORDS_MIN = 8;

/** Words of the deck for the prompt: a random pick of at most `limit` cards, never one of the words being added now. */
export function knownSample(deckWords: string[], adding: string[] = [], limit = KNOWN_WORDS_LIMIT, rnd: () => number = Math.random): string[] {
  const skip = new Set(adding.map((w) => w.trim().toLowerCase()));
  const pool = [...new Set(deckWords.map((w) => w.trim()).filter((w) => w && !skip.has(w.toLowerCase())))];
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  return pool.slice(0, limit);
}

/** Tells the AI to build the practice sentences with words I already have, not only with the new ones. Put before the word list. */
export function withKnownWords(prompt: string, known: string[]): string {
  if (known.length < KNOWN_WORDS_MIN) return prompt;
  const note = [
    "SENTENCES WITH WORDS I ALREADY HAVE:",
    'For the "sentences" key, do not use only the new words. Make at least half of the practice sentences mix one or more of the NEW words with words from the list below, which are cards I already have (a word may appear in any grammatical form in the sentence).',
    'Every sentence must contain at least one new word. In each sentence\'s "words" list, write the card text, exactly as written here or in "words", of EVERY new word and EVERY listed word the sentence uses. Never use a card that is in neither list.',
    `Cards I already have: ${known.join(", ")}`,
  ].join("\n");
  return prompt.includes("WORDS:\n{WORDS}") ? prompt.replace("WORDS:\n{WORDS}", () => `${note}\n\nWORDS:\n{WORDS}`) : `${prompt}\n\n${note}`;
}
