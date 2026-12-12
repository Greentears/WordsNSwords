import { sumOthers, subCounters, counters, cleanDungeon } from "../src/core/extras";
import test from "node:test";
import assert from "node:assert/strict";
import { docId, hashText, loadManifest, parseConfig, partId, stable, syncOnline, unionAdditions } from "../src/core/cloud";
import { memoryFirestore } from "./fakefirestore.mjs";
import { readFileSync } from "node:fs";
import { compactOps } from "../src/core/ops";
import { mergeProgress } from "../src/core/progress";

const cfg = { projectId: "proj", apiKey: "K" };
const empty = { additions: [], ops: [], progress: {}, stats: {}, dungeon: null };

test("config is only used when both values are set", () => {
  assert.equal(parseConfig({ projectId: "", apiKey: "" }), null);
  assert.equal(parseConfig({ projectId: "p" }), null);
  assert.equal(parseConfig(null), null);
  assert.deepEqual(parseConfig({ projectId: " p ", apiKey: "k" }), { projectId: "p", apiKey: "k" });
});

test("one list per name and language", () => assert.equal(docId("rasa", "lv-lt"), "rasa__lv-lt"));

test("same content gives the same part id, whatever the key order", () => {
  assert.equal(stable({ b: 1, a: [2, { d: 1, c: 2 }] }), '{"a":[2,{"c":2,"d":1}],"b":1}');
  assert.equal(partId({ x: 1, y: 2 }), partId({ y: 2, x: 1 }));
  assert.notEqual(partId({ x: 1 }), partId({ x: 2 }));
  assert.match(hashText("abc"), /^[0-9a-f]{14}$/);
});

test("a failure to reach the online copy is null, nothing there is an empty list", async () => {
  assert.equal(await loadManifest(cfg, "a", async () => new Response("{}", { status: 403 })), null);
  assert.equal(await loadManifest(cfg, "a", async () => { throw new TypeError("offline"); }), null);
  assert.deepEqual(await loadManifest(cfg, "a", async () => new Response("{}", { status: 404 })), { parts: [], legacy: [], ops: [], progress: {}, stats: {}, dungeon: null });
  assert.equal(await syncOnline(cfg, "a", empty, async () => { throw new TypeError("offline"); }), null);
});

test("every answer is its own document, the list only names them", async () => {
  const fs = memoryFirestore();
  const a = { words: [{ word: "a", translation: "A" }] }, b = { words: [{ word: "b", translation: "B" }] };
  const r = await syncOnline(cfg, "me__pl-en", { additions: [a, b], ops: [{ t: 1, op: "del", word: "q" }], progress: { x: [2, 0, 9] }, stats: {}, dungeon: null }, fs.fetchFn);
  assert.ok(r && r.saved && !r.changed);
  assert.equal(fs.docs.size, 3);
  assert.deepEqual(JSON.parse(fs.docs.get("me__pl-en")!.parts), [partId(a), partId(b)]);
  assert.deepEqual(JSON.parse(fs.docs.get(`me__pl-en__p${partId(a)}`)!.data), a);
  assert.deepEqual(JSON.parse(fs.docs.get("me__pl-en")!.progress), { x: [2, 0, 9] });
});

test("a second phone downloads only what it does not have; a second sync sends nothing", async () => {
  const fs = memoryFirestore();
  const a = { n: 1 }, b = { n: 2 }, c = { n: 3 };
  await syncOnline(cfg, "id", { additions: [a, b], ops: [], progress: {}, stats: {}, dungeon: null }, fs.fetchFn);
  const before = { ...fs.stats };
  const r = await syncOnline(cfg, "id", { additions: [b, c], ops: [], progress: {}, stats: {}, dungeon: null }, fs.fetchFn);
  assert.ok(r && r.changed && r.saved);
  assert.deepEqual(r.data.additions.map((x) => (x as { n: number }).n).sort(), [1, 2, 3]);
  assert.equal(fs.stats.gets - before.gets, 2, "the list and the one part it was missing (a), not b");
  assert.equal(fs.stats.patches - before.patches, 2, "the new part c and the list");
  const again = fs.stats.patches;
  const r2 = await syncOnline(cfg, "id", r.data, fs.fetchFn);
  assert.ok(r2 && !r2.changed && r2.saved);
  assert.equal(fs.stats.patches, again, "nothing to send");
});

test("an incomplete download changes nothing", async () => {
  const fs = memoryFirestore();
  await syncOnline(cfg, "id", { additions: [{ n: 1 }], ops: [], progress: {}, stats: {}, dungeon: null }, fs.fetchFn);
  const broken = async (url: string, init?: RequestInit) => (url.includes("__p") ? new Response("{}", { status: 500 }) : fs.fetchFn(url, init));
  assert.equal(await syncOnline(cfg, "id", empty, broken), null);
});

test("answers saved by older versions (one text field) are moved into parts", async () => {
  const fs = memoryFirestore();
  const old = [{ n: 1 }, { n: 2 }];
  fs.docs.set("id", { data: JSON.stringify(old), ops: "[]" });
  const r = await syncOnline(cfg, "id", empty, fs.fetchFn);
  assert.ok(r && r.changed && r.saved);
  assert.equal(r.data.additions.length, 2);
  assert.equal(fs.docs.get("id")!.data, "[]");
  assert.equal(JSON.parse(fs.docs.get("id")!.parts).length, 2);
});

test("ops and progress are merged and the list of ops stays short", async () => {
  const fs = memoryFirestore();
  await syncOnline(cfg, "id", { additions: [], ops: [{ t: 1, op: "del", word: "a" }, { t: 2, op: "edit", word: "b", translation: "x" }], progress: { a: [1, 0, 5], b: [3, 0, 5] }, stats: {}, dungeon: null }, fs.fetchFn);
  const r = await syncOnline(cfg, "id", { additions: [], ops: [{ t: 3, op: "restore", word: "a" }, { t: 4, op: "edit", word: "b", sentence: "s" }], progress: { a: [2, 1, 7] }, stats: {}, dungeon: null }, fs.fetchFn);
  assert.ok(r && r.changed);
  assert.deepEqual(r.data.ops, [{ t: 3, op: "restore", word: "a" }, { t: 4, op: "edit", word: "b", translation: "x", sentence: "s" }]);
  assert.deepEqual(r.data.progress, { a: [2, 1, 7], b: [3, 0, 5] });
  assert.deepEqual(JSON.parse(fs.docs.get("id")!.progress), r.data.progress);
});

test("union keeps every addition once, online ones first", () => {
  const a = { n: 1 }, b = { n: 2 }, c = { n: 3 };
  assert.deepEqual(unionAdditions([a, b], [b, c]), [a, b, c]);
  assert.deepEqual(unionAdditions([], []), []);
});

test("the committed golden file (read by the PC tests) is what this code gives", () => {
  const g = JSON.parse(readFileSync(new URL("./cloud_golden.json", import.meta.url), "utf8"));
  for (const c of g.stable) { assert.equal(stable(c.value), c.stable); assert.equal(hashText(c.stable), c.hash); }
  for (const c of g.hash) assert.equal(hashText(c.text), c.hash);
  for (const c of g.compact) assert.deepEqual(compactOps(c.input), c.output);
  for (const c of g.progress) assert.deepEqual(mergeProgress(c.a, c.b), c.output);
});

const c = (n: number) => ({ sessions: n, cards_reviewed: n * 10, known: n * 6, unknown: n * 4 });

test("statistics: every device keeps its own part, both see the sum; the newer dungeon save wins", async () => {
  const fs = memoryFirestore();
  const empty = { additions: [], ops: [], progress: {} };
  await syncOnline(cfg, "id", { ...empty, stats: { phone: c(2) }, dungeon: { t: 5, hero: "f", save: { gold: 1 } } }, fs.fetchFn);
  const r = await syncOnline(cfg, "id", { ...empty, stats: { pc: c(1) }, dungeon: { t: 9, hero: null, save: { gold: 7 } } }, fs.fetchFn);
  assert.ok(r && r.changed);
  assert.deepEqual(r.data.stats, { phone: c(2), pc: c(1) });
  assert.deepEqual(r.data.dungeon, { t: 9, hero: null, save: { gold: 7 } });
  // an older save from a device that was offline does not win
  const r2 = await syncOnline(cfg, "id", { ...empty, stats: { phone: c(3) }, dungeon: { t: 6, hero: "f", save: { gold: 2 } } }, fs.fetchFn);
  assert.ok(r2);
  assert.equal((r2.data.dungeon as { t: number }).t, 9);
  assert.deepEqual(r2.data.stats.phone, c(3));
  const doc = fs.docs.get("id")!;
  assert.deepEqual(JSON.parse(doc.stats), { phone: c(3), pc: c(1) });
  assert.equal(JSON.parse(doc.dungeon).t, 9);
});

test("extras helpers", () => {
  assert.deepEqual(sumOthers({ a: c(1), b: c(2) }, "a"), c(2));
  assert.deepEqual(subCounters(c(1), c(3)), counters({}));
  assert.equal(cleanDungeon({ t: 1, save: "x" }), null);
  assert.deepEqual(cleanDungeon({ t: 1, save: null }), { t: 1, hero: null, save: null });
});
