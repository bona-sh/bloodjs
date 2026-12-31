import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";

// Exercise the public CLI offline. The fake engines implement only the result
// protocol; no network, real benchmark checkout or particular CPU is required.
function run(t, args, engine, octaneBase = "") {
  const dir = mkdtempSync(join(tmpdir(), "bloodjs-std-test-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const runner = join(dir, "benchmarks/standard/run.mjs");
  mkdirSync(dirname(runner), { recursive: true });
  copyFileSync(new URL("./run.mjs", import.meta.url), runner);
  const cache = join(dir, ".cache/standard-benchmarks");
  for (const [file, content = ""] of [
    ["octane/base.js", octaneBase], ["octane/splay.js"],
    ["kraken/kraken-1.1/LIST", "fast\nslow\n"],
    ["kraken/kraken-1.1/fast-data.js"], ["kraken/kraken-1.1/fast.js"],
    ["kraken/kraken-1.1/slow-data.js"], ["kraken/kraken-1.1/slow.js"],
    ["jetstream/.git"], ["jetstream/workloads/ARES-6/Air/benchmark.js"],
    ["jetstream/workloads/SunSpider/3d-cube.js"],
  ]) {
    mkdirSync(dirname(join(cache, file)), { recursive: true });
    writeFileSync(join(cache, file), content);
  }
  const bin = join(dir, "engine.cjs");
  writeFileSync(bin, `#!/usr/bin/env node
    if (process.argv.includes("-e")) { console.log("15.8.62"); process.exit(0); }
    const blood = process.argv.includes("--unlimited");
    const file = process.argv.at(-1);
    ${engine}
  `, { mode: 0o755 });
  const json = join(dir, "report.json");
  const result = spawnSync(process.execPath, [
    runner, "--bloodjs", bin, "--d8", bin, "--json", json, ...args,
  ], { cwd: dir, encoding: "utf8" });
  assert.ifError(result.error);
  assert.ok(existsSync(json), result.stderr);
  return { ...result, ...JSON.parse(readFileSync(json, "utf8")) };
}

test("Octane reports speed from scores and retains explanations for both subtests", (t) => {
  const r = run(t, ["--suite", "octane", "--filter", "splay", "--jit-explain"], `
    console.log("OCTANE_RESULT Splay " + (blood ? 20 : 10));
    console.log("OCTANE_RESULT SplayLatency " + (blood ? 10 : 20));
    if (blood) console.error("diagnostic for Splay");
  `);
  assert.equal(r.status, 0, r.stderr);
  const { results, geomean } = r.suites.octane;
  assert.deepEqual(results.map((x) => x.speedPercent), [200, 50]);
  assert.equal(geomean.speedPercent, 100);
  for (const row of results) assert.equal(row.jitExplain, "diagnostic for Splay");
});

test("Octane smoke runs each benchmark once and records its latency result", (t) => {
  const r = run(t, ["--suite", "octane", "--filter", "splay", "--smoke"],
    `require(file);`, `
    function BenchmarkResult(benchmark, usec, latency) { this.latency = latency; }
    function BenchmarkSuite() {}
    BenchmarkSuite.config = {};
    BenchmarkSuite.RunSuites = function (runner) {
      let runs = 0;
      const benchmark = { run() { ++runs; }, rmsResult() { return 42; } };
      const suite = new BenchmarkSuite();
      suite.NotifyStep = function (result) {
        runner.NotifyResult("Splay", 100);
        // Octane omits the second score if a benchmark reported zero latency.
        if (result.latency) runner.NotifyResult("SplayLatency", result.latency);
      };
      let data;
      do { data = suite.RunSingleBenchmark(benchmark, data); } while (data);
      if (runs !== 1) throw Error("expected one iteration, got " + runs);
    };
  `);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(r.suites.octane.results.map(row => row.bloodjs), [100, 42]);
});

test("elapsed times invert for speed and incomplete passes never enter either mean", (t) => {
  const r = run(t, ["--suite", "kraken", "--passes", "2", "--jit-explain"], `
    const fs = require("node:fs");
    if (file.endsWith("slow.js") && blood) {
      if (fs.existsSync("first")) { console.error("second pass failed"); process.exit(1); }
      fs.writeFileSync("first", "");
    }
    console.log("KRAKEN_MS " + (file.endsWith("slow.js") ? 100 : blood ? 4 : 2));
    if (blood) console.error("kraken diagnostic");
  `);
  assert.equal(r.status, 1, r.stderr);
  const { results: [fast, slow], geomean, total } = r.suites.kraken;
  assert.equal(fast.speedPercent, 50);
  assert.equal(fast.jitExplain, "kraken diagnostic");
  assert.match(slow.bloodjsError, /second pass failed/);
  assert.deepEqual(slow.bloodjsSamples, [100]);
  assert.equal(slow.bloodjs, null);
  assert.equal(slow.speedPercent, null);
  assert.equal(total.bloodjs, null);
  assert.equal(geomean.bloodjs, 4);
  assert.equal(geomean.d8, 2);
  assert.equal(geomean.speedPercent, 50);
  assert.equal(geomean.count, 1);
  assert.match(r.stdout, /1\/2/);
});

test("an invalid d8 result fails comparison but preserves the BloodJS time", (t) => {
  const r = run(t, ["--suite", "sunspider", "--filter", "3d-cube", "--iterations", "3"], `
    console.log("JS_TIMES " + (blood ? "[10,2,3]" : "[1,null,4]"));
  `);
  assert.equal(r.status, 1);
  const { results: [row], geomean } = r.suites.sunspider;
  assert.equal(row.bloodjs, 3);
  assert.ok(row.d8Error);
  assert.equal(row.d8, null);
  assert.equal(geomean.speedPercent, null);
  assert.equal(geomean.count, 0);
});

test("smoke checks fail on empty selections and malformed or missing samples", (t) => {
  for (const [name, sample] of [["absent", "[1]"], ["3d-cube", "[]"], ["3d-cube", "oops"]]) {
    const r = run(t, ["--suite", "sunspider", "--smoke", "--filter", name],
      `console.log("JS_TIMES ${sample}");`);
    assert.equal(r.status, 1, `${name} ${sample}: ${r.stderr}`);
  }
});

test("a single-engine run never reports a percentage against d8", (t) => {
  const r = run(t, ["--suite", "kraken", "--smoke"], `console.log("KRAKEN_MS 2");`);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.d8, null);
  assert.equal(r.suites.kraken.geomean.count, 2);
  assert.equal(r.suites.kraken.geomean.speedPercent, null);
});
