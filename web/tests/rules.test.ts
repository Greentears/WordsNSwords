// A text check on the Firestore rules (it does not run them: that needs the Firebase emulator). It guards the strict rules
// against an accidental opening: every `allow` must be `false` or ask for a signed-in account, and nothing may be a bare `true`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const rules = (f: string) => readFileSync(new URL(`../../${f}`, import.meta.url), "utf8").replace(/\/\/.*$/gm, "");
const allows = (text: string) => [...text.matchAll(/allow\s+([a-z, ]+):\s*if\s+([^;]+);/g)].map((m) => ({ ops: m[1].trim(), cond: m[2].replace(/\s+/g, " ") }));

for (const file of ["firestore.rules", "firestore.strict.rules"]) {
  test(`${file}: no rule is open to everybody`, () => {
    const list = allows(rules(file));
    assert.ok(list.length >= 15, `found ${list.length} rules`);
    for (const a of list) assert.ok(!/^true$/.test(a.cond.trim()), `allow ${a.ops}: if true`);
  });
}

test("firestore.strict.rules: every rule is `false` or needs a signed-in account", () => {
  for (const a of allows(rules("firestore.strict.rules"))) assert.ok(a.cond.trim() === "false" || a.cond.includes("request.auth != null"), `allow ${a.ops}: if ${a.cond}`);
});

test("both rule files: one name per account, and strict additions can't be probed without signing in", () => {
  for (const f of ["firestore.rules", "firestore.strict.rules"]) assert.ok(/names\/\{slug\}[\s\S]*?documents\/profiles\/\$\(request\.auth\.uid\)/.test(rules(f)), `${f}: names create checks the profile`);
  assert.ok(rules("firestore.strict.rules").includes("allow get: if request.auth != null && (resource == null"));
});

// The Realtime Database rules are JSON with expressions: check the shape, and that nothing is readable or writable by everybody.
test("database.rules.json: closed at the root, no bare true, the four places exist", () => {
  const raw = readFileSync(new URL("../../database.rules.json", import.meta.url), "utf8");
  const r = JSON.parse(raw).rules;
  assert.equal(r[".read"], false);
  assert.equal(r[".write"], false);
  for (const k of ["friends", "presence", "inbox", "duels"]) assert.ok(r[k], k);
  const conds = [...raw.matchAll(/"\.(read|write|validate)":\s*(true|"[^"]*")/g)].map((m) => m[2]);
  for (const c of conds) assert.ok(c !== "true" && c !== '"true"', "a bare true rule");
  assert.ok(raw.includes("auth != null") || raw.includes("auth.uid"), "rules use the signed-in account");
  const fb = JSON.parse(readFileSync(new URL("../../firebase.json", import.meta.url), "utf8"));
  assert.equal(fb.database.rules, "database.rules.json");
});
