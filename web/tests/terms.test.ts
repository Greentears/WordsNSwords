import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { signUpEmail } from "../src/core/auth";
import { setCloudAuth } from "../src/core/cloud";
import { deleteAccountData } from "../src/core/account";
import { TERMS_DATE_TEXT, TERMS_VERSION, loadConsent, sameVersion, saveConsent } from "../src/core/terms";
import { memoryFirestore } from "./fakefirestore.mjs";

const cfg = { projectId: "proj", apiKey: "K" };
const page = (f: string) => readFileSync(new URL(`../public/${f}`, import.meta.url), "utf8");

test("the version is the date written on both pages, and the ISO date and the text agree", () => {
  for (const f of ["terms.html", "privacy.html"]) assert.ok(page(f).includes(`Last updated: ${TERMS_DATE_TEXT}`), f);
  const d = new Date(`${TERMS_DATE_TEXT} UTC`);
  assert.equal(d.toISOString().slice(0, 10), TERMS_VERSION);
});

test("the contact address is the app's own on every page", () => {
  for (const f of ["terms.html", "privacy.html"]) { assert.ok(page(f).includes("wordsnswords@yahoo.fr"), f); assert.ok(!/hotmail/i.test(page(f)), f); }
});

test("the acceptance is stored for the account, can be read back, belongs to its owner only and is erased with the account", async () => {
  const fs = memoryFirestore({ strict: true });
  const ann = await signUpEmail(cfg, "ann@x.org", "secret1", fs.fetchFn);
  const bob = await signUpEmail(cfg, "bob@x.org", "secret1", fs.fetchFn);
  const as = (s: { uid: string; idToken: string }) => setCloudAuth({ uid: s.uid, token: async () => s.idToken });
  as(ann);
  assert.equal(await loadConsent(cfg, ann.uid, fs.fetchFn), null);
  assert.equal(await saveConsent(cfg, ann.uid, { version: TERMS_VERSION, at: "2026-12-24T09:00:00Z" }, fs.fetchFn), true);
  const got = await loadConsent(cfg, ann.uid, fs.fetchFn);
  assert.ok(got && got !== "error" && sameVersion(got) && got.at === "2026-12-24T09:00:00Z");
  assert.equal(sameVersion({ version: "2020-01-01" }), false);
  as(bob);
  assert.equal(await saveConsent(cfg, ann.uid, { version: "x", at: "y" }, fs.fetchFn), false, "not somebody else's");
  assert.equal(await loadConsent(cfg, ann.uid, fs.fetchFn), "error");
  as(ann);
  assert.equal(await deleteAccountData(cfg, ann.uid, { slug: "ann", name: "Ann" }, [], fs.fetchFn), true);
  assert.equal(await loadConsent(cfg, ann.uid, fs.fetchFn), null, "gone with the account");
  setCloudAuth(null);
});
