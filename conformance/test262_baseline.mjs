import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

// One bit per executed file in sorted path order. Pin the list so no bit can
// silently move to another test when the suite or skip rules change.
export function checkBaseline(ran, { record, commit, check, update }) {
  if (!ran.length || ran.some((r) => r.why === "crash" || r.why === "timeout")) {
    throw new Error("Incomplete test262 run, baseline unchanged");
  }
  const folders = {};
  const names = createHash("sha256");
  const bits = Buffer.alloc(Math.ceil(ran.length / 8));
  for (const [i, r] of ran.entries()) {
    names.update(r.file).update("\0");
    const folder = path.posix.dirname(r.file).split("/").slice(0, 3).join("/");
    const row = (folders[folder] ??= [0, 0]);
    if (r.ok) {
      bits[i >> 3] |= 1 << (i & 7);
      row[0]++;
    }
    row[1]++;
  }
  const files = names.digest("hex");
  if (check) {
    const baseline = JSON.parse(readFileSync(record, "utf8"));
    if (baseline.commit !== commit) throw new Error("Baseline and runner pin different test262 commits");
    if (baseline.files !== files) throw new Error("Test file list changed, baseline unchanged");
    const previous = Buffer.from(baseline.passes, "base64");
    if (previous.length !== bits.length) throw new Error("Invalid test262 baseline length");
    const lost = ran.filter((r, i) => !r.ok && (previous[i >> 3] & (1 << (i & 7))));
    for (const r of lost) console.log(`REGRESSION ${r.file}`);
    if (lost.length) throw new Error(`${lost.length} test262 regressions, baseline unchanged`);
    console.log("No individual test regressed");
  }
  if (update) {
    const rows = Object.entries(folders).map(([f, row]) => `    ${JSON.stringify(f)}: [${row.join(", ")}]`);
    writeFileSync(record, `{\n  "commit": "${commit}",\n  "files": "${files}",\n  "passes": "${bits.toString("base64")}",\n  "passed of all": {\n${rows.join(",\n")}\n  }\n}\n`);
  }
}
