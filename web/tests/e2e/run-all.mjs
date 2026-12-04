// Runs every browser test one after the other (each starts its own site server); stops with an error if any fails.
import { readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const dir = dirname(fileURLToPath(import.meta.url));
const only = process.argv.slice(2);
const files = readdirSync(dir).filter((f) => f.endsWith(".mjs") && f !== "run-all.mjs" && (!only.length || only.some((o) => f.includes(o)))).sort();
let failed = 0;
for (const f of files) {
  const r = spawnSync(process.execPath, [join(dir, f)], { encoding: "utf8", timeout: 300_000 });
  const bad = r.status !== 0 || /^FAIL/m.test(r.stdout + r.stderr);
  console.log(`${bad ? "FAIL" : "ok  "} ${f}`);
  if (bad) { failed++; console.log((r.stdout + r.stderr).split("\n").filter((l) => !l.startsWith("ok")).join("\n")); }
}
console.log(failed ? `${failed} of ${files.length} browser tests failed` : `all ${files.length} browser tests passed`);
process.exit(failed ? 1 : 0);
