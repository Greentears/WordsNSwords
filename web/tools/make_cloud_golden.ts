// Writes tests/cloud_golden.json: what the TypeScript sync code (core/cloud.ts, ops.ts, progress.ts) gives for some inputs.
// The PC app (desktop/cloud.py, cloud_data.py) must give the same, because both devices share the same online documents.
// Run: npx tsx tools/make_cloud_golden.ts
import { writeFileSync } from "node:fs";
import { hashText, partId, stable } from "../src/core/cloud";
import { compactOps, type Op } from "../src/core/ops";
import { mergeProgress, type Progress } from "../src/core/progress";

const values: unknown[] = [
  {}, [], null, true, "x", 0, 12,
  { b: 1, a: [2, { d: 1, c: 2 }] },
  { words: [{ word: "ząb", translation: "tooth" }], examples: { "10": [{ pl: "a", en: "b" }], "2": [], "ą": [] } },
  { text: "line\nbreak \"quote\" back\\slash \t tab \u0001 ctrl", emoji: "😀 ok", mix: ["é", "ž", "ņ", "œ"] },
  { z: "😀", "😀": 1, "￿": 2, a: 3 },
  { n: [1.5, -2, 1e21, 0.1], t: true, f: false, nil: null },
];
const stableCases = values.map((v) => ({ value: v, stable: stable(v), hash: hashText(stable(v)), partId: typeof v === "object" && v && !Array.isArray(v) ? partId(v as never) : null }));
const hashCases = ["", "a", "abc", "ząb 😀", "x".repeat(1000)].map((text) => ({ text, hash: hashText(text) }));

const opCases: Op[][] = [
  [],
  [{ t: 1, op: "del", word: "a" }, { t: 2, op: "restore", word: "a" }, { t: 3, op: "del", word: "a" }, { t: 4, op: "edit", word: "b", translation: "x" }, { t: 5, op: "edit", word: "b", translation: "y", sentence: "s" }],
  [{ t: 5, op: "edit", word: "b", sentence: "s" }, { t: 5, op: "del", word: "c" }, { t: 5, op: "restore", word: "d" }, { t: 2, op: "edit", word: "b", translation: "t", sentence_translation: "st" }],
  [{ t: 1, op: "restore", word: "z" }, { t: 1, op: "restore", word: "z" }],
];
const compact = opCases.map((input) => ({ input, output: compactOps(input) }));

const p = (e: [number | null, number, number]) => e;
const progressCases: { a: Progress; b: Progress }[] = [
  { a: {}, b: {} },
  { a: { x: p([1, 0, 10]), y: p([2, 0, 5]) }, b: { x: p([3, 1, 20]), z: p([0, 0, 1]) } },
  { a: { k: p([1, 0, 5]) }, b: { k: p([2, 0, 5]) } },
  { a: { k: p([null, 2, 7]) }, b: { k: p([null, 1, 7]) } },
];
const progress = progressCases.map(({ a, b }) => ({ a, b, output: mergeProgress(a, b) }));

writeFileSync(new URL("../tests/cloud_golden.json", import.meta.url), JSON.stringify({ stable: stableCases, hash: hashCases, compact, progress }, null, 1) + "\n");
console.log("written tests/cloud_golden.json");
