// The live side of a signed-in player: his presence for friends, the list of friends allowed to see it, the clock of the database,
// and the invitations to a tower duel waiting in his inbox. Nothing runs when there is no Realtime Database in the config,
// and nothing is written while the player appears offline.
import { BEAT_MS, clearPresence, clockOffset, publishFriends, sendPresence, type Activity } from "./presence";
import { INVITE_MS, loadInbox, type Invite } from "./duelnet";
import { rtdbOn } from "./rtdb";
import type { CloudConfig, FetchFn } from "./cloud";

export interface LiveHost {
  cloud(): CloudConfig | null;
  me(): { uid: string; name: string } | null;
  hidden(): boolean;                                   // "Appear offline"
  visible(): boolean;                                  // the app is on screen
  activity(): { on: Activity; f?: number };
  friendUids(): Promise<string[] | null>;              // the accepted friends (null: could not be read)
}

export const MIN_BEAT_MS = 15000;                      // a change of screen sends presence at most this often
export const INBOX_MS = 12000;
export const FRIENDS_MS = 10 * 60000;

export class Live {
  offset = 0;                                          // the database's clock minus this phone's (ms)
  duel: { floor: number } | null = null;               // set while a tower duel is open
  onInvite: ((i: Invite) => void) | null = null;
  private lastBeat = 0;
  private published = "";
  private wasHidden = false;
  private seen = new Set<string>();
  private timers: ReturnType<typeof setInterval>[] = [];

  constructor(private host: LiveHost, private fetchFn: FetchFn = fetch, private clock: () => number = Date.now) {}

  get cloud(): (CloudConfig & { databaseURL: string }) | null { const c = this.host.cloud(); return rtdbOn(c) && this.host.me() ? c : null; }
  get on(): boolean { return !!this.cloud; }
  serverNow(): number { return this.clock() + this.offset; }

  /** Send my presence now (at most every 15 s unless `force`). Appearing offline removes it instead. */
  async beat(force = false): Promise<void> {
    const c = this.cloud, me = this.host.me();
    if (!c || !me) return;
    const now = this.clock();
    if (this.host.hidden()) {
      if (!this.wasHidden) { this.wasHidden = true; await clearPresence(c, me.uid, this.fetchFn); }
      return;
    }
    this.wasHidden = false;
    if (!force && now - this.lastBeat < MIN_BEAT_MS) return;
    this.lastBeat = now;
    const a = this.duel ? { on: "duel" as Activity, f: this.duel.floor } : this.host.activity();
    if (!(await sendPresence(c, me.uid, a.on, a.f ?? 0, this.fetchFn))) { this.lastBeat = 0; return; }
    const off = await clockOffset(c, me.uid, this.fetchFn, this.clock);
    if (off !== null) this.offset = off;
  }

  /** Tell the database who may read my presence (called whenever the list of friends is known). */
  async setFriends(uids: string[]): Promise<void> {
    const c = this.cloud, me = this.host.me();
    if (!c || !me) return;
    const key = [...uids].sort().join(",");
    if (key === this.published) return;
    if (await publishFriends(c, me.uid, uids, this.fetchFn)) this.published = key;
  }
  async refreshFriends(): Promise<void> {
    const uids = await this.host.friendUids();
    if (uids) await this.setFriends(uids);
  }

  /** Look in the inbox for a new invitation (one that is not older than 3 minutes). */
  async pollInbox(): Promise<void> {
    const c = this.cloud, me = this.host.me();
    if (!c || !me || !this.onInvite) return;
    const list = await loadInbox(c, me.uid, this.fetchFn);
    if (!list) return;
    for (const inv of list) {
      const key = `${inv.id}@${inv.t}`;
      if (this.seen.has(key) || this.serverNow() - inv.t > INVITE_MS) continue;
      this.seen.add(key);
      this.onInvite(inv);
    }
  }
  /** An invitation that was answered or dismissed does not come back. */
  forget(inv: Invite): void { this.seen.add(`${inv.id}@${inv.t}`); }

  /** Start the timers (only while the app is visible). */
  start(): void {
    if (this.timers.length) return;
    const run = (fn: () => void) => () => { if (this.host.visible()) fn(); };
    void this.refreshFriends().then(() => this.beat(true));
    this.timers.push(
      setInterval(run(() => void this.beat(true)), BEAT_MS),
      setInterval(run(() => void this.pollInbox()), INBOX_MS),
      setInterval(run(() => void this.refreshFriends()), FRIENDS_MS));
  }
  stop(): void { this.timers.forEach(clearInterval); this.timers = []; }
}
