import test from "node:test";
import assert from "node:assert/strict";
import { signUpEmail } from "../src/core/auth";
import { setCloudAuth } from "../src/core/cloud";
import { claimName, deleteAccountData } from "../src/core/account";
import { acceptRequest, agoText, blockPlayer, cardFields, lastSeen, loadBlocks, loadCard, loadLinks, parseCard, publishCard, removeLink, reportPlayer, sendRequest, unblockPlayer, type Card, type Me } from "../src/core/friends";
import { isRudeName, normalizeName } from "../src/core/namefilter";
import { memoryFirestore } from "./fakefirestore.mjs";

const cfg = { projectId: "proj", apiKey: "K" };
const as = (s: { uid: string; idToken: string }) => setCloudAuth({ uid: s.uid, token: async () => s.idToken });
const card = (over: Partial<Card> = {}): Card => ({ name: "Ann", level: 7, title: "Cellar Cleaner", hero: "f", weapon: true, armor: false, pet: "pixie", learning: "nl-fr", lvl: "A2", seen: new Date().toISOString(), ...over });

async function people(strict = false) {
  const fs = memoryFirestore({ strict });
  const mk = async (email: string, name: string): Promise<{ me: Me; s: { uid: string; idToken: string } }> => {
    const s = await signUpEmail(cfg, email, "secret1", fs.fetchFn);
    as(s);
    assert.equal(await claimName(cfg, s.uid, name, name.toLowerCase(), [], fs.fetchFn), "ok");
    return { me: { uid: s.uid, slug: name.toLowerCase(), name }, s };
  };
  const ann = await mk("a@x.y", "Ann"), bob = await mk("b@x.y", "Bob"), cy = await mk("c@x.y", "Cy");
  return { fs, ann, bob, cy };
}

test("a card keeps its values, cuts long texts and says when the player was last seen", () => {
  const c = parseCard(cardFields(card({ name: "x".repeat(200) })));
  assert.equal(c.name.length, 60); assert.equal(c.level, 7); assert.equal(c.hero, "f"); assert.equal(c.weapon, true); assert.equal(c.armor, false);
  const now = Date.parse("2026-12-13T12:00:00Z");
  assert.deepEqual(lastSeen(card({ seen: "2026-12-13T11:57:00Z" }), now), { state: "online", minutes: 3 });
  assert.deepEqual(lastSeen(card({ seen: "2026-12-13T09:00:00Z" }), now), { state: "ago", minutes: 180 });
  assert.equal(lastSeen(card({ seen: "" }), now).state, "hidden");
  assert.deepEqual(agoText(3), { n: 3, unit: "min" }); assert.deepEqual(agoText(180), { n: 3, unit: "h" }); assert.deepEqual(agoText(60 * 24 * 5), { n: 5, unit: "days" });
});

test("a request needs an answer: pending for them, a friend after they accept, and either can end it", async () => {
  for (const strict of [false, true]) {
    const { fs, ann, bob } = await people(strict);
    as(ann.s);
    assert.equal(await sendRequest(cfg, ann.me, "bob", fs.fetchFn), "ok");
    assert.equal(await sendRequest(cfg, ann.me, "Bob", fs.fetchFn), "exists");
    assert.equal(await sendRequest(cfg, ann.me, "ann", fs.fetchFn), "self");
    assert.equal(await sendRequest(cfg, ann.me, "nobody", fs.fetchFn), "unknown");
    let l = await loadLinks(cfg, ann.me, fs.fetchFn);
    assert.deepEqual([l!.friends.length, l!.incoming.length, l!.outgoing.map((x) => x.name)], [0, 0, ["Bob"]]);
    as(bob.s);
    l = await loadLinks(cfg, bob.me, fs.fetchFn);
    assert.deepEqual([l!.friends.length, l!.incoming.map((x) => x.name), l!.outgoing.length], [0, ["Ann"], 0]);
    assert.equal(await acceptRequest(cfg, bob.me, l!.incoming[0], fs.fetchFn), true);
    l = await loadLinks(cfg, bob.me, fs.fetchFn);
    assert.deepEqual([l!.friends.map((x) => x.name), l!.incoming.length], [["Ann"], 0]);
    as(ann.s);
    l = await loadLinks(cfg, ann.me, fs.fetchFn);
    assert.deepEqual([l!.friends.map((x) => x.name), l!.outgoing.length], [["Bob"], 0]);
    assert.equal(await removeLink(cfg, ann.me, l!.friends[0], fs.fetchFn), true);
    const gone = (await loadLinks(cfg, ann.me, fs.fetchFn))!.friends.length;
    as(bob.s);
    assert.equal(gone + (await loadLinks(cfg, bob.me, fs.fetchFn))!.friends.length, 0, "both halves are gone");
  }
  setCloudAuth(null);
});

test("only accepted friends can read a card; nobody else, and nobody can write someone else's card", async () => {
  const { fs, ann, bob, cy } = await people();
  as(ann.s);
  assert.equal(await publishCard(cfg, ann.me.uid, card(), fs.fetchFn), true);
  assert.equal((await loadCard(cfg, ann.me.uid, fs.fetchFn) as Card).level, 7, "the owner reads it");
  as(bob.s);
  assert.equal(await loadCard(cfg, ann.me.uid, fs.fetchFn), "error", "a stranger cannot");
  assert.equal(await publishCard(cfg, ann.me.uid, card({ level: 99 }), fs.fetchFn), false, "nor write it");
  await sendRequest(cfg, bob.me, "ann", fs.fetchFn);
  assert.equal(await loadCard(cfg, ann.me.uid, fs.fetchFn), "error", "a request alone is not friendship");
  as(ann.s);
  const l = await loadLinks(cfg, ann.me, fs.fetchFn);
  await acceptRequest(cfg, ann.me, l!.incoming[0], fs.fetchFn);
  as(bob.s);
  assert.equal((await loadCard(cfg, ann.me.uid, fs.fetchFn) as Card).title, "Cellar Cleaner", "friends can");
  as(cy.s);
  assert.equal(await loadCard(cfg, ann.me.uid, fs.fetchFn), "error", "a third player still cannot");
  setCloudAuth(null);
});

test("a request cannot be sent in someone else's name, or to a player who blocked you", async () => {
  const { fs, ann, bob, cy } = await people();
  as(cy.s);
  assert.equal(await sendRequest(cfg, { ...ann.me }, "bob", fs.fetchFn), "blocked", "the rules refuse a half in another account's name");
  as(bob.s);
  assert.equal(await blockPlayer(cfg, bob.me, { id: "", uid: ann.me.uid, slug: "ann", name: "Ann" }, fs.fetchFn), true);
  assert.deepEqual(await loadBlocks(cfg, bob.me, fs.fetchFn), [{ uid: ann.me.uid, name: "Ann" }]);
  as(ann.s);
  assert.equal(await sendRequest(cfg, ann.me, "bob", fs.fetchFn), "blocked");
  as(bob.s);
  assert.equal(await unblockPlayer(cfg, bob.me, ann.me.uid, fs.fetchFn), true);
  as(ann.s);
  assert.equal(await sendRequest(cfg, ann.me, "bob", fs.fetchFn), "ok");
  setCloudAuth(null);
});

test("blocking ends a friendship, and a report is create-only", async () => {
  const { fs, ann, bob } = await people();
  as(ann.s); await sendRequest(cfg, ann.me, "bob", fs.fetchFn);
  as(bob.s); await acceptRequest(cfg, bob.me, (await loadLinks(cfg, bob.me, fs.fetchFn))!.incoming[0], fs.fetchFn);
  assert.equal((await loadLinks(cfg, bob.me, fs.fetchFn))!.friends.length, 1);
  assert.equal(await blockPlayer(cfg, bob.me, { id: "", uid: ann.me.uid, slug: "ann", name: "Ann" }, fs.fetchFn), true);
  assert.equal((await loadLinks(cfg, bob.me, fs.fetchFn))!.friends.length, 0);
  assert.equal(await reportPlayer(cfg, bob.me, { id: "", uid: ann.me.uid, slug: "ann", name: "Ann" }, "name", "rude", fs.fetchFn), true);
  const key = [...fs.docs.keys()].find((k) => k.startsWith("userreports/"))!;
  assert.ok(key.startsWith(`userreports/${bob.me.uid}__`));
  assert.equal(fs.docs.get(key)!.reason, "name");
  setCloudAuth(null);
});

test("the name filter catches rude names, also with look-alike letters, and leaves ordinary names alone", () => {
  for (const bad of ["FUCK", "f u c k er", "Sh1t", "xX_putain_Xx", "Kurwa", "pizda99", "n1gger"]) assert.equal(isRudeName(bad), true, bad);
  for (const ok of ["Jonathan", "Veronique", "Dickens", "Essex", "Update", "Pornic", "Zed Dutch", "Pacixii", "Łukasz", "Grape"]) assert.equal(isRudeName(ok), false, ok);
});

test("deleting an account removes its card, its friendships (both halves) and its blocks", async () => {
  const { fs, ann, bob } = await people();
  as(ann.s); await publishCard(cfg, ann.me.uid, card(), fs.fetchFn); await sendRequest(cfg, ann.me, "bob", fs.fetchFn);
  as(bob.s); await acceptRequest(cfg, bob.me, (await loadLinks(cfg, bob.me, fs.fetchFn))!.incoming[0], fs.fetchFn);
  await blockPlayer(cfg, bob.me, { id: "", uid: "someone", slug: "x", name: "X" }, fs.fetchFn).catch(() => false);
  as(ann.s);
  assert.equal(await deleteAccountData(cfg, ann.me.uid, { slug: "ann", name: "Ann" }, [], fs.fetchFn), true);
  assert.deepEqual([...fs.docs.keys()].filter((k) => /^(friends|social|blocks)\//.test(k) && k.includes(ann.me.uid)), []);
  as(bob.s);
  assert.equal((await loadLinks(cfg, bob.me, fs.fetchFn))!.friends.length, 0);
  setCloudAuth(null);
});

import { challengeIdFor, closeChallenge, loadChallenges, pendingChallenge, sendChallenge } from "../src/core/friends";
import { challengePrompt, challengeRequest, pickTopics, previewOf, withSender } from "../src/core/challenge";
import { reviewAnswer, dropWords } from "../src/core/newwords";

const ANSWER = JSON.stringify({ words: [
  { word: "huis", translation: "la maison", sentence: "Het huis is groot.", sentence_translation: "La maison est grande." },
  { word: "water", translation: "l'eau", sentence: "Ik drink water.", sentence_translation: "Je bois de l'eau." },
  { word: "fiets", translation: "le vélo", sentence: "Ik heb een fiets.", sentence_translation: "J'ai un vélo." }] });

test("the challenge prompt asks for 3 words at the friend's level, or between A2 and B1 without one", () => {
  const topics = ["food and drink", "work and study", "nature and weather"];
  const withLvl = challengeRequest({ language: "Dutch", level: "B2", topics });
  assert.ok(withLvl.includes("exactly 3 Dutch words") && withLvl.includes("B2") && withLvl.includes("food and drink; work and study; nature and weather"));
  const none = challengeRequest({ language: "Dutch", level: "", topics });
  assert.ok(none.includes("between A2 (elementary) and B1 (intermediate)"));
  assert.ok(/rude, offensive or sensitive/.test(none));
  const prompt = challengePrompt("RULES level A2-B1\nWORDS:\n{WORDS}\nEND", { language: "Dutch", level: "B1", topics });
  assert.ok(prompt.includes("level B1") && !prompt.includes("{WORDS}"));
  assert.equal(new Set(pickTopics(3, () => 0.3)).size, 3);
});

test("the answer is checked, one of the 3 words is kept, and the receiver sees a preview with the sender's name on the card", () => {
  const r = reviewAnswer([], ANSWER, "nl", ["nl", "fr"]);
  assert.deepEqual(r.errors, []);
  assert.equal((r as { fresh: unknown[] }).fresh.length, 3);
  const one = JSON.stringify(dropWords((r as { data: Record<string, unknown> }).data, ["huis", "water"]));
  assert.deepEqual(previewOf(one), { word: "fiets", translation: "le vélo", sentence: "Ik heb een fiets.", sentence_translation: "J'ai un vélo." });
  assert.equal((JSON.parse(withSender(one, "Ann")!).words[0]).from, "Ann");
  assert.equal(withSender("not json", "Ann"), null);
});

test("a challenge goes to a friend only, one at a time, is read by its receiver and is gone once answered", async () => {
  const { fs, ann, bob, cy } = await people();
  const toBob = { id: "", uid: bob.me.uid, slug: "bob", name: "Bob" };
  as(ann.s);
  assert.equal(await sendChallenge(cfg, ann.me, toBob, "nl-fr", ANSWER, fs.fetchFn), "error", "not friends yet: refused");
  await sendRequest(cfg, ann.me, "bob", fs.fetchFn);
  as(bob.s); await acceptRequest(cfg, bob.me, (await loadLinks(cfg, bob.me, fs.fetchFn))!.incoming[0], fs.fetchFn);
  as(ann.s);
  assert.equal(await sendChallenge(cfg, ann.me, toBob, "nl-fr", "x".repeat(8001), fs.fetchFn), "too-big");
  assert.equal(await sendChallenge(cfg, ann.me, toBob, "nl-fr", ANSWER, fs.fetchFn), "ok");
  assert.equal(await pendingChallenge(cfg, ann.me, toBob, fs.fetchFn), true);
  assert.equal(await sendChallenge(cfg, ann.me, toBob, "nl-fr", ANSWER, fs.fetchFn), "pending", "only one at a time");
  as(cy.s);
  assert.equal(await closeChallenge(cfg, challengeIdFor(ann.me.uid, bob.me.uid), fs.fetchFn), false, "a stranger cannot touch it");
  as(bob.s);
  const got = await loadChallenges(cfg, bob.me, fs.fetchFn);
  assert.deepEqual(got!.map((c) => [c.fromName, c.deck]), [["Ann", "nl-fr"]]);
  assert.equal(await closeChallenge(cfg, got![0].id, fs.fetchFn), true);
  as(ann.s);
  assert.equal(await pendingChallenge(cfg, ann.me, toBob, fs.fetchFn), false, "the slot is free again");
  assert.equal(await sendChallenge(cfg, ann.me, toBob, "nl-fr", ANSWER, fs.fetchFn), "ok");
  assert.equal((await loadChallenges(cfg, ann.me, fs.fetchFn))!.length, 0, "the sender does not receive her own");
  setCloudAuth(null);
});

// @ts-expect-error the fake database is plain JavaScript
import { memoryRtdb } from "./fakertdb.mjs";
import { sendPresence, publishFriends } from "../src/core/presence";
import { rtGet, rtSet, SERVER_TIME } from "../src/core/rtdb";

test("deleting an account also erases the live data: online status, the list of friends allowed to see it and waiting invitations", async () => {
  const { fs, ann, bob } = await people();
  const db = memoryRtdb();
  const url = "https://demo-default-rtdb.europe-west1.firebasedatabase.app";
  const both = { projectId: "proj", apiKey: "K", databaseURL: url };
  const route = ((u: string, init?: RequestInit) => (String(u).startsWith(url) ? db.fetchFn(u, init) : fs.fetchFn(u, init))) as typeof fetch;
  // the fake database knows its users by "t:<uid>"
  const asLive = (s: { uid: string }) => setCloudAuth({ uid: s.uid, token: async () => "t:" + s.uid });
  asLive(ann.s);
  await sendPresence(both, ann.me.uid, "study", 0, route);
  await publishFriends(both, ann.me.uid, [bob.me.uid], route);
  asLive(bob.s);
  await publishFriends(both, bob.me.uid, [ann.me.uid], route);
  await rtSet(both, `inbox/${ann.me.uid}/${bob.me.uid}`, { id: `${bob.me.uid}__${ann.me.uid}`, name: "Bob", mode: "standard", t: SERVER_TIME }, route);
  asLive(ann.s);
  assert.equal(await deleteAccountData(both, ann.me.uid, { slug: "ann", name: "Ann" }, [], route), true);
  assert.equal(await rtGet(both, `presence/${ann.me.uid}`, route), null);
  assert.equal(await rtGet(both, `friends/${ann.me.uid}`, route), null);
  assert.equal(await rtGet(both, `inbox/${ann.me.uid}`, route), null);
  asLive(bob.s);
  assert.notEqual(await rtGet(both, `friends/${bob.me.uid}`, route), null, "somebody else's data is untouched");
  setCloudAuth(null);
});
