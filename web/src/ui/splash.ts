// The loading screen: if starting takes more than a moment (the first time: the translations are being downloaded),
// the "Loading…" text turns into silly sayings, one after another. Quick starts never see it.
export const SAYINGS = [
  "Sharpening the pencils…", "Teaching the flashcards to flip…", "Herding the verbs…", "Polishing the swords…", "Waking up the goblins…",
  "Convincing the nouns to decline politely…", "Counting the words twice…", "Feeding the Review Guru…", "Untangling the irregular verbs…",
  "Asking the dictionary nicely…", "Dusting off the dungeon…", "Translating the translations…", "Bribing the vowels…",
  "Looking for the missing word…", "Telling the adjectives to agree…", "Warming up the brain…",
];

/** Starts the sayings in `el` after `delay` ms; returns the function that stops them. */
export function startSplash(el: HTMLElement | null, delay = 400, every = 1700, pick: () => number = Math.random): () => void {
  if (!el) return () => {};
  let timer: ReturnType<typeof setInterval> | undefined;
  let last = -1;
  const show = () => {
    let i = Math.floor(pick() * SAYINGS.length) % SAYINGS.length;
    if (i === last) i = (i + 1) % SAYINGS.length;
    last = i;
    el.textContent = SAYINGS[i];
  };
  const start = setTimeout(() => { show(); timer = setInterval(show, every); }, delay);
  return () => { clearTimeout(start); if (timer) clearInterval(timer); };
}
