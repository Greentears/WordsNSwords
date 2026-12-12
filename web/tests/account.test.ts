import test from "node:test";
import assert from "node:assert/strict";
import { AuthError, authErrorCode, cleanSession, deleteAuthAccount, isFresh, refreshSession, sendPasswordReset, signInEmail, signUpEmail } from "../src/core/auth";
import { claimName, deleteAccountData, getProfile } from "../src/core/account";
import { setCloudAuth, syncOnline, loadManifest, docId } from "../src/core/cloud";
import { memoryFirestore } from "./fakefirestore.mjs";

const cfg = { projectId: "proj", apiKey: "K" };
const local = (word: string) => ({ additions: [{ words: [{ word, translation: word.toUpperCase() }] }], ops: [], progress: {}, stats: {}, dungeon: null });
const as = (s: { uid: string; idToken: string }) => setCloudAuth({ uid: s.uid, token: async () => s.idToken });

test("Firebase error texts become codes", () => {
  assert.equal(authErrorCode("EMAIL_EXISTS"), "email-exists");
  assert.equal(authErrorCode("WEAK_PASSWORD : Password should be at least 6 characters"), "weak-password");
  assert.equal(authErrorCode("INVALID_LOGIN_CREDENTIALS"), "bad-credentials");
  assert.equal(authErrorCode("EMAIL_NOT_FOUND"), "no-account");
  assert.equal(authErrorCode("something new"), "other");
});

test("create an account, sign in, wrong password, reset, renew the token", async () => {
  const fs = memoryFirestore();
  const s = await signUpEmail(cfg, " a@b.c ", "secret1", fs.fetchFn, 1000);
  assert.equal(s.uid, "uid1"); assert.equal(s.expires, 1000 + 3600_000); assert.ok(isFresh(s, 1000) && !isFresh(s, s.expires - 1000));
  await assert.rejects(signUpEmail(cfg, "a@b.c", "secret1", fs.fetchFn), (e: AuthError) => e.code === "email-exists");
  await assert.rejects(signUpEmail(cfg, "x@y.z", "123", fs.fetchFn), (e: AuthError) => e.code === "weak-password");
  assert.equal((await signInEmail(cfg, "a@b.c", "secret1", fs.fetchFn)).uid, "uid1");
  await assert.rejects(signInEmail(cfg, "a@b.c", "nope", fs.fetchFn), (e: AuthError) => e.code === "bad-credentials");
  await sendPasswordReset(cfg, "a@b.c", fs.fetchFn); assert.deepEqual(fs.reset, ["a@b.c"]);
  await assert.rejects(sendPasswordReset(cfg, "no@one.x", fs.fetchFn), (e: AuthError) => e.code === "no-account");
  const again = await refreshSession(cfg, s, fs.fetchFn, 5000);
  assert.equal(again.uid, "uid1"); assert.equal(again.email, "a@b.c"); assert.equal(again.expires, 5000 + 3600_000);
  await assert.rejects(signInEmail(cfg, "a@b.c", "x", async () => { throw new TypeError("offline"); }), (e: AuthError) => e.code === "offline");
  assert.equal(cleanSession({ uid: "u", idToken: "t", refreshToken: "r", expires: 1 })?.uid, "u");
  assert.equal(cleanSession({ uid: "u" }), null); assert.equal(cleanSession("x"), null);
});

test("an existing name is claimed: its documents get the owner, nobody else can use it afterwards", async () => {
  const fs = memoryFirestore();
  setCloudAuth(null);
  // before accounts: a name with a list and a part
  assert.ok((await syncOnline(cfg, docId("devoriah", "pl-en"), local("kot"), fs.fetchFn))?.saved);
  assert.ok([...fs.docs.keys()].every((k) => !fs.docs.get(k)!.owner));
  const mine = await signUpEmail(cfg, "d@x.y", "secret1", fs.fetchFn);
  const other = await signUpEmail(cfg, "o@x.y", "secret1", fs.fetchFn);
  as(mine);
  assert.equal(await getProfile(cfg, mine.uid, fs.fetchFn), null);
  assert.equal(await claimName(cfg, mine.uid, "Devoriah", "devoriah", ["pl-en", "fr-en"], fs.fetchFn), "ok");
  assert.deepEqual(await getProfile(cfg, mine.uid, fs.fetchFn), { slug: "devoriah", name: "Devoriah" });
  const owned = [...fs.docs.entries()].filter(([k]) => k.startsWith("devoriah__"));
  assert.equal(owned.length, 2);                                  // the list and its one part (fr-en had nothing: no empty document)
  assert.ok(owned.every(([, d]) => d.owner === mine.uid));
  assert.equal(await claimName(cfg, mine.uid, "Devoriah", "devoriah", ["pl-en"], fs.fetchFn), "ok");   // again (a new phone): fine
  // somebody else
  as(other);
  assert.equal(await claimName(cfg, other.uid, "Devoriah", "devoriah", ["pl-en"], fs.fetchFn), "taken");
  assert.ok(!(await syncOnline(cfg, docId("devoriah", "pl-en"), local("x"), fs.fetchFn))?.saved, "cannot write into somebody's list");
  // the owner keeps working, and what is new is stamped too
  as(mine);
  const r = await syncOnline(cfg, docId("devoriah", "pl-en"), local("pies"), fs.fetchFn);
  assert.ok(r?.saved);
  assert.ok([...fs.docs.entries()].filter(([k]) => k.startsWith("devoriah__")).every(([, d]) => d.owner === mine.uid));
  setCloudAuth(null);
});

test("with strict rules only the owner reads a list", async () => {
  const fs = memoryFirestore({ strict: true });
  const a = await signUpEmail(cfg, "a@x.y", "secret1", fs.fetchFn), b = await signUpEmail(cfg, "b@x.y", "secret1", fs.fetchFn);
  as(a); assert.equal(await claimName(cfg, a.uid, "Ann", "ann", [], fs.fetchFn), "ok");
  assert.ok((await syncOnline(cfg, docId("ann", "pl-en"), local("kot"), fs.fetchFn))?.saved);
  as(b); assert.equal(await loadManifest(cfg, docId("ann", "pl-en"), fs.fetchFn), null);
  setCloudAuth(null); assert.equal(await loadManifest(cfg, docId("ann", "pl-en"), fs.fetchFn), null);
  as(a); assert.equal((await loadManifest(cfg, docId("ann", "pl-en"), fs.fetchFn))?.parts.length, 1);
  setCloudAuth(null);
});

test("a name that is reserved but whose documents could not be stamped is finished on the next try", async () => {
  const fs = memoryFirestore();
  setCloudAuth(null);
  await syncOnline(cfg, docId("zed", "pl-en"), local("kot"), fs.fetchFn);
  const s = await signUpEmail(cfg, "z@x.y", "secret1", fs.fetchFn); as(s);
  let fail = true;
  const flaky = async (u: string, i?: RequestInit) => (fail && i?.method === "PATCH" && u.includes("/additions/") ? new Response("{}", { status: 500 }) : fs.fetchFn(u, i));
  assert.equal(await claimName(cfg, s.uid, "Zed", "zed", ["pl-en"], flaky), "error");
  fail = false;
  assert.equal(await claimName(cfg, s.uid, "Zed", "zed", ["pl-en"], flaky), "ok");
  assert.ok([...fs.docs.entries()].filter(([k]) => k.startsWith("zed__")).every(([, d]) => d.owner === s.uid));
  setCloudAuth(null);
});

test("delete my account: the words, the name and the profile go, the name is free again, the sign-in account is deleted", async () => {
  for (const strict of [false, true]) {
    const fs = memoryFirestore({ strict });
    setCloudAuth(null);
    const mine = await signUpEmail(cfg, "d@x.y", "secret1", fs.fetchFn);
    const other = await signUpEmail(cfg, "o@x.y", "secret1", fs.fetchFn);
    as(mine);
    assert.equal(await claimName(cfg, mine.uid, "Devoriah", "devoriah", ["pl-en"], fs.fetchFn), "ok");
    assert.ok((await syncOnline(cfg, docId("devoriah", "pl-en"), local("kot"), fs.fetchFn))?.saved);
    as(other);
    assert.equal(await claimName(cfg, other.uid, "Other", "other", ["pl-en"], fs.fetchFn), "ok");
    assert.ok((await syncOnline(cfg, docId("other", "pl-en"), local("pies"), fs.fetchFn))?.saved);
    // somebody else cannot erase my documents
    assert.equal(await deleteAccountData(cfg, other.uid, { slug: "devoriah", name: "Devoriah" }, ["pl-en"], fs.fetchFn), false);
    assert.ok([...fs.docs.keys()].some((k) => k.startsWith("devoriah__")));
    as(mine);
    assert.equal(await deleteAccountData(cfg, mine.uid, { slug: "devoriah", name: "Devoriah" }, ["pl-en", "fr-en"], fs.fetchFn), true);
    assert.deepEqual([...fs.docs.keys()].filter((k) => k.includes("devoriah") || k === `profiles/${mine.uid}`), []);
    assert.ok([...fs.docs.keys()].some((k) => k.startsWith("other__")) && fs.docs.has("names/other"), "the other account keeps everything");
    assert.equal(await deleteAccountData(cfg, mine.uid, null, ["pl-en"], fs.fetchFn), true, "repeating is fine");
    await deleteAuthAccount(cfg, mine.idToken, fs.fetchFn);
    await assert.rejects(signInEmail(cfg, "d@x.y", "secret1", fs.fetchFn), (e: AuthError) => e.code === "bad-credentials");
    // the name can be taken by somebody else now
    as(other);
    const third = await signUpEmail(cfg, "t@x.y", "secret1", fs.fetchFn);
    as(third);
    assert.equal(await claimName(cfg, third.uid, "Devoriah", "devoriah", ["pl-en"], fs.fetchFn), "ok");
  }
  setCloudAuth(null);
});

test("deleting the sign-in account needs a recent sign-in", async () => {
  const fs = memoryFirestore();
  const s = await signUpEmail(cfg, "d@x.y", "secret1", fs.fetchFn);
  fs.flags.loginTooOld = true;
  await assert.rejects(deleteAuthAccount(cfg, s.idToken, fs.fetchFn), (e: AuthError) => e.code === "login-again");
  assert.equal(authErrorCode("CREDENTIAL_TOO_OLD_LOGIN_AGAIN"), "login-again");
});

test("one name per account: a second name is refused before anything is reserved", async () => {
  const fs = memoryFirestore();
  setCloudAuth(null);
  const me = await signUpEmail(cfg, "m@x.y", "secret1", fs.fetchFn);
  as(me);
  assert.equal(await claimName(cfg, me.uid, "Alice", "alice", ["pl-en"], fs.fetchFn), "ok");
  assert.equal(await claimName(cfg, me.uid, "Bob", "bob", ["pl-en"], fs.fetchFn), "taken");
  assert.ok(!fs.docs.has("names/bob") && ![...fs.docs.keys()].some((k) => k.includes("bob")), "the second name was not reserved");
  assert.equal(await claimName(cfg, me.uid, "Alice", "alice", ["pl-en"], fs.fetchFn), "ok");
  setCloudAuth(null);
});
