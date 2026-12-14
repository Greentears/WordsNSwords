// An in-memory Realtime Database for tests. It imitates database.rules.json (the same checks, written by hand), so a client that breaks a rule
// fails here too. Tokens are the fake sign-in's "t:<uid>". `skewMs` makes the database's clock differ from the phone's.
export function memoryRtdb({ skewMs = 0 } = {}) {
  const tree = {};
  const stats = { writes: 0, reads: 0, refused: [] };
  let frozen = null;                         // one request sees one clock: the rules compare "t === now" after the value was stamped
  const now = () => frozen ?? Date.now() + skewMs;
  const get = (path) => path.reduce((n, k) => (n && typeof n === "object" ? n[k] : undefined), tree) ?? null;
  function put(path, value) {
    if (!path.length) throw new Error("no root writes");
    let node = tree;
    for (let i = 0; i < path.length - 1; i++) { if (typeof node[path[i]] !== "object" || node[path[i]] === null) { if (value === null) return; node[path[i]] = {}; } node = node[path[i]]; }
    if (value === null) delete node[path[path.length - 1]]; else node[path[path.length - 1]] = value;
    // empty parents disappear, like in the real database
    for (let n = path.length - 1; n > 0; n--) { const parent = get(path.slice(0, n)); if (parent && typeof parent === "object" && !Object.keys(parent).length) put(path.slice(0, n), null); }
  }
  const resolve = (v) => (v && typeof v === "object" ? (v[".sv"] === "timestamp" ? now() : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, resolve(x)]))) : v);
  const str = (v, max) => typeof v === "string" && v.length > 0 && v.length <= max;
  const only = (o, keys) => o && typeof o === "object" && Object.keys(o).every((k) => keys.includes(k));
  const mode = (v) => v === "standard" || v === "own";

  function canRead(p, uid) {
    if (!uid || p.length < 2) return false;
    const [root, a] = p;
    if (root === "friends" || root === "inbox") return a === uid;
    if (root === "presence") return a === uid || get(["friends", a, uid]) === true;
    if (root === "duels") return a.startsWith(uid + "__") || a.endsWith("__" + uid);
    return false;
  }
  function canWrite(p, value, uid) {
    if (!uid) return false;
    const [root, a, b, c] = p;
    if (root === "friends" && p.length === 2) return a === uid && (value === null || (only(value, Object.keys(value)) && Object.keys(value).every((k) => k.length <= 128) && Object.values(value).every((x) => x === true)));
    if (root === "presence" && p.length === 2) {
      if (a !== uid) return false;
      if (value === null) return true;
      return only(value, ["t", "on", "f"]) && value.t === now() && /^(study|review|dungeon|tower|duel|other)$/.test(value.on) && (value.f === undefined || (typeof value.f === "number" && value.f >= 0 && value.f <= 100000));
    }
    if (root === "inbox" && p.length === 3) {   // inbox/<to>/<from>
      const to = a, from = b;
      if (!(uid === to || (uid === from && get(["friends", to, from]) === true))) return false;
      if (value === null) return true;
      return only(value, ["id", "name", "mode", "t"]) && value.id === `${from}__${to}` && str(value.name, 40) && mode(value.mode) && value.t === now();
    }
    if (root === "duels" && p.length === 2) {
      const old = get(p), participant = a.startsWith(uid + "__") || a.endsWith("__" + uid);
      if (value === null) return !!old && participant;
      if (old) return false;
      return only(value, ["a", "b", "aName", "bName", "mode", "state", "created", "p"]) && value.a === uid && a === `${uid}__${value.b}` && value.state === "invited" && get(["friends", value.b, uid]) === true
        && str(value.aName, 40) && str(value.bName, 40) && mode(value.mode) && value.created === now() && !value.p;
    }
    if (root === "duels" && p.length === 3 && b === "state") {
      return a.endsWith("__" + uid) && get(p) === "invited" && (value === "go" || value === "declined");
    }
    if (root === "duels" && p.length === 4 && b === "p") {
      if (c !== uid || get(["duels", a, "state"]) !== "go" || !(a.startsWith(uid + "__") || a.endsWith("__" + uid))) return false;
      const old = get(p);
      if (old && old.done === true) return false;
      if (value === null) return true;
      if (!only(value, ["floor", "t", "done"]) || typeof value.floor !== "number" || value.floor < 0 || value.t !== now()) return false;
      if (value.done !== undefined && typeof value.done !== "boolean") return false;
      if (value.floor > (old ? old.floor : 0) + 1) return false;
      if (old && value.floor !== old.floor && now() - old.t < 2500) return false;
      return true;
    }
    return false;
  }

  /** One request. `stream`: the request asked for server-sent events. */
  function handle(method, urlText, bodyText, headers = {}) {
    frozen = Date.now() + skewMs;
    try { return handleAt(method, urlText, bodyText, headers); } finally { frozen = null; }
  }
  function handleAt(method, urlText, bodyText, headers) {
    const u = new URL(urlText);
    const path = decodeURIComponent(u.pathname).replace(/\.json$/, "").split("/").filter(Boolean);
    const token = u.searchParams.get("auth") ?? "";
    const uid = token.startsWith("t:") ? token.slice(2) : null;
    const accept = headers.accept ?? headers.Accept ?? "";
    if (method === "GET") {
      if (!canRead(path, uid)) { stats.refused.push(`GET ${path.join("/")} by ${uid}`); return { status: 401, body: JSON.stringify({ error: "Permission denied" }) }; }
      stats.reads++;
      const value = get(path);
      if (accept.includes("text/event-stream")) return { status: 200, stream: true, body: `event: put\ndata: ${JSON.stringify({ path: "/", data: value })}\n\n` };
      return { status: 200, body: JSON.stringify(value) };
    }
    if (method === "PUT" || method === "DELETE") {
      const value = method === "DELETE" ? null : resolve(JSON.parse(bodyText ?? "null"));
      if (!canWrite(path, value, uid)) { stats.refused.push(`${method} ${path.join("/")} by ${uid}: ${JSON.stringify(value)?.slice(0, 80)}`); return { status: 401, body: JSON.stringify({ error: "Permission denied" }) }; }
      stats.writes++;
      put(path, value);
      return { status: 200, body: JSON.stringify(value) };
    }
    return { status: 405, body: "{}" };
  }

  const fetchFn = async (url, init) => { const r = handle(init?.method ?? "GET", url, init?.body, init?.headers); return new Response(r.body, { status: r.status }); };
  const route = (r) => {
    const req = r.request();
    const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
    if (req.method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors });
    const out = handle(req.method(), req.url(), req.postData(), req.headers());
    return r.fulfill({ status: out.status, headers: cors, contentType: out.stream ? "text/event-stream" : "application/json", body: out.body });
  };
  return { tree, stats, get, put, now, handle, fetchFn, route };
}
