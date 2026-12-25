#!/usr/bin/env node
// Starting a whole process that runs one small script (a RegExp, a Promise, and JSON), against QuickJS-NG and
// against a process that does nothing.
//
//   node benchmarks/run_cold_start.mjs [path/to/bloodjs] [path/to/qjs]

import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const RUNS = 300;
const here = dirname(fileURLToPath(import.meta.url));
const script = `const m = /(\\w+)@(\\w+)/.exec("ada@example"); Promise.resolve(m[1]); JSON.stringify({ user: m[1], host: m[2] })`;
const programs = {
  "BloodJS (native)": [resolve(process.argv[2] ?? resolve(here, "../bloodjs")), "-e", script],
  "QuickJS-NG": [process.argv[3] ?? "qjs", "-e", script],
  "empty process": ["/usr/bin/true"],
};

const times = {};
for (let i = -10; i < RUNS; i++) {
  for (const [name, [bin, ...args]] of Object.entries(programs)) {
    const t0 = performance.now();
    const r = spawnSync(bin, args, { stdio: "ignore" });
    const ms = performance.now() - t0;
    if (r.error || r.status !== 0) throw r.error ?? new Error(`${name} failed`);
    if (i >= 0) (times[name] ??= []).push(ms);
  }
}
for (const [name, ms] of Object.entries(times)) console.log(`${name.padEnd(18)} ${ms.sort((a, b) => a - b)[RUNS >> 1].toFixed(2)} ms`);
