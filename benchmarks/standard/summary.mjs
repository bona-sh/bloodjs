// Render the same report on CI and when inspecting a saved standard run.
import { readFileSync } from "node:fs";

const { suites, d8, smoke } = JSON.parse(readFileSync(process.argv[2], "utf8"));
const compare = process.env.RUNNER_OS
  ? process.env.RUNNER_OS === "Linux" && process.env.RUNNER_ARCH === "X64"
  : !!d8;
if (smoke) throw Error("A smoke run cannot provide benchmark timings");
if (compare && d8?.version !== "15.8.62") throw Error("Missing verified d8 results");
console.log(`## Standard benchmarks: ${compare ? "BloodJS and d8" : "BloodJS only"}\n`);
console.log("JetStream subsets and local app workloads are reported separately. See the JSON artifact for individual measurements.\n");
console.log("Geometric means use completed rows only. Partial results cover a subset of the group.\n");
console.log(compare ? "| Group | Complete rows | Speed (d8 = 100%) |\n|---|---:|---:|" : "| Group | Complete rows |\n|---|---:|");
const expected = { octane: 17, sunspider: 12, ares6: 4, kraken: 14,
  "jetstream-js": 28, "web-tooling": 18, "react-apps": 6 };
const positive = x => Number.isFinite(x) && x > 0;
for (const [name, count] of Object.entries(expected)) {
  const rows = suites[name]?.results ?? [];
  const mean = suites[name]?.geomean;
  const valid = rows.filter(r => r.name && !r.bloodjsError && positive(r.bloodjs) &&
    (!compare || (!r.d8Error && positive(r.d8) && positive(r.speedPercent))));
  const complete = new Set(valid.map(r => r.name)).size;
  const consistent = complete === mean?.count && complete === valid.length;
  const speed = consistent && positive(mean.speedPercent) ? `${mean.speedPercent.toFixed(1)}%` : "—";
  console.log(`| ${name} | ${complete}/${count} |${compare ? ` ${speed} |` : ""}`);
  if (!consistent || complete !== count || rows.length !== count ||
      (compare && !positive(mean?.speedPercent))) process.exitCode = 1;
}
