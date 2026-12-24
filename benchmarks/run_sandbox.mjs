#!/usr/bin/env node
// One agent-style script with one async tool call, in the Wasm builds of BloodJS and QuickJS-WASI.
// Both get the same treatment: compiled module cached, a fresh VM per run, same thread. A bare Worker round
// trip is timed as well, because sandboxes that start a Worker per script pay that whichever engine they use.
//
//   npm install --no-save quickjs-wasi     (optional; without it only BloodJS is timed)
//   node benchmarks/run_sandbox.mjs [path/to/quickjs-wasi]

import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { isMainThread, parentPort, Worker } from "node:worker_threads";

const RUNS = 400;
const ROUNDS = 5;
const median = (xs) => xs.sort((a, b) => a - b)[xs.length >> 1];

async function medianMs(run) {
  const times = [];
  for (let i = 0; i < RUNS; i++) {
    const t0 = performance.now();
    await run(i);
    if (i >= 50) times.push(performance.now() - t0);
  }
  return median(times);
}

async function bloodjsRunner() {
  const { Runtime } = await import("../packages/bloodjs/dist/index.js");
  const runtime = Runtime.make({ globals: { add: async (o) => o.a + o.b } });
  return async (i) => {
    const r = await runtime.execute(`return await add({ a: ${i}, b: 1 })`);
    if (!r.ok || r.value !== i + 1) throw new Error(`BloodJS returned ${JSON.stringify(r)}`);
  };
}

async function quickjsRunner(dir) {
  const { QuickJS } = await import(pathToFileURL(join(dir, "dist/index.js")).href);
  const wasm = await WebAssembly.compile(readFileSync(join(dir, "quickjs.wasm")));
  return async (i) => {
    const vm = await QuickJS.create({ wasm, memoryLimit: 32 << 20 });
    const pending = [];
    let out;
    const call = vm.newFunction("call", (id, args) => {
      pending.push([id.toNumber(), JSON.parse(args.toString())]);
      return vm.undefined;
    });
    const done = vm.newFunction("done", (v) => {
      out = JSON.parse(v.toString());
      return vm.undefined;
    });
    const boot = vm.evalCode(
      `(function (call, done) {
        const waiting = {};
        let n = 0;
        const add = (args) => new Promise((r) => { waiting[++n] = r; call(n, JSON.stringify(args)); });
        (async () => { return await add({ a: ${i}, b: 1 }) })().then((v) => done(JSON.stringify(v)));
        return (id, v) => waiting[id](JSON.parse(v));
      })`,
      "script.js"
    );
    const settle = vm.callFunction(boot, vm.undefined, call, done);
    vm.executePendingJobs();
    while (pending.length) {
      const [id, args] = pending.shift();
      const value = await (async (o) => o.a + o.b)(args);
      vm.callFunction(settle, vm.undefined, vm.newNumber(id), vm.newString(JSON.stringify(value)));
      vm.executePendingJobs();
    }
    vm.dispose?.();
    if (out !== i + 1) throw new Error(`QuickJS returned ${out}`);
  };
}

function findQuickjs() {
  if (process.argv[2]) return resolve(process.argv[2]);
  try {
    return resolve(createRequire(import.meta.url).resolve("quickjs-wasi"), "../..");
  } catch {
    return null;
  }
}

async function workerRoundTrip() {
  const t0 = performance.now();
  const worker = new Worker(new URL(import.meta.url));
  await new Promise((r) => worker.once("message", r));
  const ms = performance.now() - t0;
  await worker.terminate();
  return ms;
}

if (!isMainThread) {
  parentPort.postMessage("up");
} else {
  const dir = findQuickjs();
  if (!dir) console.error("quickjs-wasi is not installed; timing BloodJS alone");
  const bloodjs = await bloodjsRunner();
  const quickjs = dir && (await quickjsRunner(dir));
  const best = { bloodjs: Infinity, quickjs: Infinity };
  for (let i = 0; i < ROUNDS; i++) {
    if (quickjs) best.quickjs = Math.min(best.quickjs, await medianMs(quickjs));
    best.bloodjs = Math.min(best.bloodjs, await medianMs(bloodjs));
  }
  const workers = [];
  for (let i = 0; i < 30; i++) workers.push(await workerRoundTrip());
  console.log(`BloodJS Wasm, one script      ${best.bloodjs.toFixed(3)} ms`);
  if (quickjs) {
    console.log(`QuickJS-WASI, one script      ${best.quickjs.toFixed(3)} ms   ${(best.quickjs / best.bloodjs).toFixed(1)}x`);
  }
  console.log(`empty Worker, start to reply  ${median(workers).toFixed(2)} ms`);
}
