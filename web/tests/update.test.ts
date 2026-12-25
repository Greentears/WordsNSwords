import test from "node:test";
import assert from "node:assert/strict";
import { checkForUpdate, onUpdateReady, updateReady } from "../src/pwa/update";

test("without a service worker there is nothing to update", async () => {
  assert.equal(await checkForUpdate(), "unsupported");
  assert.equal(updateReady(), false);
  const off = onUpdateReady(() => {}); off();
});

test("the browser is told not to translate the app (the app translates itself)", async () => {
  const { readFileSync } = await import("node:fs");
  const html = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
  assert.match(html, /<html[^>]*translate="no"/);
  assert.match(html, /<meta name="google" content="notranslate">/);
});
