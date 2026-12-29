#!/usr/bin/env node
// Runs benchmarks/zomi_workloads.js unchanged in every engine, BloodJS VM included, and writes results.json.
//
//   node benchmarks/run_compare.mjs [--passes 3] [--bloodjs ./bloodjs] [--jit ./bloodjs-jit]
//
// Engines take turns; each row keeps its fastest pass, which filters out other load on the machine.
// The JIT and `--aot` rows come from benchmark programs of their own (jit/main.blood, src/bench.blood), which run
// the same kernels from the same start for the same number of frames.
// Exits 1 if any engine's score or checksum differs from Node's.

import { execFileSync } from "node:child_process";
import { existsSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { d8, oracle, v8 } from "./d8.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..");
const script = resolve(here, "zomi_workloads.js");

function option(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i < 0 ? fallback : process.argv[i + 1];
}
const passes = Number(option("passes", 3));
if (!Number.isInteger(passes) || passes < 1) throw new Error("Expected positive integer --passes");
const bloodjs = resolve(option("bloodjs", resolve(root, "bloodjs")));
const bloodjsJit = resolve(option("jit", resolve(root, "bloodjs-jit")));

function find(...candidates) {
  for (const c of candidates.filter(Boolean)) {
    if (c.startsWith("/")) {
      if (existsSync(c)) return c;
      continue;
    }
    try {
      return execFileSync("which", [c], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
    } catch {}
  }
  return null;
}

const jsc = "/System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc";
const engines = {
  bloodjs_vm: { bin: find(bloodjs), args: ["--jitless", "--unlimited"] },
  quickjs_ng: { bin: find("qjs"), args: [] },
  hermes: { bin: find(process.env.HERMES_BIN, "/tmp/hermes-cli/hermes"), args: ["-O"] },
  jsc_nojit: { bin: find(jsc), args: ["--useJIT=false"] },
  d8: { bin: d8, args: [] },
  bun_jsc: { bin: find("bun"), args: [] },
};

const results = {
  oracle,
  d8: v8,
  platform: `${process.platform}-${process.arch}`,
  passes,
  missing: Object.keys(engines).filter((id) => !engines[id].bin),
  engines: {},
  parity: {},
};
if (results.missing.length) console.error(`Not installed, so not measured: ${results.missing.join(", ")}`);
if (results.missing.includes("bloodjs_vm")) throw new Error(`no BloodJS binary at ${bloodjs}`);

const keepFastest = (id, name, us) => {
  const row = (results.engines[id] ??= {});
  row[name] = Math.min(row[name] ?? Infinity, us);
};

function workloads(bin, args) {
  const out = execFileSync(bin, [...args, script, ...(bin === process.execPath ? ["--parity-only"] : [])],
    { encoding: "utf8", maxBuffer: 1 << 24 });
  const line = out.split("\n").find(l => l.startsWith("BENCH_JSON "));
  if (!line) throw new Error(`${bin} printed no results:\n${out}`);
  return JSON.parse(line.slice("BENCH_JSON ".length));
}
const expected = new Map(workloads(process.execPath, []).map(r => [r.name, [r.score, r.checksum]]));
if (expected.size !== 19) throw new Error("Incomplete Node parity reference");
let failed = false;
function check(id, name, score, checksum) {
  const want = expected.get(name);
  if (!want || ![score, checksum].every((x, i) => Number.isFinite(x) && x === want[i])) {
    failed = true;
    (results.parity[id] ??= {})[name] = {expected: want, actual: [score, checksum]};
  }
}
const measured = new Set();
const nativeRow = /^(JIT_ROW|aot)\s+(\S+)\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s+(true|false)\s+(\S+)\s+(\S+))?/;
const aotNames = {
  aot_2000_homing_bullets: "2000_homing_bullets",
  aot_1000_boids_flocking: "1000_boids_flocking",
  aot_500_enemies_chase_combat: "500_enemies_chase",
  aot_5000_particles_pool: "5000_particles_pool",
  aot_64_pvp_bots_tactical_ai: "64_pvp_bots_ai",
  aot_tail_soa_1000: "tail_soa_1000",
  aot_step_50: "step_50",
  aot_step_500: "step_500",
  aot_step_5000: "step_5000",
};

for (let pass = 0; pass < passes; pass++) {
  for (const [id, { bin, args }] of Object.entries(engines)) {
    if (!bin) continue;
    const rows = workloads(bin, args);
    if (new Set(rows.map(r => r.name)).size !== expected.size) throw new Error(`Incomplete ${id} results`);
    for (const row of rows) {
      keepFastest(id, row.name, row.p50_us);
      check(id, row.name, row.score, row.checksum);
      measured.add(id);
    }
    console.error(`pass ${pass + 1}/${passes}: ${id}`);
  }
  for (const line of execFileSync(bloodjs, ["--quick"], { encoding: "utf8" }).split("\n")) {
    const m = line.match(nativeRow);
    const name = m && aotNames[m[2]];
    if (!name) continue;
    keepFastest("bloodjs_aot", name, Number(m[3]));
    const state = line.match(/score=(\S+), checksum=(\S+)/);
    check("bloodjs_aot", name, Number(state?.[1]), Number(state?.[2]));
    measured.add("bloodjs_aot");
  }
  if (!existsSync(bloodjsJit)) continue;
  for (const line of execFileSync(bloodjsJit, [], { encoding: "utf8" }).split("\n")) {
    const m = line.match(nativeRow);
    if (m?.[6] !== "true") continue;
    keepFastest("bloodjs_jit", m[2], Number(m[3]));
    keepFastest("bloodjs_jit_compile", m[2], Number(m[4]));
    check("bloodjs_jit", m[2], Number(m[7]), Number(m[8]));
    measured.add("bloodjs_jit");
  }
}

for (const id of measured) results.parity[id] ??= "identical to Node";

const geomean = (id, base) => {
  const ratios = Object.entries(results.engines[base] ?? {})
    .filter(([name]) => results.engines[id]?.[name] > 0)
    .map(([name, us]) => results.engines[id][name] / us);
  if (!ratios.length) return undefined;
  return {
    timesSlower: Number(Math.exp(ratios.reduce((s, r) => s + Math.log(r), 0) / ratios.length).toFixed(2)),
    wins: `${ratios.filter((r) => r > 1).length}/${ratios.length}`,
  };
};
results.geomean = {
  vs_bloodjs_vm: Object.fromEntries(["quickjs_ng", "hermes", "jsc_nojit"].map((id) => [id, geomean(id, "bloodjs_vm")])),
  vs_bloodjs_jit: Object.fromEntries(["d8", "bun_jsc"].map((id) => [id, geomean(id, "bloodjs_jit")])),
  vs_bloodjs_aot: Object.fromEntries(["d8", "bun_jsc"].map((id) => [id, geomean(id, "bloodjs_aot")])),
};

writeFileSync(resolve(here, "results.json"), JSON.stringify(results, null, 2) + "\n");
console.log(JSON.stringify({ oracle, d8: v8, geomean: results.geomean, parity: results.parity }, null, 2));
if (failed) {
  console.error("An engine's scores differ from Node's.");
  process.exit(1);
}
