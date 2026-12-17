// Tower duels: invite a friend, answer an invitation, and the duel screen (both players climb the Endless Tower at once; the higher floor wins).
// The rules and the hero live in src/dungeon/duel.ts, the online part in src/core/duelnet.ts. A duel gives and takes nothing.
import { pic, setTimer, timerEl } from "./icons";
import { h, clear } from "./h";
import { t } from "../i18n";
import type { Shell } from "./shell";
import { bar, monsterSprite } from "./dungeon";
import { accentRow, answerInput } from "./quiz";
import { heroArt } from "../art";
import { languageInfo } from "../core/languages";
import { ARMOR, WEAPON, VICTORY, abilities } from "../dungeon";
import { COUNTDOWN_S, DUEL_MS, DuelRun, LEFT_MS, STANDARD_LEVEL, type DuelMode } from "../dungeon/duel";
import { answerInvite, cancelInvite, finished, parseDuel, removeDuel, reportFloor, sendInvite, verdict, INVITE_MS, type DuelNode, type Floor, type Invite } from "../core/duelnet";
import { rtGet, rtWatch, type Watch } from "../core/rtdb";
import { DUNGEON_MIN_WORDS } from "../state";
import type { Link } from "../core/friends";

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const clock = (ms: number) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };

/** What each choice means, in words the player reads before inviting or accepting. */
function modeLines(mode: DuelMode): string[] {
  return [
    mode === "standard" ? t(`Both of you play the standard hero: level ${STANDARD_LEVEL}, no gear, no companion. It is a fair fight.`) : t("Each of you plays his own hero, with his level and gear as they are now."),
    t(`You have ${DUEL_MS / 60000} minutes. The higher floor of the Endless Tower wins.`),
    t("A duel gives no coins, XP or loot, and items cannot be used. The words come from your own list."),
  ];
}
const enoughWords = (shell: Shell): boolean => {
  const n = shell.app.deck?.words.length ?? 0;
  if (n >= DUNGEON_MIN_WORDS) return true;
  shell.toast(t(`A duel needs at least ${DUNGEON_MIN_WORDS} words.`));
  return false;
};

// ------------------------------------------------------------------------------------------------------------- the inviter
export function duelInviteSheet(shell: Shell, friend: Link, friendOnline: boolean): void {
  const app = shell.app, live = app.live, cloud = app.cloud, me = app.me;
  if (!live?.on || !cloud || !me) return;
  if (live.duel) { shell.toast(t("You are already in a duel.")); return; }
  if (!enoughWords(shell)) return;
  let mode: DuelMode = "standard", waiting = false, watch: Watch | null = null, timer: ReturnType<typeof setTimeout> | null = null, finishedUp = false;
  const body = h("div", { class: "sheet-body" });
  const cleanup = () => { watch?.close(); watch = null; if (timer) clearTimeout(timer); timer = null; };
  const close = shell.sheet(body, { onClose: () => { cleanup(); if (waiting && !finishedUp) void cancelInvite(cloud, me, friend.uid); } });
  const pick = (m: DuelMode, title: string, text: string) =>
    h("button", { class: "list-btn" + (mode === m ? " picked" : ""), type: "button", onclick: () => { mode = m; draw(); } }, h("b", null, title), h("div", { class: "muted" }, text));

  function draw() {
    body.replaceChildren(h("h2", null, `Tower duel with ${friend.name}`),
      h("p", { class: "muted" }, "Pick the hero you both play."),
      h("div", { class: "list" }, pick("standard", "Standard hero", t(`Level ${STANDARD_LEVEL}, no gear. A fair fight.`)), pick("own", "My hero", "Each plays his own hero, as he is now.")),
      ...modeLines(mode).slice(1).map((l) => h("p", { class: "muted", style: { fontSize: "13px" } }, l)),
      ...(friendOnline ? [] : [h("p", { class: "muted" }, `${friend.name} does not seem to be online right now.`)]),
      h("button", { class: "btn primary wide", type: "button", onclick: () => void invite() }, `Invite ${friend.name}`));
  }
  async function invite() {
    const r = await sendInvite(cloud!, { uid: me!.uid, name: me!.name }, { uid: friend.uid, name: friend.name }, mode, live!.serverNow());
    if (r === "busy") { shell.toast(t(`You already have a duel with ${friend.name}.`)); return; }
    if (r === "error") { shell.toast(t("Could not reach the server. Try again.")); return; }
    waiting = true;
    body.replaceChildren(h("h2", null, `Waiting for ${friend.name}…`), h("p", { class: "muted" }, "The invitation is open for 3 minutes. Your friend sees it when the app is open."),
      h("button", { class: "btn wide", type: "button", onclick: () => close() }, "Cancel"));
    const id = `${me!.uid}__${friend.uid}`;
    watch = rtWatch(cloud!, `duels/${id}`, (v) => {
      const d = parseDuel(id, v);
      if (!d || finishedUp) return;
      if (d.state === "go") { finishedUp = true; cleanup(); close(); openDuel(shell, d, "host"); }
      else if (d.state === "declined") { finishedUp = true; cleanup(); close(); shell.toast(t(`${friend.name} declined.`)); void cancelInvite(cloud!, me!, friend.uid); }
    });
    timer = setTimeout(() => { if (finishedUp) return; finishedUp = true; cleanup(); close(); shell.toast(t(`${friend.name} did not answer.`)); void cancelInvite(cloud!, me!, friend.uid); }, INVITE_MS);
  }
  draw();
}

// ------------------------------------------------------------------------------------------------------------- the guest
export function duelInvitationSheet(shell: Shell, inv: Invite): void {
  const app = shell.app, live = app.live, cloud = app.cloud, me = app.me;
  if (!live?.on || !cloud || !me || live.duel) return;
  let answered = false;
  const done = shell.sheet(h("div", { class: "sheet-body" }, h("h2", null, `${inv.name} invites you to a tower duel`),
    ...modeLines(inv.mode).map((l) => h("p", { class: "muted" }, l)),
    h("div", { class: "btn-row" },
      h("button", { class: "btn primary", type: "button", onclick: () => void accept() }, "Accept"),
      h("button", { class: "btn", type: "button", onclick: () => { answered = true; live.forget(inv); done(); } }, "Not now"),
      h("button", { class: "btn danger", type: "button", onclick: () => void decline() }, "Decline"))), { onClose: () => live.forget(inv) });
  async function decline() { if (answered) return; answered = true; live!.forget(inv); done(); await answerInvite(cloud!, me!, inv, false); }
  async function accept() {
    if (answered || !enoughWords(shell)) return;
    answered = true; live!.forget(inv);
    const ok = await answerInvite(cloud!, me!, inv, true);
    const d = ok ? parseDuel(inv.id, await rtGet(cloud!, `duels/${inv.id}`)) : null;
    done();
    if (!d || d.state !== "go") { shell.toast(t("The invitation is no longer valid.")); return; }
    openDuel(shell, d, "guest");
  }
}

// ------------------------------------------------------------------------------------------------------------- the duel
export function openDuel(shell: Shell, node: DuelNode, role: "host" | "guest"): void {
  const app = shell.app, cloud = app.cloud, live = app.live, me = app.me;
  if (!cloud || !live || !me) return;
  const id = node.id, oppUid = role === "host" ? node.b : node.a, oppName = role === "host" ? node.bName : node.aName;
  const info = languageInfo(app.deckId);
  let run: DuelRun;
  try { run = new DuelRun(app.deck!, app.examples, node.mode, app.dungeonSave, me.name, info.name); }
  catch { shell.toast(t("The duel could not start.")); return; }

  live.duel = { floor: 1 };
  (window as { __duelRun?: DuelRun }).__duelRun = run;   // handy for tests, like __app
  document.body.classList.add("in-duel");                  // sheets and toasts opened from now on show above the duel screen
  const under = [...document.querySelectorAll(".sheet, .sheet-backdrop")];   // the Friends page etc. stay below it
  under.forEach((e) => e.classList.add("under-duel"));
  void live.beat(true);
  const root = h("div", { class: "dg duel-screen screen" });
  document.body.append(root);

  let phase: "count" | "play" | "over" | "result" = "count";
  let count = COUNTDOWN_S, startedAt = 0, ticks = 0;
  let q: ReturnType<DuelRun["question"]> = null, remaining = 0;
  let fb: { text: string; ok: boolean } | null = null, flash = "";
  let latest: DuelNode | null = node, oppGone = false;
  let reported = 0, lastWrite = 0, pumping = false, wantDone = false, doneSent = false;
  let clockEl: HTMLElement | null = null, scoreEl: HTMLElement | null = null;

  const oppFloor = (): Floor | undefined => latest?.p[oppUid];
  const mineFloor = (): number => Math.max(latest?.p[me.uid]?.floor ?? 0, reported);
  const oppState = (): "waiting" | "playing" | "done" | "left" => {
    const f = oppFloor();
    if (oppGone) return "left";
    if (f?.done) return "done";
    if (startedAt && live.serverNow() - (f?.t ?? startedAt + live.offset) > LEFT_MS) return "left";
    return f ? "playing" : "waiting";
  };
  const heroSrc = () => { const w = run.g.inventory.equipped; return heroArt(app.hero, node.mode === "own" && !!w[WEAPON], node.mode === "own" && !!w[ARMOR]) ?? "hero.png"; };

  // --- online: my floor goes up one step at a time (the rules allow one floor per write, 2.5 s apart)
  async function pump() {
    if (pumping) return;
    pumping = true;
    let failed = false;
    try {
      while (reported < run.floors) {
        const wait = 2600 - (Date.now() - lastWrite);
        if (wait > 0) await sleep(wait);
        if (!(await reportFloor(cloud!, id, me!.uid, reported + 1, false))) { failed = true; break; }
        reported++; lastWrite = Date.now();
      }
      if (!failed && wantDone && !doneSent) { if (await reportFloor(cloud!, id, me!.uid, reported, true)) { doneSent = true; lastWrite = Date.now(); } else failed = true; }
    } finally { pumping = false; }
    if (!failed && (reported < run.floors || (wantDone && !doneSent))) void pump();
  }
  const watch = rtWatch(cloud, `duels/${id}`, (v) => {
    const d = parseDuel(id, v);
    if (d) latest = d; else if (phase !== "count") oppGone = true;
    updateHud(); maybeResult();
  });

  // --- the game
  function ask() { q = run.question(); remaining = q?.time_limit ?? 0; if (!q) { fb = { text: t("No usable card for this fight."), ok: false }; endRun(); } }
  function answer(fn: () => ReturnType<DuelRun["play"]>) {
    const r = run.play(fn as never);
    fb = { text: r.message, ok: r.correct || r.free };
    flash = r.damage_dealt ? "m" : r.damage_taken ? "p" : "";
    if (r.state === VICTORY) {
      run.next();
      fb.text += `\n${t(`Floor ${run.floors} cleared!`)}` + (run.rested ? `\n${t("A resting place: you recover some HP.")}` : "");
      if (live!.duel) live!.duel.floor = run.floor;
      void pump();
    }
    if (run.over) { endRun(); return; }
    ask();
    if (phase === "play") renderPlay();
  }
  function endRun(reason: "dead" | "time" | "left" = "dead") {
    if (phase === "over" || phase === "result") return;
    run.over = run.over ?? reason; phase = "over"; wantDone = true;
    void pump();
    renderOver(); maybeResult();
  }

  const tick = () => {
    ticks++;
    if (phase === "count") { count--; if (count <= 0) { phase = "play"; startedAt = Date.now(); void reportFloor(cloud, id, me.uid, 0, false); lastWrite = Date.now(); ask(); if (phase === "play") renderPlay(); } else renderCount(); return; }
    if (phase === "play") {
      if (Date.now() - startedAt >= DUEL_MS) { endRun("time"); return; }
      if (q?.time_limit) { remaining -= 1; const el = root.querySelector(".timer"); if (el) { setTimer(el, `${Math.max(0, remaining)}s`); el.classList.toggle("low", remaining <= 3); } if (remaining <= 0) { answer(() => run.g.timeout()); return; } }
      if (ticks % 20 === 0 && !pumping) { lastWrite = Date.now(); void reportFloor(cloud, id, me.uid, reported, false); }
    }
    updateHud(); maybeResult();
  };
  const interval = setInterval(tick, 1000);

  function leave() {
    clearInterval(interval); watch.close(); root.remove(); delete (window as { __duelRun?: DuelRun }).__duelRun; document.body.classList.remove("in-duel"); under.forEach((e) => e.classList.remove("under-duel"));
    live!.duel = null; void live!.beat(true);
    if (role === "host") void removeDuel(cloud!, id);
  }

  // --- screens
  function updateHud() {
    if (clockEl) { clockEl.hidden = phase !== "play"; if (phase === "play") setTimer(clockEl, clock(DUEL_MS - (Date.now() - startedAt))); }
    if (scoreEl) {
      const s = oppState();
      scoreEl.textContent = `${t("You")} ${run.floors} · ${oppName} ${oppFloor()?.floor ?? 0}` + (s === "done" ? " ✔" : s === "left" ? ` (${t("left")})` : "");
    }
  }
  function hud(): HTMLElement {
    clockEl = timerEl("", "duel-clock", "span"); scoreEl = h("b", { class: "duel-score" });
    const el = h("div", { class: "duel-hud" }, clockEl, scoreEl,
      h("button", { class: "btn small ghost", type: "button", onclick: () => void (async () => { if (await shell.confirm("Give up the duel?", "The floors you cleared count as your result.", "Give up", true)) endRun("dead"); })() }, "Give up"));
    updateHud();
    return el;
  }
  function renderCount() {
    clear(root);
    root.append(h("div", { class: "duel-center" }, h("h2", null, `Tower duel: you and ${oppName}`), h("div", { class: "duel-count" }, String(Math.max(1, count))), ...modeLines(node.mode).slice(0, 1).map((l) => h("p", { class: "muted" }, l))));
  }
  function renderPlay() {
    clear(root);
    const g = run.g, b = g.battle;
    if (!b || !q) return;
    const spec = b.monster.spec, p = g.player;
    const what = q.kind === "cloze" ? "Fill in the blank" : q.reverse ? `Type it in ${info.name}` : `Translate to ${info.translation}`;
    const prompt = h("div", { class: "panel prompt-card" }, h("div", { class: "muted" }, what), h("div", { class: "prompt" + (q.kind === "cloze" ? " cloze" : "") }, q.prompt));
    if (q.kind === "cloze" && q.gloss) prompt.append(h("div", { class: "muted" }, `Meaning: ${q.gloss}`));
    if (q.time_limit) prompt.append(timerEl(`${Math.max(0, remaining)}s`));
    const hint = q.show_first || q.show_count ? b.hint_text() : "";
    if (hint) prompt.append(h("div", { class: "hinttext" }, hint));
    const arena = h("div", { class: "arena" },
      h("div", { class: "side" }, h("div", { class: "pair" }, h("img", { class: "hero-img hero" + (flash === "p" ? " flash" : ""), src: heroSrc(), alt: "Your hero", draggable: false })), bar(p.hp, p.max_hp, "hp", `${p.hp}/${p.max_hp}`)),
      h("div", { class: "vs" }, "VS"),
      h("div", { class: "side" }, monsterSprite(spec.key, "monster" + (flash === "m" ? " flash" : "")), bar(b.monster.hp, b.monster.max_hp, "mhp", `${t(b.monster.name)} ${b.monster.hp}/${b.monster.max_hp}`)));
    const abil = abilities(spec, info.name);
    const mid = h("div", { class: "scroll-body stack fight-body" }, h("div", { class: "fight-head" }, h("div", null, h("b", null, `${t("Floor")} ${run.floor}`), spec.boss ? " 👑" : "")),
      prompt, arena, abil.length ? h("div", { class: "muted abil" }, abil.join(" · ")) : null,
      fb ? h("div", { class: "feedback " + (fb.ok ? "ok" : "bad"), role: "status" }, fb.text) : null);
    const input = answerInput(q.reverse ? `Type it in ${info.name}…` : `Type it in ${info.translation}…`, info.code);
    const submit = () => { const s = input.value.trim(); if (s) answer(() => run.g.answer(s)); };
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); submit(); } });
    const bottom = h("div", { class: "answerbar" }, ...(q.reverse ? [accentRow(input, app.deckId)] : []), input,
      h("div", { class: "actions" }, h("button", { class: "btn", type: "button", onclick: () => answer(() => run.g.skip()) }, "Skip"), h("button", { class: "btn primary", type: "button", onclick: submit }, "⚔ Attack")));
    root.append(hud(), mid, bottom);
    flash = "";
    setTimeout(() => input.focus(), 0);
  }
  function renderOver() {
    clear(root);
    clockEl = null; scoreEl = null;
    const why = run.over === "time" ? "Time is up!" : run.over === "left" ? "You left the duel." : "Your hero has fallen.";
    root.append(h("div", { class: "duel-center" }, h("h2", null, why), h("p", null, `You reached floor ${run.floors}.`), h("p", { class: "muted duel-wait" }, `Waiting for ${oppName}…`),
      h("p", { class: "muted duel-oppline" }), h("button", { class: "btn", type: "button", onclick: () => finish() }, "Leave")));
    updateOver();
  }
  function updateOver() {
    const el = root.querySelector(".duel-oppline");
    if (el) el.textContent = `${oppName}: ${t("floor")} ${oppFloor()?.floor ?? 0}`;
  }
  function maybeResult() {
    if (phase === "over") updateOver();
    if (phase !== "over") return;
    const s = oppState();
    if (s === "done" || s === "left") { if (!doneSent && !pumping) void pump(); showResult(); }
  }
  function showResult() {
    if (phase === "result") return;
    phase = "result";
    const mine = mineFloor(), theirs = oppFloor()?.floor ?? 0, v = verdict(mine, theirs);
    clear(root);
    root.append(h("div", { class: "duel-center" },
      h("h2", null, v === "win" ? ["You win!", " ", pic("victory", "🏆")] : v === "lose" ? `${oppName} wins` : "A draw"),
      h("p", null, `You: floor ${mine} · ${oppName}: floor ${theirs}`),
      oppState() === "left" ? h("p", { class: "muted" }, `${oppName} left the duel.`) : null,
      h("p", { class: "muted" }, "A duel gives no rewards. Thanks for playing!"),
      h("button", { class: "btn primary wide", type: "button", onclick: () => finish() }, "Done")));
  }
  function finish() { leave(); }

  renderCount();
}
