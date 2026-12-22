import test from "node:test";
import assert from "node:assert/strict";
import { checkForUpdate, onUpdateReady, updateReady } from "../src/pwa/update";

test("without a service worker there is nothing to update", async () => {
  assert.equal(await checkForUpdate(), "unsupported");
  assert.equal(updateReady(), false);
  const off = onUpdateReady(() => {}); off();
});
