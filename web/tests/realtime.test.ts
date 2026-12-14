// The Realtime Database parts: the client and its live stream, presence for friends, the live controller, and the tower duel (net + rules + engine).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseConfig, setCloudAuth, type CloudConfig } from "../src/core/cloud";
import { applyAt, rtGet, rtRemove, rtSet, rtWatch, SERVER_TIME, type EventSourceLike } from "../src/core/rtdb";
import { activityText, clearPresence, clockOffset, isOnline, loadPresence, parsePresence, publishFriends, sendPresence } from "../src/core/presence";
import { Live, type LiveHost } from "../src/core/live";
import { answerInvite, cancelInvite, finished, loadInbox, parseDuel, parseInbox, removeDuel, reportFloor, sendInvite, verdict } from "../src/core/duelnet";
import { DuelRun, STANDARD_LEVEL, duelState } from "../src/dungeon/duel";
import { parseWords } from "../src/core/deck";
import { loadExamples } from "../src/core/tables";
import { VICTORY } from "../src/dungeon";
// @ts-expect-error the fake database is plain JavaScript
import { memoryRtdb } from "./fakertdb.mjs";

const cfg: CloudConfig = { projectId: "p", apiKey: "K", databaseURL: "https://demo-default-rtdb.europe-west1.firebasedatabase.app" };
const as = (uid: string) => setCloudAuth({ uid, token: async () => "t:" + uid });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const read = (p: string) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const words = parseWords(read("../../tests/fixtures/pl-en/words.json"));
const examples = loadExamples(read("../../tests/fixtures/pl-en/examples.json"));

test("the database address must be a Firebase address (the sign-in token is sent there)", () => {
  const ok = parseConfig({ projectId: "p", apiKey: "K", databaseURL: "https://x-default-rtdb.europe-west1.firebasedatabase.app/" });
  assert.equal(ok?.databaseURL, "https://x-default-rtdb.europe-west1.firebasedatabase.app");
  assert.equal(parseConfig({ projectId: "p", apiKey: "K", databaseURL: "https://x.firebaseio.com" })?.databaseURL, "https://x.firebaseio.com");
  for (const bad of ["http://x.firebaseio.com", "https://evil.example.com", "https://firebaseio.com.evil.com", "https://x.firebasedatabase.app.evil.com", "javascript:alert(1)", ""]) {
    assert.equal(parseConfig({ projectId: "p", apiKey: "K", databaseURL: bad })?.databaseURL, undefined, bad);
  }
  assert.equal(parseConfig({ projectId: "p", apiKey: "K" })?.databaseURL, undefined);
});

test("put and patch events build the value the stream follows", () => {
  let tree: unknown = applyAt(null, "/", { a: { x: 1 }, b: 2 }, false);
  assert.deepEqual(tree, { a: { x: 1 }, b: 2 });
  tree = applyAt(tree, "/a/y", 5, false);
  assert.deepEqual(tree, { a: { x: 1, y: 5 }, b: 2 });
  tree = applyAt(tree, "/a", { x: null, z: 9 }, true);
  assert.deepEqual(tree, { a: { y: 5, z: 9 }, b: 2 });
  tree = applyAt(tree, "/b", null, false);
  assert.deepEqual(tree, { a: { y: 5, z: 9 } });
  assert.equal(applyAt({ a: 1 }, "/", null, false), null);
});

test("rtWatch follows events, opens the stream again with a fresh token after a drop, and stops on close", async () => {
  as("ann");
  const sources: { url: string; listeners: Record<string, (e: { data?: string }) => void>; closed: boolean; onerror: ((e: unknown) => void) | null }[] = [];
  const make = (url: string): EventSourceLike => {
    const s = { url, listeners: {} as Record<string, (e: { data?: string }) => void>, closed: false, onerror: null as ((e: unknown) => void) | null,
      addEventListener(type: string, fn: (e: { data?: string }) => void) { s.listeners[type] = fn; }, close() { s.closed = true; } };
    sources.push(s);
    return s;
  };
  const seen: unknown[] = [];
  const w = rtWatch(cfg, "duels/x", (v) => seen.push(v), { make, reconnectMs: 10 });
  await sleep(20);
  assert.equal(sources.length, 1);
  assert.ok(sources[0].url.startsWith(cfg.databaseURL + "/duels/x.json?auth=t%3Aann"));
  sources[0].listeners.put({ data: JSON.stringify({ path: "/", data: { state: "invited" } }) });
  sources[0].listeners.patch({ data: JSON.stringify({ path: "/", data: { state: "go" } }) });
  sources[0].listeners.put({ data: JSON.stringify({ path: "/p/bob", data: { floor: 1 } }) });
  sources[0].listeners.put({ data: "not json" });
  assert.deepEqual(seen, [{ state: "invited" }, { state: "go" }, { state: "go", p: { bob: { floor: 1 } } }]);
  as("ann2");                                                  // the token changed: the reopened stream uses the new one
  sources[0].onerror?.(new Error("dropped"));
  assert.equal(sources[0].closed, true);
  await sleep(40);
  assert.equal(sources.length, 2);
  assert.ok(sources[1].url.includes("auth=t%3Aann2"));
  sources[1].listeners.cancel({});                             // refused by the rules: tries again later
  await sleep(40);
  assert.equal(sources.length, 3);
  w.close();
  await sleep(40);
  assert.equal(sources.length, 3);
  assert.equal(sources[2].closed, true);
});

test("reads and writes: nothing without a database or a sign-in, and a refusal is not an error", async () => {
  const db = memoryRtdb();
  setCloudAuth(null);
  assert.equal(await rtGet(cfg, "presence/x", db.fetchFn), undefined);
  assert.equal(await rtSet(cfg, "presence/x", { t: SERVER_TIME, on: "study" }, db.fetchFn), false);
  as("ann");
  assert.equal(await rtGet({ projectId: "p", apiKey: "K" }, "presence/ann", db.fetchFn), undefined);
  assert.equal(await sendPresence(cfg, "ann", "study", 0, db.fetchFn), true);
  assert.equal(await rtGet(cfg, "presence/bob", db.fetchFn), undefined);          // somebody else's: refused
  assert.equal(await rtSet(cfg, "presence/bob", { t: SERVER_TIME, on: "study" }, db.fetchFn), false);
  assert.equal(await rtRemove(cfg, "presence/ann", db.fetchFn), true);
  assert.equal(await rtGet(cfg, "presence/ann", db.fetchFn), null);
});

test("presence: only friends the player listed can read it, online means a recent write on the database's clock", async () => {
  const db = memoryRtdb({ skewMs: 120000 });                    // the database's clock is 2 minutes ahead of this phone
  as("ann"); assert.equal(await sendPresence(cfg, "ann", "tower", 7, db.fetchFn), true);
  as("bob"); assert.equal(await loadPresence(cfg, "ann", db.fetchFn), undefined);                     // Ann has not listed Bob
  as("ann"); assert.equal(await publishFriends(cfg, "ann", ["bob"], db.fetchFn), true);
  as("bob");
  const p = await loadPresence(cfg, "ann", db.fetchFn);
  assert.deepEqual(p && { on: p.on, f: p.f }, { on: "tower", f: 7 });
  as("cy"); assert.equal(await loadPresence(cfg, "ann", db.fetchFn), undefined);                      // nobody else
  as("ann");
  const off = await clockOffset(cfg, "ann", db.fetchFn);
  assert.ok(off !== null && Math.abs(off - 120000) < 1500, "the offset is found: " + off);
  assert.equal(isOnline(p ?? null, Date.now() + off!), true);
  assert.equal(isOnline(p ?? null, Date.now() + off! + 3 * 60000), false);
  assert.equal(isOnline(null, Date.now()), false);
  assert.equal(parsePresence({ t: 1, on: "dance" }), null);
  assert.equal(parsePresence({ t: "now", on: "study" }), null);
  assert.equal(activityText({ t: 1, on: "tower", f: 12 }), "In the Endless Tower, floor 12");
  assert.equal(activityText({ t: 1, on: "tower", f: 0 }), "In the Endless Tower");
  assert.equal(activityText({ t: 1, on: "duel", f: 3 }), "In a tower duel");
  assert.equal(await sendPresence(cfg, "ann", "study", 0, db.fetchFn), true);
  assert.equal(await clearPresence(cfg, "ann", db.fetchFn), true);
  as("bob"); assert.equal(await loadPresence(cfg, "ann", db.fetchFn), null);
});

function liveFor(uid: string, name: string, db: ReturnType<typeof memoryRtdb>, over: Partial<LiveHost> = {}, friends: string[] = []) {
  const state = { hidden: false, visible: true, on: { on: "study" as const } as { on: "study" | "review" | "dungeon" | "tower" | "duel" | "other"; f?: number } };
  const host: LiveHost = { cloud: () => { as(uid); return cfg; }, me: () => ({ uid, name }), hidden: () => state.hidden, visible: () => state.visible, activity: () => state.on, friendUids: async () => friends, ...over };
  const live = new Live(host, async (u, i) => { as(uid); return db.fetchFn(u, i); });
  return { live, state };
}

test("Live: presence is written, throttled, cleared while appearing offline, and the clock offset is learned", async () => {
  const db = memoryRtdb({ skewMs: 5000 });
  const { live, state } = liveFor("ann", "Ann", db);
  await live.beat(true);
  assert.equal((db.get(["presence", "ann"]) as { on: string }).on, "study");
  assert.ok(Math.abs(live.offset - 5000) < 1500, "offset " + live.offset);
  state.on = { on: "tower", f: 4 };
  const writes = db.stats.writes;
  await live.beat();                                             // within 15 s: not sent
  assert.equal(db.stats.writes, writes);
  await live.beat(true);
  assert.deepEqual({ on: (db.get(["presence", "ann"]) as { on: string }).on, f: (db.get(["presence", "ann"]) as { f: number }).f }, { on: "tower", f: 4 });
  live.duel = { floor: 9 };
  await live.beat(true);
  assert.deepEqual(db.get(["presence", "ann"]) && { on: (db.get(["presence", "ann"]) as { on: string }).on, f: (db.get(["presence", "ann"]) as { f: number }).f }, { on: "duel", f: 9 });
  state.hidden = true;                                           // Appear offline: nothing is written, what was written goes
  await live.beat(true);
  assert.equal(db.get(["presence", "ann"]), null);
  const after = db.stats.writes;
  await live.beat(true);
  assert.equal(db.stats.writes, after, "nothing more is written while hidden");
  state.hidden = false;
  await live.beat(true);
  assert.notEqual(db.get(["presence", "ann"]), null);
});

test("Live: the list of friends is published only when it changes; no database means no activity", async () => {
  const db = memoryRtdb();
  const { live } = liveFor("ann", "Ann", db, {}, ["bob"]);
  await live.refreshFriends();
  assert.deepEqual(db.get(["friends", "ann"]), { bob: true });
  const w = db.stats.writes;
  await live.setFriends(["bob"]);
  assert.equal(db.stats.writes, w);
  await live.setFriends(["bob", "cy"]);
  assert.deepEqual(db.get(["friends", "ann"]), { bob: true, cy: true });
  await live.setFriends([]);
  assert.equal(db.get(["friends", "ann"]), null);
  const none = liveFor("ann", "Ann", db, { cloud: () => ({ projectId: "p", apiKey: "K" }) });
  assert.equal(none.live.on, false);
  const before = db.stats.writes;
  await none.live.beat(true); await none.live.setFriends(["x"]); await none.live.pollInbox();
  assert.equal(db.stats.writes, before);
  const nobody = liveFor("ann", "Ann", db, { me: () => null });
  assert.equal(nobody.live.on, false);
});

test("a tower duel: invitation, answer, floors one step at a time, and the rules around them", async () => {
  const db = memoryRtdb();
  const f = (uid: string) => { as(uid); return async (u: string, i?: RequestInit) => { as(uid); return db.fetchFn(u, i); }; };
  const ann = { uid: "ann", name: "Ann" }, bob = { uid: "bob", name: "Bob" };
  const now = () => db.now();
  // not friends yet: the invitation is refused
  assert.equal(await sendInvite(cfg, ann, bob, "standard", now(), f("ann")), "error");
  as("bob"); await publishFriends(cfg, "bob", ["ann"], db.fetchFn);   // Bob lists Ann: she may invite him
  assert.equal(await sendInvite(cfg, ann, bob, "standard", now(), f("ann")), "ok");
  assert.equal(await sendInvite(cfg, ann, bob, "own", now(), f("ann")), "busy");           // one at a time
  // Bob sees the invitation in his inbox; Ann does not
  const inbox = await loadInbox(cfg, "bob", f("bob"));
  assert.equal(inbox?.length, 1);
  assert.deepEqual({ id: inbox![0].id, name: inbox![0].name, mode: inbox![0].mode, from: inbox![0].from }, { id: "ann__bob", name: "Ann", mode: "standard", from: "ann" });
  assert.equal(await rtGet(cfg, "inbox/bob", f("ann")), undefined);
  // a stranger can neither read the duel nor write into it
  assert.equal(await rtGet(cfg, "duels/ann__bob", f("cy")), undefined);
  assert.equal(await rtSet(cfg, "duels/ann__bob/p/cy", { floor: 0, t: SERVER_TIME }, f("cy")), false);
  // floors are refused before the guest says yes
  assert.equal(await reportFloor(cfg, "ann__bob", "ann", 0, false, f("ann")), false);
  // Ann cannot answer for Bob
  assert.equal(await rtSet(cfg, "duels/ann__bob/state", "go", f("ann")), false);
  assert.equal(await answerInvite(cfg, bob, inbox![0], true, f("bob")), true);
  assert.equal(db.get(["duels", "ann__bob", "state"]), "go");
  assert.equal(db.get(["inbox", "bob"]), null, "the invitation is taken from the inbox");
  const d = parseDuel("ann__bob", await rtGet(cfg, "duels/ann__bob", f("bob")));
  assert.deepEqual({ a: d?.a, b: d?.b, mode: d?.mode, state: d?.state }, { a: "ann", b: "bob", mode: "standard", state: "go" });

  // floors: start at 0, then one step at a time, not faster than 2.5 s
  assert.equal(await reportFloor(cfg, "ann__bob", "ann", 0, false, f("ann")), true);
  assert.equal(await reportFloor(cfg, "ann__bob", "ann", 2, false, f("ann")), false, "two floors at once");
  assert.equal(await reportFloor(cfg, "ann__bob", "ann", 1, false, f("ann")), false, "too fast");
  await sleep(2600);
  assert.equal(await reportFloor(cfg, "ann__bob", "ann", 1, false, f("ann")), true);
  assert.equal(await reportFloor(cfg, "ann__bob", "ann", 1, false, f("ann")), true, "a heartbeat with the same floor is fine");
  assert.equal(await reportFloor(cfg, "ann__bob", "bob", 0, false, f("ann")), false, "only my own floor");
  assert.equal(await reportFloor(cfg, "ann__bob", "ann", 1, true, f("ann")), true);
  assert.equal(await reportFloor(cfg, "ann__bob", "ann", 1, false, f("ann")), false, "nothing after done");
  const seen = parseDuel("ann__bob", await rtGet(cfg, "duels/ann__bob", f("bob")))!;
  assert.deepEqual({ floor: seen.p.ann.floor, done: seen.p.ann.done }, { floor: 1, done: true });
  assert.equal(finished(seen.p.ann, Date.now(), 75000), true);
  assert.equal(finished(seen.p.bob, Date.now(), 75000), false);
  assert.equal(finished({ floor: 3, t: Date.now() - 80000, done: false }, db.now(), 75000), true, "silent for too long: gone");
  assert.equal(verdict(4, 2), "win"); assert.equal(verdict(2, 4), "lose"); assert.equal(verdict(3, 3), "draw");
  // either player can remove it; afterwards a new invitation is possible
  assert.equal(await removeDuel(cfg, "ann__bob", f("bob")), true);
  assert.equal(await sendInvite(cfg, ann, bob, "own", now(), f("ann")), "ok");
  await cancelInvite(cfg, ann, "bob", f("ann"));
  assert.equal(db.get(["duels", "ann__bob"]), null);
  assert.equal(db.get(["inbox", "bob"]), null);
  // declined
  assert.equal(await sendInvite(cfg, ann, bob, "standard", now(), f("ann")), "ok");
  const again = (await loadInbox(cfg, "bob", f("bob")))![0];
  assert.equal(await answerInvite(cfg, bob, again, false, f("bob")), true);
  assert.equal(parseDuel("ann__bob", db.get(["duels", "ann__bob"]))?.state, "declined");
  // an old duel left behind does not block a new invitation
  const stale = db.now() + 25 * 60000;
  assert.equal(await sendInvite(cfg, ann, bob, "standard", stale, f("ann")), "ok");
  assert.deepEqual(parseInbox({ x: { id: "x__y", name: "X", mode: "own", t: 5 }, y: { id: 1 } }).map((i) => i.from), ["x"]);
  assert.equal(parseDuel("a", { a: "x" }), null);
});

test("Live: an invitation shows once, and a stale one never", async () => {
  const db = memoryRtdb();
  const f = (uid: string) => { as(uid); return async (u: string, i?: RequestInit) => { as(uid); return db.fetchFn(u, i); }; };
  as("bob"); await publishFriends(cfg, "bob", ["ann"], db.fetchFn);
  assert.equal(await sendInvite(cfg, { uid: "ann", name: "Ann" }, { uid: "bob", name: "Bob" }, "own", db.now(), f("ann")), "ok");
  const { live } = liveFor("bob", "Bob", db);
  const got: string[] = [];
  live.onInvite = (i) => got.push(i.name);
  await live.pollInbox(); await live.pollInbox();
  assert.deepEqual(got, ["Ann"], "shown once");
  const later = liveFor("bob", "Bob", db);
  later.live.onInvite = (i) => got.push("later " + i.name);
  later.live.offset = 4 * 60000;                                 // 4 minutes later on the database's clock: the invitation has faded
  await later.live.pollInbox();
  assert.deepEqual(got, ["Ann"]);
});

// ---------------------------------------------------------------------------------------------- the engine
test("the standard hero is the same for everybody, and a duel never touches the real save", () => {
  const save = { player: { name: "Zed", level: 5, max_hp: 100, hp: 100, coins: 321 }, dungeons: { tower: { best: 40, room: 12 } }, inventory: {}, missed: { x: 3 } };
  const before = JSON.stringify(save);
  const std = new DuelRun({ words }, examples, "standard", save, "Zed", "Polish", () => 0.5);
  assert.equal(std.hero.level, STANDARD_LEVEL);
  assert.equal(std.hero.hp, std.hero.max_hp);
  assert.equal(std.hero.stat_points, 0, "the points are spent");
  const total = Object.values(std.hero.stats).reduce((a, b) => a + b, 0);
  assert.equal(total, 2 * (STANDARD_LEVEL - 1));
  assert.equal(std.hero.coins, 0);
  const own = new DuelRun({ words }, examples, "own", save, "Zed", "Polish", () => 0.5);
  assert.equal(own.hero.level, 5, "my own hero as he is");
  assert.equal(own.floors, 0, "the real best floor and run stay out of it");
  assert.equal(own.hero.hp, own.hero.max_hp);
  assert.equal(JSON.stringify(save), before, "the save is not changed");
  assert.equal((duelState("own", save, "Zed") as { dungeons: Record<string, unknown> }).dungeons.tower, undefined);
});

test("a duel run: floors count up, rest floors heal and move on, no events, and wrong answers end it", () => {
  const run = new DuelRun({ words }, examples, "standard", null, "Zed", "Polish", () => 0.3);
  assert.equal(run.floor, 1);
  let rests = 0;
  for (let i = 0; i < 12; i++) {
    const q = run.question()!;
    assert.ok(q);
    const r = run.play(() => run.g.answer(q.answer));
    assert.equal(r.correct, true);
    assert.ok(r.state === VICTORY || r.damage_dealt >= 0);
    if (r.state === VICTORY) { run.next(); if (run.rested) rests++; }
    assert.equal(run.g.event, null, "no events in a duel");
    if (run.over) break;
  }
  assert.ok(run.floors >= 5, "floors are cleared: " + run.floors);
  assert.ok(rests >= 1, "floor 5 is a resting place");
  assert.equal(run.over, null);
  let guard = 0;
  while (!run.over && guard++ < 400) {
    const q = run.question();
    if (!q) break;
    const r = run.play(() => run.g.answer("zzzz-wrong"));
    if (r.state === VICTORY) run.next();
  }
  assert.equal(run.over, "dead");
});
