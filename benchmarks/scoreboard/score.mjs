import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { cpus, release } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { buildNative, dir, fixtures, hash, kernelScript, script } from './sources.mjs';

const log = row => console.log(JSON.stringify(row));

function child(cmd) {
  const start = performance.now();
  const r = spawnSync(cmd[0], cmd.slice(1), {timeout: 120000, maxBuffer: 4 << 20});
  const ms = performance.now() - start;
  if (r.error) throw r.error;
  assert(!r.signal, `${cmd[0]} killed by ${r.signal}`);
  return {ms, status: r.status, out: r.stdout, err: r.stderr.toString()};
}

export function probe(compiler, file) {
  if (!compiler) return {status: 'unprobed'};
  const dest = file + '.blood';
  const {status, err, out} = child([compiler, '--aot', file, '-o', dest]);
  if (status === 1 && /^bloodjs error: JsError\.Compile \{ msg: AOT: .+ \}\n?$/.test(err) && !existsSync(dest) && !out.length)
    return {status: 'refused', reason: err.trim().slice(0, 240)};
  assert.equal(status, 0, err.slice(-500));
  assert(statSync(dest).size > 0, 'empty AOT emission');
  return {status: 'emitted-unverified'};
}

function positive(n) {
  assert(Number.isFinite(n) && n > 0, `invalid time ${n}`);
  return n;
}

export function measure(cmd, suite, name, mode) {
  const {ms, status, out, err} = child(cmd);
  assert.equal(status, 0, err.slice(-500));
  if (suite === 'kernels') {
    assert.equal(out.length, 0);
    const [id, ...fields] = err.trimEnd().split(' ');
    assert.equal(id, name);
    assert(fields.every(s => /^-?\d+(\.\d+)?(e[+-]?\d+)?$/i.test(s)), err);
    const [frames, score, checksum, warm, count, ns] = fields.map(Number);
    assert.equal(fields.length, 6);
    assert.deepEqual([frames, score, checksum], fixtures.kernels[name], `${name}: ${err}`);
    assert.deepEqual([warm, count], mode === 'fresh' ? [0, 1] : [10, 20]);
    positive(ns);
    if (mode === 'warm') return ns / count / frames / 1000;
  } else {
    const expected = suite === 'tools' ? fixtures.tools[name].stdout : hash(`${fixtures.general[name]}\n`);
    assert.equal(hash(out), expected, `${name}: wrong stdout (${out.length} bytes)`);
    if (mode === 'warm') {
      assert(/^\d+(\.\d+)?(e[+-]?\d+)?\n$/i.test(err), err);
      return positive(Number(err)) / 1000;
    }
    assert.equal(err, '');
  }
  return positive(ms);
}

function median(values) {
  const sorted = values.toSorted((a, b) => a - b);
  return (sorted[Math.floor((sorted.length - 1) / 2)] + sorted[Math.floor(sorted.length / 2)]) / 2;
}

export function summarize(times) {
  const ratios = times.filter((_, i) => i % 2 === 0).map((t, i) => t / times[2*i+1]);
  return {median: median(times), aaPct: 100 * Math.abs(median(ratios) - 1),
    aaMedianAbsPct: 100 * median(ratios.map(r => Math.abs(r - 1))), times};
}

function sample(suite, name, mode, commands, rounds) {
  const samples = Object.fromEntries(Object.keys(commands).map(engine => [engine, []]));
  for (let i = 0; i < rounds; i++) {
    const order = Object.keys(commands);
    if (i % 2) order.reverse();
    for (const engine of [...order, ...order.toReversed()])
      samples[engine].push(measure(commands[engine], suite, name, mode));
  }
  return Object.fromEntries(Object.entries(samples).map(([engine, times]) => [engine, summarize(times)]));
}

function run(work) {
  const {values: options} = parseArgs({options: {
    smoke: {type: 'boolean'}, native: {type: 'boolean'}, compiler: {type: 'string'},
  }});
  const compiler = options.compiler && resolve(options.compiler);
  const rounds = options.smoke ? 1 : 9;
  if (compiler && options.native) {
    const regen = join(work, 'regenerated.txt');
    const r = child([compiler, '--emit-aot-kernels', regen]);
    assert.equal(r.status, 0, r.err);
    assert.equal(hash(readFileSync(regen)), hash(readFileSync(join(dir, '../../aot_kernels.blood'))),
      'checked-in kernels differ from compiler output');
  }
  const native = options.native && buildNative(work);
  const kernels = join(work, 'kernels.cjs');
  writeFileSync(kernels, kernelScript());
  log({type: 'environment', revision: fixtures.revision, rounds, node: process.version,
    v8: process.versions.v8, platform: [process.platform, release(), process.arch, cpus()[0]?.model],
    packages: JSON.parse(readFileSync(join(dir, 'package.json'))).dependencies,
    compilerSha256: compiler ? hash(readFileSync(compiler)) : null, native});
  let total = 0;
  const coverage = {native: 0, refused: 0, fallback: 0, unprobed: 0, 'emitted-unverified': 0};
  for (const suite of ['general', 'tools', 'kernels']) {
    for (const name of Object.keys(fixtures[suite])) {
      const kernel = suite === 'kernels';
      const row = {suite, name, freshUnit: 'ms/process', warmUnit: kernel ? 'us/frame' : 'us/call'};
      for (const mode of ['fresh', 'warm']) {
        const commands = {};
        if (kernel) {
          commands.node = [process.execPath, kernels, name, mode];
          if (native) commands.native = [join(work, 'matched'), name, mode];
          row.aot = {status: native ? 'native' : 'unprobed'};
        } else {
          const file = join(work, `${name}-${mode}.cjs`);
          writeFileSync(file, script(name, mode === 'warm'));
          if (mode === 'fresh') row.aot = probe(compiler, file);
          commands.node = [process.execPath, file];
        }
        row[mode] = sample(suite, name, mode, commands, rounds);
      }
      log(row);
      coverage[row.aot.status]++;
      total++;
    }
  }
  assert.equal(total, 40);
  log({type: 'complete', total, coverage});
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  mkdirSync(join(dir, '.work'), {recursive: true});
  const work = mkdtempSync(join(dir, '.work/run-'));
  try { run(work); } finally { rmSync(work, {recursive: true, force: true}); }
}
