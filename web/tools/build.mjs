// Build: bundle the app, minify the CSS, copy static files, make icons, write the service worker.
import { build, transform } from "esbuild";
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { makeIcons } from "./icons.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dist = join(root, "dist");
rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });

const appVersion = readFileSync(join(root, "..", "VERSION"), "utf8").trim();
await build({ define: { __APP_VERSION__: JSON.stringify(appVersion) }, entryPoints: [join(root, "src/main.ts")], bundle: true, minify: true, target: "es2020", format: "iife", outfile: join(dist, "app.js"), legalComments: "none" });
const css = readFileSync(join(root, "src/styles.css"), "utf8") + "\n" + readFileSync(join(root, "src/themes-runes.css"), "utf8");
writeFileSync(join(dist, "styles.css"), (await transform(css, { loader: "css", minify: true })).code);
cpSync(join(root, "public"), dist, { recursive: true });
// whether the big map picture is there (art/map/layout.json), so the app does not ask for a file that does not exist
writeFileSync(join(dist, "art-map.json"), JSON.stringify({ layout: existsSync(join(root, "public", "art", "map", "layout.json")) }));
// the browser tests (USERS_DIR) run without the real online project; the tests that need one write their own config
if (process.env.USERS_DIR) writeFileSync(join(dist, "firebase-config.json"), '{ "projectId": "", "apiKey": "" }');
const users = join(root, "..", "users");
if (existsSync(users)) {
  // Only the starter decks go on the site: the words of a name live in the online copy (they would be public here).
  // USERS_DIR (the browser tests) adds folders of test names.
  mkdirSync(join(dist, "users"), { recursive: true });
  cpSync(join(users, "_template"), join(dist, "users", "_template"), { recursive: true });
  const extra = process.env.USERS_DIR ? join(process.cwd(), process.env.USERS_DIR) : null;
  if (extra) cpSync(extra, join(dist, "users"), { recursive: true });
  // users/index.json: which languages (deck folders) each name has, so the app can pick the right one
  const index = {};
  const shown = join(dist, "users");
  for (const name of readdirSync(shown)) {
    if (!statSync(join(shown, name)).isDirectory()) continue;
    index[name] = readdirSync(join(shown, name)).filter((d) => existsSync(join(shown, name, d, "words.json"))).sort();
  }
  writeFileSync(join(dist, "users", "index.json"), JSON.stringify(index));
}
const languages = join(root, "..", "languages");
if (existsSync(languages)) cpSync(languages, join(dist, "languages"), { recursive: true });
await makeIcons(join(dist, "icons"));

const walk = (d) => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));
const files = walk(dist).map((f) => relative(dist, f).split("\\").join("/")).filter((f) => f !== "sw.js" && !f.startsWith("users/"));
const hash = createHash("sha1");
for (const f of files.sort()) hash.update(f).update(readFileSync(join(dist, f)));
const version = hash.digest("hex").slice(0, 10);
const precache = ["./", ...files];
writeFileSync(join(dist, "sw.js"), readFileSync(join(root, "src/pwa/sw.js"), "utf8").replace("__VERSION__", version).replace("__FILES__", JSON.stringify(precache)));
const kb = (n) => (n / 1024).toFixed(0) + " kB";
console.log(`built dist/ v${version}: ${files.length} files, app.js ${kb(statSync(join(dist, "app.js")).size)}`);
