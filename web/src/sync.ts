// Keeps this phone and the online copy the same (added words, deleted / edited cards, progress); see core/cloud.ts.
import { loadConfig, syncOnline, docId, type CloudConfig, type SyncData } from "./core/cloud";

export interface SyncHost {
  readonly userSlug: string;
  readonly deckId: string;
  /** What this phone has right now. */
  snapshot(): SyncData;
  /** Take what came from online (put together with what is here): the host merges it with its own current state. */
  adopt(data: SyncData): void;
}

export type CloudStatus = "off" | "saved" | "waiting";

export class CloudSync {
  /** "off": no online storage set up; "saved"; "waiting": could not reach it, tried again later. */
  status: CloudStatus = "off";
  private config: CloudConfig | null | undefined;
  private running: Promise<void> | null = null;
  private again = false;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(private host: SyncHost) {}

  /** Sync now. A call while a sync is running makes it run once more afterwards, so nothing newer is missed. */
  run(): Promise<void> {
    if (this.running) { this.again = true; return this.running; }
    this.running = (async () => { do { this.again = false; await this.once(); } while (this.again); })().finally(() => { this.running = null; });
    return this.running;
  }

  /** Sync soon (many changes in a row, like answering cards, become one sync). */
  later(ms = 20_000): void {
    if (this.timer) return;
    this.timer = setTimeout(() => { this.timer = null; void this.run(); }, ms);
  }

  private async once(): Promise<void> {
    if (this.config === undefined) this.config = await loadConfig();
    if (!this.config) { this.status = "off"; return; }
    const r = await syncOnline(this.config, docId(this.host.userSlug, this.host.deckId), this.host.snapshot());
    if (!r) { this.status = "waiting"; return; }
    if (r.changed) this.host.adopt(r.data);
    this.status = r.saved ? "saved" : "waiting";
  }
}
