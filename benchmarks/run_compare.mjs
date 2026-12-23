#!/usr/bin/env node
// Reproducible head-to-head benchmark runner comparing:
//   BloodJS --aot (NEON/SIMD), BloodJS VM (Pure-Blood Interp),
//   QuickJS-NG, Meta Hermes (-O), Apple JSC (--useJIT=false), Node (V8 JIT), Bun (JSC JIT).

import { execFileSync } from "node:child_process";
import { existsSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, "..");
const workloadScript = resolve(__dirname, "zomi_workloads.js");
const bloodjsBin = resolve(rootDir, "bloodjs");
const bloodjsJitBin = resolve(rootDir, "bloodjs-jit");

function findBin(candidates) {
  for (const c of candidates) {
    if (c.startsWith("/")) {
      if (existsSync(c)) return c;
    } else {
      try {
        return execFileSync("which", [c], { encoding: "utf8" }).trim();
      } catch {}
    }
  }
  return null;
}

function runJsEngine(label, bin, args) {
  const stdout = execFileSync(bin, args, { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 });
  const line = stdout.split("\n").find((l) => l.startsWith("BENCH_JSON "));
  if (!line) throw new Error(`${label} did not emit BENCH_JSON:\n${stdout}`);
  return JSON.parse(line.slice("BENCH_JSON ".length));
}

function parseBloodJsJit() {
  if (!existsSync(bloodjsJitBin)) return null;
  const out = execFileSync(bloodjsJitBin, [], { encoding: "utf8", cwd: rootDir });
  const p50 = {};
  const hmrUs = {};
  for (const line of out.split("\n")) {
    const m = line.match(/^JIT_ROW\s+(\S+)\s+([0-9.]+)\s+([0-9.]+)\s+([0-9.]+)\s+(true|false)/);
    if (m) {
      p50[m[1]] = Number(m[2]);
      hmrUs[m[1]] = Number(m[4]);
    }
  }
  return { p50, hmrUs };
}

function parseBloodJsQuick() {
  const out = execFileSync(bloodjsBin, ["--quick"], { encoding: "utf8", cwd: rootDir });
  const map = new Map();
  for (const line of out.split("\n")) {
    const m = line.match(/^(script|gameplay|compute|aot)\s+(\S+)\s+([0-9.]+)\s+([0-9.]+)\s+([0-9.]+)/);
    if (m) map.set(m[2], Number(m[3]));
  }
  const interp = {
    step_50: map.get("script_bjs_step_50"),
    step_500: map.get("script_bjs_step_500"),
    step_5000: map.get("script_bjs_step_5000"),
    "2000_homing_bullets": map.get("bjs_2000_homing_bullets"),
    "1000_boids_flocking": map.get("bjs_1000_boids_flocking"),
    "500_enemies_chase": map.get("bjs_500_enemies_chase_combat"),
    "5000_particles_pool": map.get("bjs_5000_particles_pool"),
    "64_pvp_bots_ai": map.get("bjs_64_pvp_bots_tactical_ai"),
    tail_soa_1000: map.get("bjs_tail_gc_soa_1500f"),
    ml_matmul_64: map.get("bjs_ml_matmul_64"),
    ml_mlp_softmax_128: map.get("bjs_ml_mlp_softmax_128"),
    audio_fm_synth_4096: map.get("bjs_audio_fm_synth_4096"),
    image_sobel_128: map.get("bjs_image_sobel_128"),
    physics_nbody_128: map.get("bjs_physics_nbody_128"),
    quant_blackscholes_4096: map.get("bjs_quant_blackscholes_4096"),
  };
  const aot = {
    step_50: map.get("aot_step_50"),
    step_500: map.get("aot_step_500"),
    step_5000: map.get("aot_step_5000"),
    "2000_homing_bullets": map.get("aot_2000_homing_bullets"),
    "1000_boids_flocking": map.get("aot_1000_boids_flocking"),
    "500_enemies_chase": map.get("aot_500_enemies_chase_combat"),
    "5000_particles_pool": map.get("aot_5000_particles_pool"),
    "64_pvp_bots_ai": map.get("aot_64_pvp_bots_tactical_ai"),
    tail_soa_1000: map.get("aot_tail_gc_soa_1500f"),
  };
  return { interp, aot };
}

function measureBloodJsClassic(name, bodyFn, initBatch) {
  const runBatch = (n) => {
    const code = bodyFn(n);
    const t0 = performance.now();
    const out = execFileSync(bloodjsBin, ["--unlimited", "-e", code], { encoding: "utf8" }).trim();
    return { ms: performance.now() - t0, out };
  };

  // Measure base process + compile overhead with n=1
  const baseRuns = [];
  let score = "";
  for (let i = 0; i < 3; i++) {
    const r = runBatch(1);
    baseRuns.push(r.ms);
    score = r.out;
  }
  baseRuns.sort((a, b) => a - b);
  const baseMs = baseRuns[1];

  // Auto-calibrate batch so delta >= 60ms
  let batch = initBatch;
  for (let c = 0; c < 5; c++) {
    const r = runBatch(1 + batch);
    const delta = r.ms - baseMs;
    if (delta >= 60 || batch >= 2000) break;
    const mult = delta < 2 ? 6 : Math.min(6, Math.max(2, Math.ceil(80 / delta)));
    batch = Math.min(2000, batch * mult);
  }

  const samples = [];
  for (let t = 0; t < 5; t++) {
    const r = runBatch(1 + batch);
    const delta = Math.max(0.1, r.ms - baseMs);
    samples.push((delta * 1000) / batch);
  }
  samples.sort((a, b) => a - b);
  return { name, p50_us: Number(samples[2].toFixed(2)), score: Number(score) };
}

const classicBloodJsSpecs = [
  {
    name: "fib_28",
    initBatch: 3,
    body: (n) => `function fib(k){if(k<=1)return k;return fib(k-1)+fib(k-2);} let s=0; for(let i=0;i<${n};i++) s=fib(28); s;`,
  },
  {
    name: "sieve_10k",
    initBatch: 25,
    body: (n) => `let c=0; for(let k=0;k<${n};k++){ const N=10000; const f=new Uint8Array(N+1); f.fill(1); f[0]=0; f[1]=0; for(let p=2;p*p<=N;p++){ if(f[p]){ for(let m=p*p;m<=N;m+=p) f[m]=0; } } let s=0; for(let i=2;i<=N;i++) s+=f[i]; c=s; } c;`,
  },
  {
    name: "json_roundtrip_100",
    initBatch: 25,
    body: (n) => `const items=[]; for(let i=0;i<100;i++) items.push({id:i,x:i*1.25,y:-i*0.5,active:(i&1)===0,tag:"ent_"+i}); const payload={tick:42,ok:true,entities:items}; let sum=0; for(let k=0;k<${n};k++){ const p=JSON.parse(JSON.stringify(payload)); sum=p.entities.length+p.tick; } sum;`,
  },
  {
    name: "oop_gc_churn_500",
    initBatch: 20,
    body: (n) => `let acc=0; for(let k=0;k<${n};k++){ const objs=[]; for(let i=0;i<500;i++) objs.push({x:i*0.5,y:i*0.25,hp:100-(i%50)}); const alive=objs.filter(o=>o.hp>60).map(o=>o.x+o.y); let s=0; for(let j=0;j<alive.length;j++) s+=alive[j]; acc=s; } acc;`,
  },
];

// Discover engines
const qjsBin = findBin(["qjs", "/opt/homebrew/bin/qjs"]);
const hermesBin = findBin([process.env.HERMES_BIN || "", "/tmp/hermes-cli/hermes"].filter(Boolean));
const jscBin = findBin(["/System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc"]);
const nodeBin = process.execPath;
const bunBin = findBin(["bun", `${process.env.HOME}/.bun/bin/bun`]);

console.error("Detected engines:", { bloodjsBin, qjsBin, hermesBin, jscBin, nodeBin, bunBin });

const results = {
  platform: `${process.platform}-${process.arch}`,
  engines: {},
};

const bjsZomi = parseBloodJsQuick();
const bjsClassic = {};
for (const spec of classicBloodJsSpecs) {
  const r = measureBloodJsClassic(spec.name, spec.body, spec.initBatch);
  bjsClassic[spec.name] = r;
  console.error(`bloodjs classic ${spec.name}: ${r.p50_us} us (score=${r.score})`);
}

const bjsJit = parseBloodJsJit();
if (bjsJit) {
  results.engines.bloodjs_jit = bjsJit.p50;
  results.bloodjs_jit_hmr_us = bjsJit.hmrUs;
}
results.engines.bloodjs_aot = bjsZomi.aot;
results.engines.bloodjs_vm = {
  ...bjsZomi.interp,
  ...Object.fromEntries(Object.entries(bjsClassic).map(([k, v]) => [k, v.p50_us])),
};

const runners = [
  qjsBin && { id: "quickjs_ng", label: "QuickJS-NG 0.18", bin: qjsBin, args: [workloadScript] },
  hermesBin && { id: "hermes", label: "Hermes 0.13 (-O)", bin: hermesBin, args: ["-O", workloadScript] },
  jscBin && { id: "jsc_nojit", label: "JSC LLInt (no-JIT)", bin: jscBin, args: ["--useJIT=false", workloadScript] },
  nodeBin && { id: "node_v8", label: "Node V8 JIT", bin: nodeBin, args: [workloadScript] },
  bunBin && { id: "bun_jsc", label: "Bun JSC JIT", bin: bunBin, args: [workloadScript] },
].filter(Boolean);

for (const r of runners) {
  console.error(`Running ${r.label}...`);
  const rows = runJsEngine(r.label, r.bin, r.args);
  results.engines[r.id] = Object.fromEntries(rows.map((x) => [x.name, x.p50_us]));
  results.scores = results.scores || {};
  results.scores[r.id] = Object.fromEntries(rows.map((x) => [x.name, x.score]));
}

writeFileSync(resolve(__dirname, "results.json"), JSON.stringify(results, null, 2));
console.log(JSON.stringify(results, null, 2));
