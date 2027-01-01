import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

function report() {
  const groups = { octane: 17, sunspider: 12, ares6: 4, kraken: 14,
    "jetstream-js": 28, "web-tooling": 18, "react-apps": 6 };
  const suites = {};
  for (const [group, count] of Object.entries(groups)) {
    const results = Array.from({ length: count }, (_, i) => ({
      name: `${group}-${i}`, bloodjs: group === "octane" ? 1 : 2, d8: group === "octane" ? 2 : 1,
      speedPercent: 50, bloodjsError: null, d8Error: null,
    }));
    suites[group] = { results, geomean: { count, speedPercent: 50 } };
  }
  return { d8: { version: "15.8.62" }, smoke: false, suites };
}

function render(t, data, compare = true) {
  const cwd = mkdtempSync(join(import.meta.dirname, ".summary-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  // Kernel parity is a separate check. Its archived rows must never enter the timing table.
  mkdirSync(join(cwd, "benchmarks"));
  writeFileSync(join(cwd, "benchmarks/results.json"), JSON.stringify({
    parity: { bloodjs_aot: "identical to Node" }, engines: { bloodjs_aot: { step_50: 1234 } },
  }));
  writeFileSync(join(cwd, "standard-results.json"), JSON.stringify(data));
  return spawnSync(process.execPath, [join(import.meta.dirname, "summary.mjs"), "standard-results.json"], {
    cwd, encoding: "utf8", env: { ...process.env,
      RUNNER_OS: compare ? "Linux" : "macOS", RUNNER_ARCH: compare ? "X64" : "ARM64" },
  });
}

test("CI reports the seven groups against d8 and excludes legacy AOT timings", t => {
  const data = report();
  const run = render(t, data);
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /Speed \(d8 = 100%\)/);
  for (const [group, { results }] of Object.entries(data.suites)) {
    assert.ok(run.stdout.includes(`| ${group} | ${results.length}/${results.length} | 50.0% |`));
  }
  assert.doesNotMatch(run.stdout, /AOT|step_50/);
  data.d8 = null;
  assert.notEqual(render(t, data).status, 0);
  const single = render(t, data, false);
  assert.equal(single.status, 0, single.stderr);
  assert.match(single.stdout, /BloodJS only/);
  assert.doesNotMatch(single.stdout, /%|AOT/);
});

test("CI retains partial coverage and rejects missing, invalid or duplicate measurements", t => {
  const data = report();
  const suite = data.suites.octane;
  suite.geomean.count--;
  suite.results[0].bloodjsError = "failed";
  suite.results[0].bloodjs = null;
  const partial = render(t, data);
  assert.equal(partial.status, 1);
  assert.match(partial.stdout, /octane \| 16\/17 \| 50\.0%/);
  for (const change of [
    d => { delete d.suites.kraken; },
    d => { d.suites.sunspider.results[0].name = "sunspider-1"; },
    d => { d.suites.ares6.geomean.speedPercent = null; },
    d => { d.suites["react-apps"].results[0].bloodjsError = "failed"; },
    d => { d.suites["web-tooling"].results[0].d8 = 0; },
    d => { d.smoke = true; },
    d => { d.mode = "diagnostic"; },
    d => { d.diagnostic = { active: true }; },
    d => { d.bloodjsFlags = ["--jit-stats"]; },
    d => { d.officialScoring = false; },
  ]) {
    const broken = report();
    change(broken);
    assert.equal(render(t, broken).status, 1, String(change));
  }
});

test("CI verifies the score and elapsed-time directions and the geometric mean independently", t => {
  const data = report();
  // Two 25% and two 100% rows make a 50% geometric mean, 62.5% arithmetic.
  const ares = data.suites.ares6;
  for (const [i, row] of ares.results.entries()) {
    row.bloodjs = i < 2 ? 4 : 1;
    row.speedPercent = i < 2 ? 25 : 100;
  }
  const ok = render(t, data);
  assert.equal(ok.status, 0, ok.stderr);
  assert.match(ok.stdout, /ares6 \| 4\/4 \| 50\.0%/);

  for (const [name, corrupt] of [
    ["ares6", suite => { suite.geomean.speedPercent = 62.5; }],
    ["ares6", suite => { suite.results[0].speedPercent = 400; }],
    ["octane", suite => {
      for (const row of suite.results) row.speedPercent = 200;
      suite.geomean.speedPercent = 200;
    }],
    ["kraken", suite => { suite.results[1].d8 *= 2; }],
  ]) {
    const broken = structuredClone(data);
    corrupt(broken.suites[name]);
    const run = render(t, broken);
    assert.equal(run.status, 1, String(corrupt));
    assert.match(run.stdout, new RegExp(`\\| ${name} \\| \\d+/\\d+ \\| — \\|`));
  }
});
