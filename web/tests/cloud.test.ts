import test from "node:test";
import assert from "node:assert/strict";
import { cloudLoad, cloudSave, docId, parseConfig, unionAdditions, type FetchFn } from "../src/core/cloud";

const cfg = { projectId: "proj", apiKey: "K" };
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

test("config is only used when both values are set", () => {
  assert.equal(parseConfig({ projectId: "", apiKey: "" }), null);
  assert.equal(parseConfig({ projectId: "p" }), null);
  assert.equal(parseConfig(null), null);
  assert.deepEqual(parseConfig({ projectId: " p ", apiKey: "k" }), { projectId: "p", apiKey: "k" });
});

test("one document per name and language", () => assert.equal(docId("rasa", "lv-lt"), "rasa__lv-lt"));

test("load: missing document is an empty list, a failure is null", async () => {
  assert.deepEqual(await cloudLoad(cfg, "a", async () => reply(404, {})), []);
  assert.equal(await cloudLoad(cfg, "a", async () => reply(403, {})), null);
  assert.equal(await cloudLoad(cfg, "a", async () => { throw new TypeError("offline"); }), null);
  const adds = [{ words: [{ word: "x", translation: "y" }] }];
  let seen = "";
  const f: FetchFn = async (u) => { seen = u; return reply(200, { fields: { data: { stringValue: JSON.stringify(adds) } } }); };
  assert.deepEqual(await cloudLoad(cfg, "a b", f), adds);
  assert.match(seen, /projects\/proj\/databases\/\(default\)\/documents\/additions\/a%20b\?key=K$/);
});

test("save: PATCH with the additions as one text field", async () => {
  let call: { url: string; init?: RequestInit } | null = null;
  const ok = await cloudSave(cfg, "a", [{ words: [] }], async (url, init) => { call = { url, init }; return reply(200, {}); });
  assert.ok(ok);
  assert.equal(call!.init!.method, "PATCH");
  assert.match(call!.url, /updateMask\.fieldPaths=data/);
  assert.deepEqual(JSON.parse(JSON.parse(call!.init!.body as string).fields.data.stringValue), [{ words: [] }]);
  assert.equal(await cloudSave(cfg, "a", [], async () => reply(403, {})), false);
  assert.equal(await cloudSave(cfg, "a", [], async () => { throw new Error("x"); }), false);
});

test("union keeps every addition once, online ones first", () => {
  const a = { n: 1 }, b = { n: 2 }, c = { n: 3 };
  assert.deepEqual(unionAdditions([a, b], [b, c]), [a, b, c]);
  assert.deepEqual(unionAdditions([], []), []);
});
