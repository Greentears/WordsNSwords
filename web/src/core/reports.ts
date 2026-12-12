// "Report a mistake": a learner flags a card that looks wrong (the words, meanings and sentences are made by AI, nobody checks
// them first). A report is one small document in the Firestore collection `reports` (created by the signed-in account, never
// readable by the apps: the owner reads them in the Firebase console). A report that could not be sent waits on the phone.
import { putDoc, type CloudConfig, type FetchFn } from "./cloud";

export const REPORT_KINDS = ["meaning", "sentence", "sentence_translation", "grammar", "other"] as const;
export type ReportKind = (typeof REPORT_KINDS)[number];
export const isReportKind = (v: unknown): v is ReportKind => typeof v === "string" && (REPORT_KINDS as readonly string[]).includes(v);

export const NOTE_MAX = 300;
const FIELD_MAX = 400;
/** Reports waiting on a phone, and how often one is retried before it is dropped (a lost answer must not repeat forever). */
export const PENDING_MAX = 30, TRIES_MAX = 5;

export interface Report {
  uid: string; deck: string; word: string; what: ReportKind; note: string;
  /** What the card said when it was reported (so the owner sees what the learner saw). */
  meaning: string; sentence: string; sentence_translation: string;
  version: string; created: string;
}
export type PendingReport = Report & { tries?: number };

const cut = (v: unknown, max = FIELD_MAX): string => String(v ?? "").trim().slice(0, max);

export function makeReport(uid: string, deck: string, card: { word: string; translation: string; sentence: string; sentence_translation: string },
  what: ReportKind, note: string, version: string, now = Date.now()): Report {
  return { uid, deck, word: cut(card.word), what, note: cut(note, NOTE_MAX), meaning: cut(card.translation), sentence: cut(card.sentence), sentence_translation: cut(card.sentence_translation),
    version: cut(version, 20), created: new Date(now).toISOString() };
}

/** `<uid>__<time>`: the rules only let an account create documents that start with its own uid. */
export const reportId = (r: Report): string => `${r.uid}__${Date.parse(r.created) || 0}`;

const fields = (r: Report): Record<string, string> => ({ uid: r.uid, deck: r.deck, word: r.word, what: r.what, note: r.note, meaning: r.meaning,
  sentence: r.sentence, sentence_translation: r.sentence_translation, version: r.version, created: r.created });

export const sendReport = (c: CloudConfig, r: Report, fetchFn: FetchFn = fetch): Promise<boolean> => putDoc(c, "reports", reportId(r), fields(r), fetchFn);

/** Try to send what waits; returns what is still waiting (a failed one counts a try; after TRIES_MAX it is dropped). */
export async function flushReports(c: CloudConfig, pending: PendingReport[], fetchFn: FetchFn = fetch): Promise<PendingReport[]> {
  const left: PendingReport[] = [];
  for (const p of pending) {
    const { tries = 0, ...r } = p;
    if (await sendReport(c, r, fetchFn)) continue;
    if (tries + 1 < TRIES_MAX) left.push({ ...r, tries: tries + 1 });
  }
  return left;
}

/** What is kept on the phone: only well-formed reports, at most PENDING_MAX. */
export function cleanPending(v: unknown): PendingReport[] {
  if (!Array.isArray(v)) return [];
  const out: PendingReport[] = [];
  for (const x of v) {
    if (!x || typeof x !== "object") continue;
    const o = x as Record<string, unknown>;
    if (typeof o.uid !== "string" || !o.uid || typeof o.word !== "string" || !o.word || !isReportKind(o.what) || typeof o.created !== "string") continue;
    const r: PendingReport = { uid: o.uid, deck: cut(o.deck), word: cut(o.word), what: o.what, note: cut(o.note, NOTE_MAX), meaning: cut(o.meaning), sentence: cut(o.sentence),
      sentence_translation: cut(o.sentence_translation), version: cut(o.version, 20), created: o.created };
    if (typeof o.tries === "number" && o.tries > 0) r.tries = Math.floor(o.tries);
    out.push(r);
  }
  return out.slice(-PENDING_MAX);
}

/** For a phone that is not signed in (or has no online storage): an e-mail with the same information. */
export function reportMailto(r: Report, to: string): string {
  const lines = [`Word: ${r.word}`, `Language: ${r.deck}`, `What is wrong: ${r.what}`];
  if (r.note) lines.push(`Note: ${r.note}`);
  lines.push("", `Meaning: ${r.meaning}`, `Sentence: ${r.sentence}`, `Sentence translation: ${r.sentence_translation}`, "", `App version ${r.version}`);
  const body = lines.join("\n");
  return `mailto:${to}?subject=${encodeURIComponent(`WordsNSwords: mistake in "${r.word}"`)}&body=${encodeURIComponent(body)}`;
}
