// A tiny in-memory Firestore for the tests (REST: GET a document, PATCH with an updateMask). Counts reads and writes.
export function memoryFirestore() {
  const docs = new Map();
  const stats = { gets: 0, patches: 0 };
  const respond = (status, body) => ({ status, body: JSON.stringify(body) });
  function handle(method, urlText, bodyText) {
    const u = new URL(urlText);
    const name = decodeURIComponent(u.pathname.split("/").pop());
    if (method === "PATCH") {
      stats.patches++;
      const fields = JSON.parse(bodyText).fields;
      const masked = u.searchParams.getAll("updateMask.fieldPaths");
      const doc = docs.get(name) ?? {};
      for (const k of masked.length ? masked : Object.keys(fields)) if (fields[k]) doc[k] = fields[k].stringValue;
      docs.set(name, doc);
      return respond(200, {});
    }
    stats.gets++;
    const doc = docs.get(name);
    if (!doc) return respond(404, {});
    return respond(200, { fields: Object.fromEntries(Object.entries(doc).map(([k, v]) => [k, { stringValue: v }])) });
  }
  /** A fetch function for unit tests. */
  const fetchFn = async (url, init) => { const r = handle(init?.method ?? "GET", url, init?.body); return new Response(r.body, { status: r.status }); };
  /** A Playwright route handler for end-to-end tests. */
  const route = (r) => {
    const req = r.request();
    const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
    if (req.method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors });
    const out = handle(req.method(), req.url(), req.postData());
    return r.fulfill({ status: out.status, headers: cors, contentType: "application/json", body: out.body });
  };
  return { docs, stats, fetchFn, route, handle };
}
