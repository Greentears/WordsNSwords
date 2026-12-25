// A tiny in-memory Firestore + sign-in for the tests (REST: GET a document, PATCH with an updateMask). Counts reads and writes.
// It also acts like the real rules (firestore.rules): `names` can only be created, `profiles` belong to their account, and a
// document stamped with an owner can only be changed by that account; with `strict` an owned document cannot even be read by others.
export function memoryFirestore({ strict = false } = {}) {
  const docs = new Map();                    // additions: key = document name; other collections: "<collection>/<id>"
  const stats = { gets: 0, patches: 0, deletes: 0 };
  let uidCount = 0;
  const accounts = new Map();                // email -> { uid, password }
  const flags = { loginTooOld: false };     // true: deleting the sign-in account asks to sign in again first
  const reset = [];                          // e-mails that asked for a password reset
  const respond = (status, body) => ({ status, body: JSON.stringify(body) });
  const uidOf = (headers) => { const m = /^Bearer t:(.+)$/.exec(headers?.authorization ?? headers?.Authorization ?? ""); return m ? m[1] : null; };

  function handle(method, urlText, bodyText, headers = {}) {
    const u = new URL(urlText);
    if (u.hostname === "identitytoolkit.googleapis.com" || u.hostname === "securetoken.googleapis.com") return identity(u, bodyText);
    if (u.pathname.endsWith(":runQuery")) return runQuery(JSON.parse(bodyText).structuredQuery, uidOf(headers));
    const parts = u.pathname.split("/documents/")[1].split("/");
    const collection = parts[0], name = decodeURIComponent(parts[1]);
    const key = collection === "additions" ? name : `${collection}/${name}`;
    const uid = uidOf(headers);
    const doc = docs.get(key);
    const ownerOf = (d) => d?.owner || "";
    if (collection === "reports") {          // create only, by the account whose uid starts the id; never readable, changeable or deletable
      const KEYS = ["uid", "deck", "word", "what", "note", "meaning", "sentence", "sentence_translation", "version", "created"];
      if (method !== "PATCH" || doc || !uid || !name.startsWith(uid + "__")) return respond(403, {});
      const incoming = {};
      for (const [k, v] of Object.entries(JSON.parse(bodyText).fields)) incoming[k] = v.stringValue;
      if (incoming.uid !== uid || Object.keys(incoming).some((k) => !KEYS.includes(k)) || (incoming.note ?? "").length > 300) return respond(403, {});
      stats.patches++; docs.set(key, incoming);
      return respond(200, {});
    }
    const social = friendsCollections(method, collection, name, key, doc, uid, bodyText, u);
    if (social) return social;
    if (collection === "consents") {          // like the rules: only the owner, only the fields `version` and `at`
      if (!uid || uid !== name) return respond(403, {});
      if (method === "DELETE") { stats.deletes++; docs.delete(key); return respond(200, {}); }
      if (method === "PATCH") {
        const incoming = {};
        for (const [k, v] of Object.entries(JSON.parse(bodyText).fields)) incoming[k] = v.stringValue;
        if (Object.keys(incoming).some((k) => !["version", "at"].includes(k)) || (incoming.version ?? "").length > 20 || (incoming.at ?? "").length > 40) return respond(403, {});
        stats.patches++; docs.set(key, incoming); return respond(200, {});
      }
      stats.gets++;
      if (!doc) return respond(404, {});
      return respond(200, { fields: Object.fromEntries(Object.entries(doc).map(([k, v]) => [k, { stringValue: v }])) });
    }
    if (collection === "dictionary") {       // read only, signed in; filled from the server side (tests put entries into docs)
      if (method !== "GET" || !uid) return respond(403, {});
      stats.gets++;
      if (!doc) return respond(404, {});
      return respond(200, { fields: Object.fromEntries(Object.entries(doc).map(([k, v]) => [k, { stringValue: v }])) });
    }
    if (method === "DELETE") {          // like the rules: only the owner deletes (names/profiles: the account they belong to)
      const allowed = collection === "names" ? !!uid && doc?.uid === uid : collection === "profiles" ? uid === name : !!uid && ownerOf(doc) === uid;
      if (!allowed) return respond(403, {});
      stats.deletes++; docs.delete(key);
      return respond(200, {});
    }
    if (method === "PATCH") {
      const fields = JSON.parse(bodyText).fields;
      const masked = u.searchParams.getAll("updateMask.fieldPaths");
      const incoming = {};
      for (const k of masked.length ? masked : Object.keys(fields)) if (fields[k]) incoming[k] = fields[k].stringValue;
      if (collection === "names") { if (doc || !uid || incoming.uid !== uid) return respond(403, {}); }
      else if (collection === "profiles") { if (doc || uid !== name) return respond(403, {}); }
      else {
        if (strict && !uid) return respond(403, {});
        if (ownerOf(doc) && ownerOf(doc) !== uid) return respond(403, {});
        if (incoming.owner) {
          const slug = name.split("__")[0];
          if (incoming.owner !== uid || docs.get(`names/${slug}`)?.uid !== uid) return respond(403, {});
        } else if (strict) return respond(403, {});
      }
      stats.patches++;
      docs.set(key, { ...(doc ?? {}), ...incoming });
      return respond(200, {});
    }
    stats.gets++;
    if (collection === "names" && !uid) return respond(403, {});
    if (collection === "profiles" && uid !== name) return respond(403, {});
    if (collection === "additions" && doc && (strict || ownerOf(doc)) && ownerOf(doc) !== uid) return respond(403, {});
    if (!doc) return respond(404, {});
    return respond(200, { fields: Object.fromEntries(Object.entries(doc).map(([k, v]) => [k, { stringValue: v }])) });
  }

  // ---- friends (like the rules of firestore.rules): see web/src/core/friends.ts
  const fieldsOf = (d) => Object.fromEntries(Object.entries(d).map(([k, v]) => [k, { stringValue: v }]));
  const bodyFields = (bodyText, u) => {
    const fields = JSON.parse(bodyText).fields, masked = u.searchParams.getAll("updateMask.fieldPaths"), incoming = {};
    for (const k of masked.length ? masked : Object.keys(fields)) if (fields[k]) incoming[k] = fields[k].stringValue;
    return incoming;
  };
  const isFriends = (a, b) => docs.has(`friends/${a}__${b}`) && docs.has(`friends/${b}__${a}`);
  function friendsCollections(method, collection, name, key, doc, uid, bodyText, u) {
    if (!["friends", "social", "blocks", "userreports", "challenges"].includes(collection)) return null;
    if (!uid) return respond(403, {});
    if (collection === "userreports") {
      if (method !== "PATCH" || doc || !name.startsWith(uid + "__")) return respond(403, {});
      const inc = bodyFields(bodyText, u);
      if (inc.uid !== uid || !["name", "behaviour", "other"].includes(inc.reason) || (inc.note ?? "").length > 300) return respond(403, {});
      stats.patches++; docs.set(key, inc); return respond(200, {});
    }
    if (collection === "social") {
      if (method === "GET") { stats.gets++; if (uid !== name && !isFriends(uid, name)) return respond(403, {}); return doc ? respond(200, { fields: fieldsOf(doc) }) : respond(404, {}); }
      if (uid !== name) return respond(403, {});
      if (method === "DELETE") { docs.delete(key); stats.deletes++; return respond(200, {}); }
      const inc = bodyFields(bodyText, u);
      if (!["", "m", "f"].includes(inc.hero ?? "")) return respond(403, {});
      stats.patches++; docs.set(key, { ...(doc ?? {}), ...inc }); return respond(200, {});
    }
    if (collection === "challenges") {
      const m = (d) => d && (d.from === uid || d.to === uid);
      if (method === "GET") { stats.gets++; if (doc && !m(doc)) return respond(403, {}); return doc ? respond(200, { fields: fieldsOf(doc) }) : respond(404, {}); }
      if (method === "DELETE") { if (!m(doc)) return respond(403, {}); docs.delete(key); stats.deletes++; return respond(200, {}); }
      if (doc) return respond(403, {});                  // one pending challenge per pair: never written over
      const inc = bodyFields(bodyText, u);
      if (inc.from !== uid || inc.to === uid || name !== uid + "__" + inc.to || (inc.data ?? "").length > 8000 || !isFriends(uid, inc.to)) return respond(403, {});
      stats.patches++; docs.set(key, inc); return respond(200, {});
    }
    const mine = (d) => d && (d.owner === uid || (collection === "friends" && d.other === uid));
    if (method === "GET") { stats.gets++; if (doc && !mine(doc)) return respond(403, {}); return doc ? respond(200, { fields: fieldsOf(doc) }) : respond(404, {}); }
    if (method === "DELETE") { if (!mine(doc)) return respond(403, {}); docs.delete(key); stats.deletes++; return respond(200, {}); }
    if (doc) return respond(403, {});                  // created once, never updated
    const inc = bodyFields(bodyText, u);
    if (inc.owner !== uid || inc.other === uid || name !== uid + "__" + inc.other) return respond(403, {});
    if (collection === "friends") {
      if (docs.get(`names/${inc.slug}`)?.uid !== uid || docs.get(`names/${inc.otherSlug}`)?.uid !== inc.other) return respond(403, {});
      if (docs.has(`blocks/${inc.other}__${uid}`)) return respond(403, {});
    }
    stats.patches++; docs.set(key, inc); return respond(200, {});
  }
  function runQuery(q, uid) {
    const collection = q.from[0].collectionId, f = q.where.fieldFilter;
    if (!uid || !["friends", "blocks", "challenges"].includes(collection)) return respond(403, {});
    const field = f.field.fieldPath, value = f.value.stringValue;
    const allowed = collection === "friends" ? (field === "owner" || field === "other") && value === uid : collection === "challenges" ? (field === "from" || field === "to") && value === uid : field === "owner" && value === uid;
    if (!allowed) return respond(403, {});
    stats.gets++;
    const rows = [];
    for (const [k, d] of docs) if (k.startsWith(collection + "/") && d[field] === value) rows.push({ document: { name: `projects/x/databases/(default)/documents/${k}`, fields: fieldsOf(d) } });
    return respond(200, rows.length ? rows : [{ readTime: "now" }]);
  }

  function identity(u, bodyText) {
    const action = u.pathname.split(":").pop();
    const session = (uid, email) => ({ localId: uid, email, idToken: "t:" + uid, refreshToken: "r:" + uid, expiresIn: "3600" });
    const fail = (message) => respond(400, { error: { code: 400, message } });
    if (u.hostname === "securetoken.googleapis.com") {
      const rt = new URLSearchParams(bodyText).get("refresh_token") ?? "";
      return rt.startsWith("r:") ? respond(200, { user_id: rt.slice(2), id_token: "t:" + rt.slice(2), refresh_token: rt, expires_in: "3600" }) : fail("INVALID_REFRESH_TOKEN");
    }
    const b = JSON.parse(bodyText);
    if (action === "signUp") {
      if (accounts.has(b.email)) return fail("EMAIL_EXISTS");
      if (String(b.password).length < 6) return fail("WEAK_PASSWORD : Password should be at least 6 characters");
      const uid = "uid" + (++uidCount);
      accounts.set(b.email, { uid, password: b.password });
      return respond(200, session(uid, b.email));
    }
    if (action === "signInWithPassword") {
      const a = accounts.get(b.email);
      return a && a.password === b.password ? respond(200, session(a.uid, b.email)) : fail("INVALID_LOGIN_CREDENTIALS");
    }
    if (action === "sendOobCode") { if (!accounts.has(b.email)) return fail("EMAIL_NOT_FOUND"); reset.push(b.email); return respond(200, { email: b.email }); }
    if (action === "delete") {
      if (flags.loginTooOld) return fail("CREDENTIAL_TOO_OLD_LOGIN_AGAIN");
      const uid = String(b.idToken ?? "").replace(/^t:/, "");
      for (const [email, a] of accounts) if (a.uid === uid) { accounts.delete(email); return respond(200, {}); }
      return fail("INVALID_ID_TOKEN");
    }
    return fail("OPERATION_NOT_ALLOWED");
  }

  /** A fetch function for unit tests. */
  const fetchFn = async (url, init) => { const r = handle(init?.method ?? "GET", url, init?.body, init?.headers); return new Response(r.body, { status: r.status }); };
  /** A Playwright route handler for end-to-end tests. */
  const route = (r) => {
    const req = r.request();
    const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
    if (req.method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors });
    const out = handle(req.method(), req.url(), req.postData(), req.headers());
    return r.fulfill({ status: out.status, headers: cors, contentType: "application/json", body: out.body });
  };
  return { docs, stats, accounts, reset, flags, fetchFn, route, handle };
}
