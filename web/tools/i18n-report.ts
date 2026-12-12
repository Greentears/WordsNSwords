// npm run i18n:missing  ->  lists, per menu language, the texts of the code and of the dungeon data that have no translation yet,
// and the dictionary lines that no text of the code uses any more (renamed or removed texts). It changes nothing.
// A text is a string literal that starts with a capital letter (or a symbol and then a capital); `${x}` becomes `{}`.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { UI_LANGUAGES, isUiLang, missingTexts, registerDict, setUiLang, t, type UiLang } from "../src/i18n";

const load = (n: string): Record<string, string> => JSON.parse(readFileSync(join(root, "..", "public/i18n", n + ".json"), "utf8"));

const root = new URL("../src", import.meta.url).pathname;
const walk = (d: string): string[] => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : p.endsWith(".ts") ? [p] : []; });
// not menus: the prompts for the AI, the grammar tables (words of the language being learned), web addresses and codes
const files = walk(root).filter((f) => !f.includes("/i18n/") && !/sprites|\.d\.ts$|core\/(prompt|tables|auth|cloud)\.ts$/.test(f));
const SKIP = /^(GameError|SpeechSynthesisUtterance|Polski|Lietuvių|\{\} word\{\}|(Daily s|S)treak: \{\} day\{\})$/;

const found = new Map<string, string>();     // text -> first file
const add = (text: string, where: string) => {
  const x = text.replace(/\$\{[^}]*\}/g, "{}").replace(/\\n/g, "\n").trim();
  const lead = x.match(/^[^\p{L}\p{N}{]*/u)![0];
  const rest = x.slice(lead.length);
  if (!/\p{L}{3}/u.test(rest) || !/^[\p{Lu}{]/u.test(rest) || /^[A-Z][A-Z0-9_]+$/.test(rest) || rest.length > 400) return;
  if (/^(https?:|[A-Za-z]+\/[A-Za-z]|#[0-9a-f]{3,8}$)/.test(rest) || /[<>]|=>|\bfunction\b/.test(rest)) return;
  if (SKIP.test(rest)) return;
  if (!found.has(rest)) found.set(rest, where);
};
for (const f of files) {
  const src = readFileSync(f, "utf8");
  for (const m of src.matchAll(/"((?:[^"\\\n]|\\.)*)"|`((?:[^`\\]|\\.)*)`/g)) add(m[1] ?? m[2], f.slice(root.length + 1));
}
const data = JSON.parse(readFileSync(join(root, "dungeon/data.json"), "utf8"));
const walkData = (o: unknown): void => { if (typeof o === "string") add(o, "dungeon/data.json"); else if (Array.isArray(o)) o.forEach(walkData); else if (o && typeof o === "object") Object.values(o).forEach(walkData); };
walkData(data);

let problems = 0;
const only = process.argv[2];
for (const lang of Object.keys(UI_LANGUAGES).filter((l) => l !== "en" && (!only || l === only)) as UiLang[]) {
  if (!isUiLang(lang)) continue;
  const dict = load(lang);
  registerDict(lang, dict);
  setUiLang(lang);
  const missing: [string, string][] = [];
  for (const [text, where] of found) { const out = t(text); if (out === text && !(text in dict)) missing.push([text, where]); }
  // the leftovers (parts of a text that have no translation, e.g. a monster name) are listed too
  const parts = missingTexts().filter((x) => !found.has(x) && !missing.some(([m]) => m === x));
  const used = new Set(found.keys());
  const stale = Object.keys(dict).filter((k) => !used.has(k) && ![...used].some((u) => u.includes(k) || k.includes(u)));
  console.log(`\n=== ${UI_LANGUAGES[lang]} (${lang}): ${missing.length} without translation, ${stale.length} possibly unused lines ===`);
  for (const [text, where] of missing) console.log(`  MISSING  ${JSON.stringify(text)}   (${where})`);
  for (const x of parts.slice(0, 30)) console.log(`  PART     ${JSON.stringify(x)}`);
  for (const k of stale.slice(0, 60)) console.log(`  UNUSED?  ${JSON.stringify(k)}`);
  problems += missing.length;
}
console.log(`\n${found.size} texts found in the code. Texts built from pieces (several literals joined) can show up as MISSING even though their pieces are fine: check them by eye.`);
process.exit(0);
