// Render the same report on CI and when inspecting a saved standard run.
import { readFileSync } from "node:fs";

const { suites, d8, smoke, mode, officialScoring, diagnostic, bloodjsFlags } = JSON.parse(readFileSync(process.argv[2], "utf8"));
const compare = process.env.RUNNER_OS
  ? process.env.RUNNER_OS === "Linux" && process.env.RUNNER_ARCH === "X64"
  : !!d8;
if (smoke || mode === "smoke") throw Error("A smoke run cannot provide benchmark timings");
if (mode === "diagnostic" || officialScoring === false || diagnostic?.active ||
    diagnostic?.flags?.length || bloodjsFlags?.some(f => f === "--jit-explain" || f === "--jit-stats")) {
  throw Error("Diagnostic runs cannot provide benchmark timings");
}
if (compare && d8?.version !== "15.8.62") throw Error("Missing verified d8 results");
console.log(`## Standard benchmarks: ${compare ? "BloodJS and d8" : "BloodJS only"}\n`);
console.log("JetStream subsets and local app workloads are reported separately. See the JSON artifact for individual measurements.\n");
console.log("Geometric means use completed rows only. Partial results cover a subset of the group.\n");
console.log(compare ? "| Group | Complete rows | Speed (d8 = 100%) |\n|---|---:|---:|" : "| Group | Complete rows |\n|---|---:|");
const expected = { octane: 17, sunspider: 12, ares6: 4, kraken: 14,
  "jetstream-js": 28, "web-tooling": 18, "react-apps": 6 };
const positive = x => Number.isFinite(x) && x > 0;
const agrees = (reported, computed) => positive(reported) && positive(computed) &&
  Math.abs(reported - computed) <= 1e-10 * computed;
for (const [name, count] of Object.entries(expected)) {
  const rows = suites[name]?.results ?? [];
  const mean = suites[name]?.geomean;
  const valid = rows.filter(r => typeof r?.name === "string" && r.name.trim() &&
    !r.bloodjsError && positive(r.bloodjs) && (!compare || (!r.d8Error && positive(r.d8))));
  const complete = new Set(valid.map(r => r.name)).size;
  let consistent = complete === mean?.count && complete === valid.length &&
    new Set(rows.map(r => r?.name)).size === rows.length;
  let speed = "—";
  if (compare && consistent && complete > 0) {
    // Octane reports scores. All remaining groups report elapsed time.
    const ratios = valid.map(r => name === "octane" ? r.bloodjs / r.d8 : r.d8 / r.bloodjs);
    const percent = 100 * Math.exp(ratios.reduce((sum, x) => sum + Math.log(x), 0) / complete);
    consistent = agrees(mean.speedPercent, percent) &&
      valid.every((row, i) => agrees(row.speedPercent, 100 * ratios[i]));
    if (consistent) speed = `${percent.toFixed(1)}%`;
  }
  console.log(`| ${name} | ${complete}/${count} |${compare ? ` ${speed} |` : ""}`);
  if (!consistent || complete !== count || rows.length !== count) process.exitCode = 1;
}
