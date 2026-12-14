// A simple filter for the names players choose (the only text of one player that another player sees).
// It is a first line of defence, not a promise: the list is short and a determined person can get around it, which is why
// friends can also report and block a player. Extend WORDS when something slips through.

// Only words that are very unlikely to sit inside an ordinary name (so "Veronique", "Dickens", "Essex" and "Update" stay fine).
const WORDS = [
  "fuck", "shit", "bitch", "cunt", "pussy", "nigg", "whore", "slut", "nazi", "hitler",
  "merde", "putain", "salope", "connard", "encul",
  "kurw", "chuj", "pizd", "pierdol", "dziwk",
  "kanker", "tering", "neuk",
];

/** The name as it would be read: lower case, no accents, look-alike digits and symbols turned back into letters, no separators. */
export function normalizeName(name: string): string {
  const map: Record<string, string> = { "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t", "@": "a", "$": "s", "!": "i", "€": "e", "|": "i" };
  return name.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .replace(/[013457@$!€|]/g, (c) => map[c] ?? "").replace(/[^a-z]/g, "").replace(/(.)\1+/g, "$1");
}

/** true when the name looks rude or hateful. */
export function isRudeName(name: string): boolean {
  const n = normalizeName(name);
  return WORDS.some((w) => n.includes(normalizeName(w)));
}
