import test from "node:test";
import assert from "node:assert/strict";
import { SAYINGS, startSplash } from "../src/ui/splash";

test("the sayings appear only when starting is slow, never repeat in a row, and stop when it is done", async () => {
  const shown: string[] = [];
  const el = { set textContent(v: string) { shown.push(v); }, get textContent() { return shown.at(-1) ?? "Loading…"; } } as unknown as HTMLElement;
  const stop = startSplash(el, 30, 15, () => 0);        // a "random" pick that always says 0: the repeat guard must still move on
  try {
    assert.equal(shown.length, 0, "nothing yet");
    await new Promise((r) => setTimeout(r, 120));
  } finally { stop(); }
  assert.ok(shown.length >= 3, "sayings appear after the delay");
  assert.ok(shown.every((s) => SAYINGS.includes(s)));
  assert.ok(shown.every((s, i) => i === 0 || s !== shown[i - 1]), "never the same saying twice in a row");
  const count = shown.length;
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(shown.length, count, "stopped");
  const quick: string[] = [];
  const el2 = { set textContent(v: string) { quick.push(v); } } as unknown as HTMLElement;
  startSplash(el2, 30, 15)();
  await new Promise((r) => setTimeout(r, 70));
  assert.equal(quick.length, 0, "a quick start never shows a saying");
});
