import test from "node:test";
import assert from "node:assert/strict";
import { signUpEmail } from "../src/core/auth";
import { setCloudAuth } from "../src/core/cloud";
import { cleanPending, flushReports, makeReport, reportId, reportMailto, sendReport, TRIES_MAX, NOTE_MAX } from "../src/core/reports";
import { cleanEntry, dictId, dictKey, lookupWord, sourceOf, type DictCache, type DictEntry } from "../src/core/dictionary";
import { memoryFirestore } from "./fakefirestore.mjs";

const cfg = { projectId: "proj", apiKey: "K" };
const card = { word: "kot", translation: "cat", sentence: "Mam kota.", sentence_translation: "I have a cat." };
const as = (s: { uid: string; idToken: string }) => setCloudAuth({ uid: s.uid, token: async () => s.idToken });

test("a report keeps what the card said, cuts long texts and has an id that starts with the uid", () => {
  const r = makeReport("uid1", "pl-en", card, "meaning", "x".repeat(900), "1.42.0", 1_700_000_000_000);
  assert.equal(r.note.length, NOTE_MAX);
  assert.equal(r.meaning, "cat");
  assert.equal(reportId(r), "uid1__1700000000000");
});

test("reports: signed-in accounts create them, nobody reads, changes or deletes them", async () => {
  for (const strict of [false, true]) {
    const fs = memoryFirestore({ strict });
    const a = await signUpEmail(cfg, "a@x.y", "secret1", fs.fetchFn);
    const b = await signUpEmail(cfg, "b@x.y", "secret1", fs.fetchFn);
    as(a);
    const r = makeReport(a.uid, "pl-en", card, "sentence", "wrong tense", "1.42.0");
    assert.equal(await sendReport(cfg, r, fs.fetchFn), true);
    assert.ok(fs.docs.has(`reports/${reportId(r)}`));
    assert.equal(await sendReport(cfg, { ...r, note: "changed" }, fs.fetchFn), false, "no second write over the first");
    as(b);
    assert.equal(await sendReport(cfg, makeReport(a.uid, "pl-en", card, "other", "", "1", 42), fs.fetchFn), false, "a report in the name of another account is refused");
    setCloudAuth(null);
    assert.equal(await sendReport(cfg, makeReport("anon", "pl-en", card, "other", "", "1"), fs.fetchFn), false, "not signed in");
  }
  setCloudAuth(null);
});

test("reports that could not be sent wait, are retried, and are dropped after a few tries", async () => {
  const fs = memoryFirestore();
  const a = await signUpEmail(cfg, "a@x.y", "secret1", fs.fetchFn);
  as(a);
  const good = makeReport(a.uid, "pl-en", card, "meaning", "", "1");
  const bad = { ...makeReport(a.uid, "pl-en", card, "meaning", "", "1", 5), uid: "someone-else" };
  let left = await flushReports(cfg, [good, bad], fs.fetchFn);
  assert.equal(left.length, 1);
  assert.equal(left[0].tries, 1);
  for (let i = 0; i < TRIES_MAX; i++) left = await flushReports(cfg, left, fs.fetchFn);
  assert.deepEqual(left, []);
  assert.equal([...fs.docs.keys()].filter((k) => k.startsWith("reports/")).length, 1);
  setCloudAuth(null);
});

test("what is kept on the phone is cleaned; the e-mail fallback carries the same facts", () => {
  const r = makeReport("u", "pl-en", card, "grammar", "table is off", "1.42.0");
  assert.deepEqual(cleanPending([r, { nonsense: true }, null, "x", { ...r, what: "bogus" }]), [r]);
  assert.deepEqual(cleanPending("nope"), []);
  const mail = decodeURIComponent(reportMailto(r, "me@x.y"));
  assert.ok(mail.startsWith("mailto:me@x.y?subject=") && mail.includes("kot") && mail.includes("table is off") && mail.includes("I have a cat."));
});

test("dictionary: keys, source label, cache first, then online, nothing found, offline", async () => {
  assert.equal(dictKey("  Kot  Duży/ "), "kot duży_");
  assert.equal(dictId("pl-en", "Kot"), "pl-en__kot");
  assert.equal(sourceOf({}), "ai"); assert.equal(sourceOf({ checked: true }), "checked"); assert.equal(sourceOf(undefined), "ai");
  assert.equal(cleanEntry("x", null), null);
  assert.equal(cleanEntry("x", { data: "not json" }), null);
  assert.deepEqual(cleanEntry("x", { data: '{"a":1}', source: "checked", updated: "t" }), { id: "x", source: "checked", data: { a: 1 }, updated: "t" });
  assert.equal(cleanEntry("x", { data: '{"a":1}', source: "weird" })?.source, "ai");

  const fs = memoryFirestore();
  const a = await signUpEmail(cfg, "a@x.y", "secret1", fs.fetchFn);
  as(a);
  fs.docs.set("dictionary/pl-en__kot", { data: JSON.stringify({ translation: "cat" }), source: "ai", updated: "2026-12-01" });
  const mem = new Map<string, DictEntry>();
  const cache: DictCache = { get: async (id) => mem.get(id), set: async (id, e) => { mem.set(id, e); } };

  const first = await lookupWord(cfg, "pl-en", "Kot", cache, fs.fetchFn);
  assert.ok(first && first !== "error" && first.from === "online" && first.entry.source === "ai");
  const gets = fs.stats.gets;
  const second = await lookupWord(cfg, "pl-en", "kot", cache, fs.fetchFn);
  assert.ok(second && second !== "error" && second.from === "cache");
  assert.equal(fs.stats.gets, gets, "the cache answers without going online");
  fs.docs.set("dictionary/pl-en__kot", { data: JSON.stringify({ translation: "cat" }), source: "checked", updated: "2026-12-05" });
  const fresh = await lookupWord(cfg, "pl-en", "kot", cache, fs.fetchFn, true);
  assert.ok(fresh && fresh !== "error" && fresh.entry.source === "checked");
  assert.equal(await lookupWord(cfg, "pl-en", "pies", cache, fs.fetchFn), null, "nobody made it yet");
  assert.equal(await lookupWord(null, "pl-en", "pies", cache, fs.fetchFn), "error", "no online storage");
  setCloudAuth(null);
  assert.equal(await lookupWord(cfg, "pl-en", "dom", cache, fs.fetchFn), "error", "not signed in");
});
