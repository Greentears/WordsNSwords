// Runs every browser test one after the other (each starts its own site server); stops with an error if any fails.
import { readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const dir = dirname(fileURLToPath(import.meta.url));
const only = process.argv.slice(2);
const files = readdirSync(dir).filter((f) => f.endsWith(".mjs") && f !== "run-all.mjs" && (!only.length || only.some((o) => f.includes(o)))).sort();
let failed = 0;
const attempt = (f) => {
  const r = spawnSync(process.execPath, [join(dir, f)], { encoding: "utf8", timeout: 300_000 });
  const out = r.stdout + r.stderr;
  return { bad: r.status !== 0 || /^FAIL/m.test(out), out };
};
const github = !!process.env.GITHUB_ACTIONS;
for (const f of files) {
  let r = attempt(f), retried = false;
  if (r.bad && github) { retried = true; const again = attempt(f); if (!again.bad) console.log(`::warning title=${f}::passed only on the second try; first failure: ${r.out.split("\n").filter((l) => /^FAIL/.test(l)).join(" | ")}`); r = again.bad ? { ...again, out: `${r.out}\n--- second try ---\n${again.out}` } : again; }
  console.log(`${r.bad ? "FAIL" : "ok  "} ${f}${retried && !r.bad ? " (second try)" : ""}`);
  if (r.bad) {
    failed++; console.log(r.out.split("\n").filter((l) => !l.startsWith("ok")).join("\n"));
    if (github) console.log(`::error title=${f}::${r.out.split("\n").filter((l) => /^FAIL|Error/.test(l)).slice(0, 4).join(" | ").replace(/[\r\n%]/g, " ")}`);
  }
}
console.log(failed ? `${failed} of ${files.length} browser tests failed` : `all ${files.length} browser tests passed`);
process.exit(failed ? 1 : 0);
