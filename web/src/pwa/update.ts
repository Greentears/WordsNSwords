// Keeping the installed app up to date. The service worker (sw.js) downloads a new version in the background and
// takes over at once; the page that is already open keeps running the old code until it is reloaded.
// This module checks for a new version at start and whenever the app comes back to the front, and tells the
// page when a new version is ready, so it can offer "Update" (a reload) without losing what the person is doing.

export type UpdateResult = "ready" | "current" | "offline" | "unsupported";

let ready = false;
let reg: ServiceWorkerRegistration | null = null;
const listeners = new Set<() => void>();

export const updateReady = () => ready;
export function onUpdateReady(fn: () => void): () => void { listeners.add(fn); return () => listeners.delete(fn); }
function markReady() { if (ready) return; ready = true; for (const fn of [...listeners]) fn(); }

/** Reload to run the new version. */
export function applyUpdate() { location.reload(); }

/** Ask the server whether there is a new version; resolves once the answer is known (about 8 seconds at most). */
export async function checkForUpdate(): Promise<UpdateResult> {
  if (!reg) return "unsupported";
  if (ready) return "ready";
  if (typeof navigator !== "undefined" && navigator.onLine === false) return "offline";
  try {
    await reg.update();
  } catch { return "offline"; }
  if (ready) return "ready";
  const next = reg.installing || reg.waiting;
  if (!next) return "current";
  // a new worker is being installed: wait until it has taken over (or it fails)
  return new Promise<UpdateResult>((resolve) => {
    const done = (r: UpdateResult) => { clearTimeout(timer); off(); next.removeEventListener("statechange", change); resolve(r); };
    const off = onUpdateReady(() => done("ready"));
    const change = () => { if (ready) done("ready"); else if (next.state === "redundant") done("current"); };
    const timer = setTimeout(() => done(ready ? "ready" : "offline"), 8000);
    next.addEventListener("statechange", change);
  });
}

/** Register the service worker and start watching for new versions. */
export function startUpdates(): void {
  if (!("serviceWorker" in navigator) || location.protocol === "file:") return;
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener("controllerchange", () => { if (hadController) markReady(); });
  navigator.serviceWorker.register("sw.js").then((r) => {
    reg = r;
    void checkForUpdate();
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") void checkForUpdate(); });
    window.addEventListener("online", () => void checkForUpdate());
  }).catch(() => {});
}
