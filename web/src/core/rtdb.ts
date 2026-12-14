// Firebase Realtime Database over plain web calls (no library): small reads and writes, and a live stream of one place.
// It carries what must be fast and short-lived: who is online, and the floors of a tower duel. Everything else stays in Firestore.
// The sign-in token goes in the address (?auth=), the way the database's REST interface wants it.
import { cloudToken, type CloudConfig, type FetchFn } from "./cloud";

/** Written in place of a number: the database puts its own clock there (so a phone with a wrong clock cannot lie). */
export const SERVER_TIME = { ".sv": "timestamp" } as const;

export const rtdbOn = (c: CloudConfig | null | undefined): c is CloudConfig & { databaseURL: string } => !!c?.databaseURL;

async function address(c: CloudConfig, path: string): Promise<string | null> {
  if (!c.databaseURL) return null;
  const token = await cloudToken();
  if (!token) return null;
  return `${c.databaseURL}/${path.replace(/^\/+|\/+$/g, "")}.json?auth=${encodeURIComponent(token)}`;
}

/** The value at `path`: null when there is nothing; undefined when it could not be reached (or not allowed). */
export async function rtGet(c: CloudConfig, path: string, fetchFn: FetchFn = fetch): Promise<unknown> {
  try {
    const u = await address(c, path);
    if (!u) return undefined;
    const res = await fetchFn(u);
    return res.ok ? await res.json() : undefined;
  } catch { return undefined; }
}

async function write(c: CloudConfig, path: string, method: "PUT" | "PATCH" | "DELETE", body: unknown, fetchFn: FetchFn): Promise<boolean> {
  try {
    const u = await address(c, path);
    if (!u) return false;
    const res = await fetchFn(u, method === "DELETE" ? { method } : { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    return res.ok;
  } catch { return false; }
}
/** Replace the value at `path`. */
export const rtSet = (c: CloudConfig, path: string, value: unknown, fetchFn: FetchFn = fetch) => write(c, path, "PUT", value, fetchFn);
/** Change only the given children of `path`. */
export const rtUpdate = (c: CloudConfig, path: string, value: Record<string, unknown>, fetchFn: FetchFn = fetch) => write(c, path, "PATCH", value, fetchFn);
export const rtRemove = (c: CloudConfig, path: string, fetchFn: FetchFn = fetch) => write(c, path, "DELETE", null, fetchFn);

// ---------------------------------------------------------------------------------------------- the live stream
/** What the browser's EventSource offers (so tests can bring their own). */
export interface EventSourceLike {
  addEventListener(type: string, fn: (e: { data?: string }) => void): void;
  close(): void;
  onerror: ((e: unknown) => void) | null;
}
export interface Watch { close(): void }
export interface WatchOptions {
  make?: (url: string) => EventSourceLike;     // default: the browser's EventSource
  reconnectMs?: number;                        // wait before a dropped stream is opened again (default 2 s)
  refreshMs?: number;                          // the token expires after an hour: open the stream again before that (default 45 min)
}

/** Put (or merge) `value` at `path` of a tree: the way the stream's put and patch events are applied. */
export function applyAt(tree: unknown, path: string, value: unknown, merge: boolean): unknown {
  const parts = path.split("/").filter(Boolean);
  const place = (node: unknown, i: number): unknown => {
    if (i === parts.length) {
      if (!merge || value === null || typeof value !== "object" || Array.isArray(value)) return value;
      const base: Record<string, unknown> = node && typeof node === "object" && !Array.isArray(node) ? { ...(node as Record<string, unknown>) } : {};
      for (const [k, v] of Object.entries(value as Record<string, unknown>)) { if (v === null) delete base[k]; else base[k] = v; }
      return base;
    }
    const base: Record<string, unknown> = node && typeof node === "object" && !Array.isArray(node) ? { ...(node as Record<string, unknown>) } : {};
    const next = place(base[parts[i]], i + 1);
    if (next === null || next === undefined) delete base[parts[i]]; else base[parts[i]] = next;
    return Object.keys(base).length ? base : null;
  };
  return place(tree, 0);
}

/**
 * Follow `path` live: `onData` gets the whole value (null when empty) now and after every change.
 * A dropped stream is opened again with a fresh token; `close()` stops it for good.
 */
export function rtWatch(c: CloudConfig, path: string, onData: (value: unknown) => void, opts: WatchOptions = {}): Watch {
  let closed = false, es: EventSourceLike | null = null, tree: unknown = null, retry: ReturnType<typeof setTimeout> | null = null, refresh: ReturnType<typeof setTimeout> | null = null;
  const make = opts.make ?? ((u: string) => new EventSource(u) as unknown as EventSourceLike);
  const wait = opts.reconnectMs ?? (globalThis as { __rtReconnectMs?: number }).__rtReconnectMs ?? 2000;   // (the global is for browser tests)

  const stop = () => { if (es) { es.onerror = null; es.close(); es = null; } if (refresh) { clearTimeout(refresh); refresh = null; } };
  const again = (ms: number) => { if (closed || retry) return; retry = setTimeout(() => { retry = null; void open(); }, ms); };
  async function open() {
    if (closed) return;
    stop();
    const u = await address(c, path);
    if (closed) return;
    if (!u) { again(wait * 3); return; }
    tree = null;
    let source: EventSourceLike;
    try { source = make(u); } catch { again(wait * 3); return; }
    es = source;
    const take = (merge: boolean) => (e: { data?: string }) => {
      try {
        const m = JSON.parse(e.data ?? "") as { path?: string; data?: unknown };
        tree = applyAt(tree, m.path ?? "/", m.data ?? null, merge);
        onData(tree === undefined ? null : tree);
      } catch { /* a broken event is skipped */ }
    };
    source.addEventListener("put", take(false));
    source.addEventListener("patch", take(true));
    const dropped = () => { stop(); again(wait); };
    source.addEventListener("cancel", dropped);          // the rules refused the stream
    source.addEventListener("auth_revoked", dropped);    // the token ran out
    source.onerror = dropped;
    refresh = setTimeout(() => { stop(); again(0); }, opts.refreshMs ?? 45 * 60000);
  }
  void open();
  return { close() { closed = true; if (retry) { clearTimeout(retry); retry = null; } stop(); } };
}
