// The Friends page (More → Friends): your friends with their level, hero and companion, what they learn and when they were last here;
// requests to answer; adding a friend by typing their exact name; block, report and remove; an "appear offline" switch.
import { pic } from "./icons";
import { h } from "./h";
import { toggleRow, type Shell } from "./shell";
import { t } from "../i18n";
import { artUrl, hasArt, heroArt } from "../art";
import { languageInfo } from "../core/languages";
import { challengeInbox, challengeSheet } from "./challenge";
import { duelInviteSheet } from "./duel";
import { activityText, isOnline, loadPresence, type Presence } from "../core/presence";
import {
  acceptRequest, agoText, blockPlayer, closeChallenge, loadBlocks, loadCard, loadChallenges, loadLinks, lastSeen, pendingChallenge, removeLink, reportPlayer, sendRequest, unblockPlayer,
  challengeIdFor, type Card, type Challenge, type Link, type Links, type ReportReason,
} from "../core/friends";

/** The picture of a player: the hero (dressed as it is) with the companion at its side. */
export function lookOf(card: Card): HTMLElement {
  const src = heroArt(card.hero || null, card.weapon, card.armor) ?? "hero.png";
  return h("span", { class: "fr-look", "aria-hidden": "true" },
    h("img", { class: "fr-hero", src, alt: "", draggable: false }),
    card.pet ? (hasArt("companions", card.pet) ? h("img", { class: "fr-pet", src: artUrl("companions", card.pet), alt: "", draggable: false }) : h("span", { class: "fr-pet emoji" }, pic("friend_pet", "🐾"))) : null);
}

/** "Online", "Last seen 3 h ago" or "Offline". */
export function seenText(card: Card, now: number = Date.now()): { text: string; online: boolean } {
  const s = lastSeen(card, now);
  if (s.state === "online") return { text: t("Online"), online: true };
  if (s.state === "hidden") return { text: t("Offline"), online: false };
  const a = agoText(s.minutes);
  return { text: a.unit === "min" ? t(`Last seen ${a.n} min ago`) : a.unit === "h" ? t(`Last seen ${a.n} h ago`) : t(`Last seen ${a.n} days ago`), online: false };
}

export function friendsSheet(shell: Shell): void {
  const app = shell.app;
  const body = h("div", { class: "sheet-body fr-page" });
  let links: Links | null = null;
  let cards = new Map<string, Card | "error" | null>();
  let blocked: { uid: string; name: string }[] = [];
  let challenges: Challenge[] = [];
  let outgoing = new Set<string>();     // friends who have not answered my challenge yet
  let state: "loading" | "ready" | "offline" = "loading";
  let busy = false;
  let presence = new Map<string, Presence | null>();     // what friends are doing right now (live, from the Realtime Database)
  let poll: ReturnType<typeof setInterval> | null = null;
  const close = shell.sheet(body, { onClose: () => { if (poll) clearInterval(poll); poll = null; } });
  const liveOf = (uid: string): Presence | null => { const p = presence.get(uid) ?? null; return p && app.live && isOnline(p, app.live.serverNow()) ? p : null; };

  /** Who is online and what they do: read again every 15 seconds while this page is open. */
  async function loadLive() {
    const live = app.live, cloud = app.cloud;
    if (!live?.on || !cloud || !links) return;
    const friends = links.friends;
    await live.setFriends(friends.map((f) => f.uid));
    const next = new Map<string, Presence | null>();
    await Promise.all(friends.map(async (f) => { const p = await loadPresence(cloud, f.uid); if (p !== undefined) next.set(f.uid, p); }));
    presence = next;
    if (state === "ready" && !body.querySelector(".fr-add input:focus")) draw();
  }

  const me = () => app.me;
  async function refresh() {
    const m = me(), cloud = app.cloud;
    if (!m || !cloud) return;
    state = "loading"; draw();
    await app.touchPresence(true);
    const [l, b] = await Promise.all([loadLinks(cloud, m), loadBlocks(cloud, m)]);
    if (!l) { state = "offline"; draw(); return; }
    links = l; blocked = b ?? [];
    const next = new Map<string, Card | "error" | null>();
    await Promise.all(l.friends.map(async (f) => { next.set(f.uid, await loadCard(cloud, f.uid)); }));
    cards = next;
    challenges = (await loadChallenges(cloud, m)) ?? [];
    const waiting = await Promise.all(l.friends.map(async (f) => ((await pendingChallenge(cloud, m, f)) === true ? f.uid : "")));
    outgoing = new Set(waiting.filter(Boolean));
    state = "ready"; draw();
    await loadLive();
    if (!poll && app.live?.on) poll = setInterval(() => void loadLive(), 15000);
  }
  const act = async (fn: () => Promise<boolean>, ok: string, fail = "Could not do that. Try again.") => {
    if (busy) return; busy = true;
    try { shell.toast(t((await fn()) ? ok : fail)); } finally { busy = false; }
    await refresh();
  };

  function friendRow(l: Link): HTMLElement {
    const c = cards.get(l.uid);
    const card = c && c !== "error" ? c : null;
    const now = liveOf(l.uid);
    const seen = now ? { text: `${t("Online")} · ${t(activityText(now))}`, online: true } : card ? seenText(card) : null;
    return h("div", { class: "fr-row" },
      card ? lookOf(card) : h("span", { class: "fr-look empty", "aria-hidden": "true" }, pic("friend", "🙂")),
      h("div", { class: "fr-text" },
        h("b", null, now ? h("i", { class: "fr-dot name" }) : null, l.name),
        card ? h("span", { class: "muted" }, `${t(`Level ${card.level}`)} · ${card.title}`) : h("span", { class: "muted" }, "No card yet"),
        card && card.learning ? h("span", { class: "muted" }, t(`Learning ${languageInfo(card.learning).name}`)) : null,
        seen && h("span", { class: "fr-seen" + (seen.online ? " on" : "") }, seen.online ? h("i", { class: "fr-dot" }) : null, seen.text)),
      h("button", { class: "btn small", type: "button", "aria-label": "Options", onclick: () => playerMenu(l) }, "⋯"));
  }

  function playerMenu(l: Link) {
    const done = shell.sheet(h("div", { class: "sheet-body" }, h("h2", null, l.name),
      h("div", { class: "list" },
        h("button", { class: "list-btn", type: "button", onclick: () => { done(); void startChallenge(l); } }, "Challenge with a word"),
        app.live?.on ? h("button", { class: "list-btn", type: "button", onclick: () => { done(); startDuel(l); } }, "Tower duel") : null,
        outgoing.has(l.uid) ? h("button", { class: "list-btn", type: "button", onclick: () => { done(); void act(() => closeChallenge(app.cloud!, challengeIdFor(me()!.uid, l.uid)), "Challenge cancelled."); } }, "Cancel my challenge") : null,
        h("button", { class: "list-btn", type: "button", onclick: () => { done(); void (async () => { if (await shell.confirm("Remove friend?", `${l.name} will no longer see your card and you will not see theirs.`, "Remove", true)) await act(() => removeLink(app.cloud!, me()!, l), "Removed."); })(); } }, "Remove friend"),
        h("button", { class: "list-btn", type: "button", onclick: () => { done(); void (async () => { if (await shell.confirm("Block this player?", `${l.name} cannot send you requests any more and the friendship ends.`, "Block", true)) await act(() => blockPlayer(app.cloud!, me()!, l), "Blocked."); })(); } }, "Block"),
        h("button", { class: "list-btn", type: "button", onclick: () => { done(); reportSheet(l); } }, "Report"))));
  }

  function startChallenge(l: Link) {
    const c = cards.get(l.uid);
    if (!c || c === "error" || !c.learning) { shell.toast(t(`${l.name} has no card yet. Try again later.`)); return; }
    if (outgoing.has(l.uid)) { shell.toast(t(`${l.name} has not answered your last challenge yet.`)); return; }
    challengeSheet(shell, l, c.learning, c.lvl, () => void refresh());
  }

  function startDuel(l: Link) {
    duelInviteSheet(shell, l, !!liveOf(l.uid));
  }

  function reportSheet(l: Link) {
    const note = h("input", { type: "text", maxLength: 300, placeholder: "What happened? (optional)", class: "fr-input" });
    const send = (reason: ReportReason) => { done(); void act(() => reportPlayer(app.cloud!, me()!, l, reason, note.value.trim()), "Thank you. The report was sent."); };
    const done = shell.sheet(h("div", { class: "sheet-body" }, h("h2", null, `Report ${l.name}`),
      h("p", { class: "muted" }, "Pick the best reason. The report is read by the person who runs the app."), note,
      h("div", { class: "list" },
        h("button", { class: "list-btn", type: "button", onclick: () => send("name") }, "Rude or hateful name"),
        h("button", { class: "list-btn", type: "button", onclick: () => send("behaviour") }, "Bad behaviour"),
        h("button", { class: "list-btn", type: "button", onclick: () => send("other") }, "Something else"))));
  }

  function addBox(): HTMLElement {
    const input = h("input", { type: "text", maxLength: 40, placeholder: "Your friend's exact name", class: "fr-input", autocapitalize: "off", autocomplete: "off" });
    const go = async () => {
      const name = input.value.trim();
      if (!name || busy) return;
      busy = true;
      const r = await sendRequest(app.cloud!, me()!, name);
      busy = false;
      const msg = { ok: `Request sent to ${name}.`, unknown: "No player has this name.", self: "That is your own name.", exists: `You already asked ${name}.`, blocked: "The request could not be sent.", error: "Could not reach the server. Try again." }[r];
      shell.toast(t(msg));
      if (r === "ok") { input.value = ""; await refresh(); }
    };
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") void go(); });
    return h("div", { class: "fr-add" }, input, h("button", { class: "btn primary", type: "button", onclick: () => void go() }, "Send request"));
  }

  function draw() {
    const typed = (body.querySelector(".fr-add input") as HTMLInputElement | null)?.value ?? "";
    body.replaceChildren();
    body.append(h("div", { class: "row-top" }, h("h2", null, "Friends"), h("button", { class: "btn small", type: "button", onclick: () => close() }, "Close")));
    if (!me()) { body.append(h("p", { class: "muted" }, "To use friends, sign in with an account and choose your name (More → Profile).")); return; }
    const box = addBox();
    (box.querySelector("input") as HTMLInputElement).value = typed;
    body.append(box);
    if (state === "loading") { body.append(h("p", { class: "muted" }, "Loading…")); }
    else if (state === "offline") { body.append(h("p", { class: "muted" }, "Could not reach the server."), h("button", { class: "btn", type: "button", onclick: () => void refresh() }, "Try again")); }
    else if (links) {
      if (links.incoming.length) body.append(h("h3", null, "Requests"), h("div", { class: "stack" }, links.incoming.map((l) =>
        h("div", { class: "fr-row" }, h("span", { class: "fr-look empty", "aria-hidden": "true" }, pic("friend", "🙂")), h("div", { class: "fr-text" }, h("b", null, l.name), h("span", { class: "muted" }, "wants to be your friend")),
          h("button", { class: "btn small primary", type: "button", onclick: () => void act(() => acceptRequest(app.cloud!, me()!, l), "You are friends now.") }, "Accept"),
          h("button", { class: "btn small", type: "button", onclick: () => playerMenuRequest(l) }, "⋯")))));
      if (challenges.length) body.append(h("h3", null, "Challenges"), h("div", { class: "stack" }, challenges.map((c) =>
        h("div", { class: "fr-row" }, h("span", { class: "fr-look empty", "aria-hidden": "true" }, pic("levels", "🎯")), h("div", { class: "fr-text" }, h("b", null, c.fromName), h("span", { class: "muted" }, "challenges you with a word")),
          h("button", { class: "btn small primary", type: "button", onclick: () => void challengeInbox(shell, true) }, "Open")))));
      const onlineNow = links.friends.filter((f) => liveOf(f.uid)).length;
      body.append(h("h3", null, "Friends", onlineNow ? h("span", { class: "fr-count" }, ` · ${t(`${onlineNow} online`)}`) : null));
      const ordered = links.friends.slice().sort((a, b) => Number(!!liveOf(b.uid)) - Number(!!liveOf(a.uid)));
      body.append(links.friends.length ? h("div", { class: "stack" }, ordered.map(friendRow)) : h("p", { class: "muted" }, "No friends yet. Type a friend's exact name above to send a request."));
      if (links.outgoing.length) body.append(h("h3", null, "Sent requests"), h("div", { class: "stack" }, links.outgoing.map((l) =>
        h("div", { class: "fr-row" }, h("div", { class: "fr-text" }, h("b", null, l.name), h("span", { class: "muted" }, "waiting for an answer")),
          h("button", { class: "btn small", type: "button", onclick: () => void act(() => removeLink(app.cloud!, me()!, l), "Cancelled.") }, "Cancel")))));
      body.append(h("h3", null, "Privacy"), h("div", { class: "group" },
        toggleRow("Appear offline", "Friends can still see your level and hero, but not when you were last here", app.settings.friendsHidden, (v) => { app.settings.friendsHidden = v; app.saveSettings(); void app.touchPresence(true); void app.live?.beat(true); })));
      if (blocked.length) body.append(h("h3", null, "Blocked players"), h("div", { class: "stack" }, blocked.map((b) =>
        h("div", { class: "fr-row" }, h("div", { class: "fr-text" }, h("b", null, b.name)),
          h("button", { class: "btn small", type: "button", onclick: () => void act(() => unblockPlayer(app.cloud!, me()!, b.uid), "Unblocked.") }, "Unblock")))));
    }
    body.append(h("p", { class: "muted", style: { fontSize: "13px" } }, "Only your friends can see your card. Report or block a player from the ⋯ menu."),
      h("p", { style: { fontSize: "13px" } }, h("a", { href: "privacy.html", target: "_blank", rel: "noopener" }, "Questions or problems? Contact details are in the Privacy policy.")));
  }

  function playerMenuRequest(l: Link) {
    const done = shell.sheet(h("div", { class: "sheet-body" }, h("h2", null, l.name), h("div", { class: "list" },
      h("button", { class: "list-btn", type: "button", onclick: () => { done(); void act(() => removeLink(app.cloud!, me()!, l), "Declined."); } }, "Decline"),
      h("button", { class: "list-btn", type: "button", onclick: () => { done(); void act(() => blockPlayer(app.cloud!, me()!, l), "Blocked."); } }, "Block"),
      h("button", { class: "list-btn", type: "button", onclick: () => { done(); reportSheet(l); } }, "Report"))));
  }

  draw();
  void refresh();
}
