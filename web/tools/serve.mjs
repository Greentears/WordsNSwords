// Tiny static server for dist/ (localhost counts as a secure context, so the service worker works).
import { createServer } from "node:http";
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "dist");
const port = Number(process.env.PORT ?? process.argv[2] ?? 4173);
const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".webmanifest": "application/manifest+json", ".png": "image/png", ".svg": "image/svg+xml" };

// The browser tests share this server. They skip the first-start introduction (it would cover the screen they want to tap), unless a test
// asks for it with { intro: true }; running this file by hand shows it.
export function serve(p = port, { intro = false } = {}) {
  const server = createServer((req, res) => {
    let path = normalize(decodeURIComponent(new URL(req.url, "http://x").pathname)).replace(/^(\.\.[/\\])+/, "");
    let file = join(root, path);
    if (existsSync(file) && statSync(file).isDirectory()) file = join(file, "index.html");
    if (!file.startsWith(root) || !existsSync(file)) { res.writeHead(404); res.end("Not found"); return; }
    res.writeHead(200, { "content-type": types[extname(file)] ?? "application/octet-stream", "cache-control": "no-cache" });
    let body = readFileSync(file);
    if (!intro && extname(file) === ".html" && (path.endsWith("/") || path === "/index.html")) body = Buffer.from(body.toString().replace("</head>", "<script>window.__skipIntro = true;</script></head>"));
    res.end(body);
  });
  return new Promise((resolve) => server.listen(p, () => resolve(server)));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await serve(port, { intro: true });
  console.log(`Serving dist/ at http://localhost:${port}/`);
}
