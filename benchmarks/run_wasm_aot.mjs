#!/usr/bin/env node
// `--aot` kernels compiled to Wasm SIMD128 against the same JavaScript run directly by V8, in one process.
// Uses the workloads and Wasm build that ship in cf-worker/ and packages/bloodjs, so it needs no Cloudflare account.
//
//   node benchmarks/run_wasm_aot.mjs     (Node 22.18+, which can import the .ts workload file)

import { readFileSync } from "node:fs";
import { WORKLOADS } from "../cf-worker/src/zomi_workloads.ts";

const ROUNDS = 7;
const TARGET_MS = 25;
const CHECK_FRAMES = 5;
const SCORE_TOLERANCE = 0.05; // AOT computes in f32

const wasm = readFileSync(new URL("../packages/bloodjs/dist/bloodjs.wasm", import.meta.url));
const { exports: exp } = (await WebAssembly.instantiate(wasm, {})).instance;
exp.__wasm_call_ctors?.();

const time = (fn) => {
  const t0 = performance.now();
  fn();
  return performance.now() - t0;
};
const median = (xs) => xs.sort((a, b) => a - b)[xs.length >> 1];

// Frames that take about TARGET_MS, so that timer resolution and per-call setup stop mattering.
const calibrate = (run) => {
  let frames = 50;
  while (time(() => run(frames)) < TARGET_MS && frames < 1e6) frames *= 2;
  return frames;
};

let failed = false;
const ratios = [];
console.log("workload".padEnd(22), "V8 JIT µs".padStart(10), "Wasm AOT µs".padStart(12), "ratio".padStart(7));
for (const spec of WORKLOADS) {
  const aotRun = (frames) => exp.bjs_bench_aot(spec.id, frames);
  const v8Run = spec.createRunner();

  const v8Score = spec.createRunner()(CHECK_FRAMES);
  const aotScore = aotRun(CHECK_FRAMES);
  const agrees = Math.abs(v8Score - aotScore) < SCORE_TOLERANCE;
  if (!agrees) failed = true;

  const aotFrames = calibrate(aotRun);
  const v8Frames = calibrate(v8Run);
  const aot = [];
  const v8 = [];
  for (let i = 0; i < ROUNDS; i++) {
    // Each AOT call builds its state from scratch: subtract a short run to leave only the frames.
    const setup = time(() => aotRun(2));
    aot.push(((time(() => aotRun(aotFrames + 2)) - setup) * 1000) / aotFrames);
    v8.push((time(() => v8Run(v8Frames)) * 1000) / v8Frames);
  }
  const [a, v] = [median(aot), median(v8)];
  ratios.push(v / a);
  console.log(
    spec.name.padEnd(22),
    v.toFixed(2).padStart(10),
    a.toFixed(2).padStart(12),
    `${(v / a).toFixed(2)}×`.padStart(7),
    agrees ? "" : `  score differs: V8 ${v8Score}, AOT ${aotScore}`
  );
}
const geomean = Math.exp(ratios.reduce((s, r) => s + Math.log(r), 0) / ratios.length);
console.log(`geomean ${geomean.toFixed(2)}×, Wasm AOT faster on ${ratios.filter((r) => r > 1).length}/${ratios.length}`);
process.exitCode = failed ? 1 : 0;
