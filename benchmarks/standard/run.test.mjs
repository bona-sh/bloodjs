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
    ["octane/base.js", octaneBase],
    ...["richards", "deltablue", "crypto", "raytrace", "earley-boyer", "regexp", "splay",
        "navier-stokes", "pdfjs", "mandreel", "gbemu-part1", "gbemu-part2", "code-load",
        "box2d", "zlib", "zlib-data", "typescript", "typescript-input", "typescript-compiler"]
      .map((name) => [`octane/${name}.js`]),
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
  assert.equal(r.mode, "diagnostic");
  assert.equal(r.overall.officialGeomeanSpeedPercent, null);
  assert.equal(r.overall.official99GeomeanSpeedPercent, null);
  assert.deepEqual(results.map((x) => x.speedPercent), [200, 50]);
  assert.equal(geomean.speedPercent, 100);
  assert.equal(r.suites.octane.fullSuiteGeomean, null);
  for (const row of results) assert.equal(row.jitExplain, "diagnostic for Splay");
});

test("Octane accepts exactly one valid score per subtest and keeps paired coverage", (t) => {
  for (const [bad, reason] of [
    ["OCTANE_RESULT Splay 10\\nOCTANE_RESULT Splay 50", /duplicate/],
    ["OCTANE_RESULT Splay 10\\nOCTANE_ERROR Splay wrong result", /wrong result/],
    ["OCTANE_RESULT Splay NaN", /invalid/],
    ["OCTANE_RESULT Splay 0", /invalid/],
    ["", /missing/],
  ]) {
    const r = run(t, ["--suite", "octane", "--filter", "splay"], `
      console.log(blood ? "${bad}" : "OCTANE_RESULT Splay 20");
      console.log("OCTANE_RESULT SplayLatency " + (blood ? 10 : 20));
    `);
    assert.equal(r.status, 1, r.stderr);
    const { results: [score], geomean, fullSuiteGeomean } = r.suites.octane;
    assert.equal(score.bloodjs, null);
    assert.match(score.bloodjsError, reason);
    assert.equal(score.d8, 20);
    assert.equal(geomean.count, 1);
    assert.equal(geomean.speedPercent, 50);
    assert.equal(fullSuiteGeomean, null);
    assert.match(r.stdout, /1\/2/);
  }
});

test("Octane publishes a full-suite mean only for all 17 measured scores", (t) => {
  const engine = `
    const id = require("node:path").basename(file, ".js").slice("octane-".length);
    const names = ["Richards", "DeltaBlue", "Crypto", "RayTrace", "EarleyBoyer", "RegExp",
      "Splay", "NavierStokes", "PdfJS", "Mandreel", "Gameboy", "CodeLoad", "Box2D", "zlib", "Typescript"];
    const name = id === "gbemu" ? "Gameboy" : names.find(n => n.toLowerCase() === id.replace("-", ""));
    console.log("OCTANE_RESULT " + name + " 100");
    if (name === "Splay" || name === "Mandreel") console.log("OCTANE_RESULT " + name + "Latency 100");
  `;
  const r = run(t, ["--suite", "octane", "--no-d8"], engine);
  assert.equal(r.status, 0, r.stderr);
  const mean = r.suites.octane.fullSuiteGeomean;
  assert.equal(mean.count, 17);
  assert.equal(Math.round(mean.bloodjs), 100);
  assert.equal(mean.d8, null);
  const smoke = run(t, ["--suite", "octane", "--smoke"], engine);
  assert.equal(smoke.status, 0, smoke.stderr);
  assert.equal(smoke.suites.octane.fullSuiteGeomean, null);
  const diagnostic = run(t, ["--suite", "octane", "--jit-stats", "--no-d8"], engine);
  assert.equal(diagnostic.status, 0, diagnostic.stderr);
  assert.equal(diagnostic.suites.octane.fullSuiteGeomean, null);
  const failed = run(t, ["--suite", "octane", "--no-d8"],
    `if (file.endsWith("box2d.js")) process.exit(1);\n${engine}`);
  assert.equal(failed.status, 1);
  assert.equal(failed.suites.octane.geomean.count, 16);
  assert.equal(failed.suites.octane.fullSuiteGeomean, null);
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

test("duplicate timing lines invalidate the entire pass on just that engine", (t) => {
  for (const [suite, filter, line] of [
    ["kraken", "fast", "KRAKEN_MS 5"],
    ["sunspider", "3d-cube", "JS_TIMES [5]"],
  ]) {
    const r = run(t, ["--suite", suite, "--filter", filter, "--passes", "1", "--iterations", "1"], `
      console.log("${line}");
      if (blood) console.log("${line}");
    `);
    assert.equal(r.status, 1, r.stderr);
    const [row] = r.suites[suite].results;
    assert.equal(row.bloodjs, null);
    assert.match(row.bloodjsError, /duplicate/);
    assert.equal(row.d8, 5);
    assert.equal(r.overall.complete, 0);
    assert.equal(r.overall.geomeanSpeedPercent, null);
  }
});

test("all scorecards use the same successful pairs after a failed comparison", (t) => {
  const r = run(t, ["--suite", "kraken", "--passes", "2"], `
    if (!blood && file.endsWith("slow.js")) process.exit(1);
    console.log("KRAKEN_MS " + (blood ? 4 : 2));
  `);
  assert.equal(r.status, 1);
  assert.equal(r.overall.complete, 1);
  assert.equal(Math.round(r.overall.geomeanSpeedPercent), 50);
  assert.equal(r.overall.officialGeomeanSpeedPercent, null);
  assert.equal(r.overall.official99GeomeanSpeedPercent, null);
  assert.equal(r.scorecards.firstIteration.count, 1);
  assert.equal(r.scorecards.coldStart.count, 1);
  assert.deepEqual(r.scorecards.passVariance.workloads.map(w => w.name), ["fast"]);
  assert.equal(r.scorecards.passVariance.count, 1);
});

test("canary selection keeps its guards and distinguishes parity from wins", (t) => {
  const r = run(t, ["--suite", "octane", "--canary"], `
    const names = { raytrace: "RayTrace", "earley-boyer": "EarleyBoyer", box2d: "Box2D", "navier-stokes": "NavierStokes" };
    const id = require("node:path").basename(file, ".js").slice("octane-".length);
    console.log("OCTANE_RESULT " + names[id] + " " + (blood && id === "raytrace" ? 20 : 10));
  `);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.overall.selected, 4);
  assert.equal(r.overall.wins, 1);
  assert.equal(r.overall.perSuite.octane.wins, 1);
  assert.equal(r.overall.canary.canaryComplete, 3);
  assert.equal(r.overall.canary.guardComplete, 1);
  assert.equal(r.overall.expectedTotal, 99);
  assert.equal(r.overall.isFull99, false);
  assert.equal(r.overall.official99GeomeanSpeedPercent, null);
});

test("strict scoring rejects instrumentation and smoke before running workloads", () => {
  for (const arg of ["--jit-explain", "--jit-stats", "--smoke"]) {
    const r = spawnSync(process.execPath, [join(import.meta.dirname, "run.mjs"), "--strict-scoring", arg], { encoding: "utf8" });
    assert.equal(r.status, 1);
    assert.match(r.stderr, /--strict-scoring refuses/);
  }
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
