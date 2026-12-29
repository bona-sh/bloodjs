import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { cpus, release } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { copyEngine, workspace } from '../../conformance/aot/harness.mjs';
import { buildControls, buildNative, dir, fixtures, hash, kernelScript, pinnedBlood, script } from './sources.mjs';
import { d8, oracle, v8 } from '../d8.mjs';

const log = row => console.log(JSON.stringify(row));

function child(cmd, cwd, env) {
  const start = performance.now();
  const r = spawnSync(cmd[0], cmd.slice(1), {cwd, env, timeout: 120000, maxBuffer: 4 << 20});
  const ms = performance.now() - start;
  if (r.error) throw r.error;
  assert(!r.signal, `${cmd[0]} killed by ${r.signal}`);
  return {ms, status: r.status, out: r.stdout, stderr: r.stderr, err: r.stderr.toString()};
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

function warmTime(err) {
  assert(/^\d+(\.\d+)?(e[+-]?\d+)?\n$/i.test(err), 'invalid warm stderr');
  return positive(positive(Number(err)) / 1000);
}

export function measure(cmd, suite, name, mode, reference) {
  const {ms, status, out, err, stderr} = child(cmd);
  if (reference) {
    assert.equal(status, reference.status, `${name}: ${cmd[0]} exit`);
    assert(out.equals(reference.out), `${name}: ${cmd[0]} stdout`);
    if (mode === 'warm') return warmTime(err);
    assert(stderr.equals(reference.stderr), `${name}: ${cmd[0]} stderr`);
    return positive(ms);
  }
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
    if (mode === 'warm') return warmTime(err);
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

export function sample(suite, name, mode, commands, rounds, reference) {
  const samples = Object.fromEntries(Object.keys(commands).map(engine => [engine, []]));
  for (let i = 0; i < rounds; i++) {
    const order = Object.keys(commands);
    if (i % 2) order.reverse();
    for (const engine of [...order, ...order.toReversed()])
      samples[engine].push(measure(commands[engine], suite, name, mode, reference));
  }
  return Object.fromEntries(Object.entries(samples).map(([engine, times]) => [engine, summarize(times)]));
}

// d8's console.error adds a prefix. Preserve the guest source and its raw
// numeric stderr protocol, including for scripts compiled by --fresh-node-timed.
function shell(file, ...args) {
  if (!d8) return {};
  const setup = 'console.error = (...xs) => printErr(xs.join(" "));';
  return {d8: [d8, '-e', setup, file, '--', ...args]};
}

const buildArgs = ['build', 'aot_program.main', '--opt', '3', '--lto', 'thin', '-o', './program'];

export function generalFresh(work, compiler, name, rounds, blood = 'blood') {
  return generalProgram(work, compiler, name, rounds, blood, 'fresh');
}

const counts = {warmupCalls: 100, timedCalls: 200, warmupChecks: 99, timedChecks: 200};

// Snapshot independent reports before running any compiler or benchmark process.
export function loadEvidence(directory, ignored = []) {
  assert(statSync(directory).isDirectory());
  const entries = new Set(readdirSync(directory).sort());
  const evidence = new Map();
  for (const name of Object.keys(fixtures.general)) {
    const path = join(directory, `${name}.json`);
    if (!entries.delete(`${name}.json`)) continue;
    entries.delete(`${name}.trace`);
    const bytes = readFileSync(path);
    const report = JSON.parse(bytes);
    const trace = readFileSync(join(directory, `${name}.trace`));
    assert(trace.length > 0, `${name}: empty trace`);
    assert.deepEqual(report, {
      schema: 'warm-trace-v1', name, sourceSha256: hash(script(name, true)),
      executableSha256: report.executableSha256, traceSha256: hash(trace), ...counts,
    }, `${name}: invalid warm evidence`);
    assert(typeof report.executableSha256 === 'string' && /^[0-9a-f]{64}$/.test(report.executableSha256));
    evidence.set(name, {...report, reportSha256: hash(bytes)});
  }
  ignored.push(...entries);
  return evidence;
}

export function generalWarm(work, compiler, name, rounds, options = {}, blood = 'blood') {
  return generalProgram(work, compiler, name, rounds, blood, 'warm', options);
}

function generalProgram(work, compiler, name, rounds, blood, mode, {evidence, exportDir} = {}) {
  const warm = mode === 'warm';
  const report = evidence?.get(name);
  const cwd = mkdtempSync(join(work, `${name}-`));
  const file = join(cwd, 'script.cjs');
  const source = Buffer.from(script(name, warm));
  if (report) assert.equal(report.sourceSha256, hash(source), `${name}: stale source evidence`);
  writeFileSync(file, source);
  const commands = shell(file);
  const reference = child([process.execPath, file]);
  assert.equal(reference.status, 0, reference.err);
  if (warm) warmTime(reference.err);
  else assert.equal(reference.stderr.length, 0);
  assert(reference.out.equals(Buffer.from(`${fixtures.general[name]}\n`)), `${name}: Node fixture mismatch`);

  const app = join(cwd, 'app');
  mkdirSync(app);
  const dest = join(app, 'main.blood');
  const emit = child([compiler, '--aot-program', warm ? '--fresh-node-timed' : '--fresh-node', file, '-o', dest]);
  assert(readFileSync(file).equals(source), `${name}: compiler changed input`);
  assert.equal(emit.out.length, 0, `${name}: compiler stdout`);
  const aot = {sourceSha256: hash(source), emitMs: emit.ms, emitRuns: 1, buildRuns: 0};
  const refusal = /^AOT_(UNSUPPORTED|UNCLASSIFIED|SYNTAX):/.exec(emit.err);
  const artifact = lstatSync(dest, {throwIfNoEntry: false});
  const executable = join(cwd, 'program');
  if (emit.status === 1 && refusal && !artifact) {
    assert(!report, `${name}: stale evidence for refused program`);
    aot.status = refusal[1].toLowerCase();
    aot.reason = emit.err.trim().slice(0, 240);
  } else {
    assert.equal(emit.status, 0, emit.err);
    assert.equal(emit.err, '');
    assert(artifact?.isFile() && artifact.size > 0, `${name}: missing or empty emission`);
    aot.emissionSha256 = hash(readFileSync(dest));
    writeFileSync(join(cwd, 'workspace.blood'), workspace(['app', 'bloodjs']));
    mkdirSync(join(cwd, 'bloodjs'));
    copyEngine(join(cwd, 'bloodjs'));
    writeFileSync(join(app, 'package.blood'), `Package {
    name: "aot_program"
    deps: [Dep { name: "bloodjs", caps: [], source: .Path { path: "../bloodjs" } }]
}
`);
    const {env, version} = pinnedBlood(cwd, blood);
    aot.blood = version;
    const build = child([blood, ...buildArgs], cwd, env);
    assert.equal(build.status, 0, `${name}: ${build.out}${build.err}`);
    aot.buildRuns++;
    aot.buildMs = build.ms;
    assert(lstatSync(executable).isFile(), `${name}: missing executable`);
    aot.executableSha256 = hash(readFileSync(executable));
    if (report) assert.equal(report.executableSha256, aot.executableSha256, `${name}: stale executable evidence`);
    measure([executable], 'general', name, mode, reference); // discard preflight time
    if (warm && !report) {
      aot.status = 'work-unverified';
    } else {
      if (report) aot.evidence = report;
      commands.native = [executable];
      aot.status = `native-${mode}`;
    }
  }
  const results = sample('general', name, mode, commands, rounds, reference);
  assert(readFileSync(file).equals(source), `${name}: input changed`);
  if (aot.buildRuns) {
    assert.equal(hash(readFileSync(executable)), aot.executableSha256, `${name}: executable changed`);
    if (exportDir) {
      const target = join(exportDir, name);
      mkdirSync(target);
      copyFileSync(file, join(target, 'script.cjs'));
      copyFileSync(executable, join(target, 'program'));
    }
  }
  rmSync(cwd, {recursive: true});
  return warm ? {warmAot: aot, warm: results} : {aot, fresh: results};
}

function run(work) {
  const {values: options} = parseArgs({options: {
    smoke: {type: 'boolean'}, native: {type: 'boolean'}, compiler: {type: 'string'},
    'fresh-native': {type: 'boolean'},
    'warm-native': {type: 'boolean'}, 'warm-export': {type: 'string'}, 'warm-evidence': {type: 'string'},
  }});
  const compiler = options.compiler && resolve(options.compiler);
  const freshNative = options['fresh-native'];
  assert(!freshNative || compiler, '--fresh-native requires --compiler');
  const warmNative = options['warm-native'];
  const exportDir = options['warm-export'];
  const evidenceDir = options['warm-evidence'];
  assert(evidenceDir !== '', '--warm-evidence requires a nonempty path');
  assert(exportDir !== '', '--warm-export requires a nonempty path');
  assert(!warmNative || compiler, '--warm-native requires --compiler');
  assert(!(exportDir || evidenceDir) || warmNative, 'warm options require --warm-native');
  assert(!(exportDir && evidenceDir), 'export and evidence require separate runs');
  if (exportDir) mkdirSync(exportDir);
  const ignoredEntries = [];
  const evidence = evidenceDir && loadEvidence(evidenceDir, ignoredEntries);
  const rounds = options.smoke ? 1 : 9;
  if (compiler && options.native) {
    const regen = join(work, 'regenerated.txt');
    const r = child([compiler, '--emit-aot-kernels', regen]);
    assert.equal(r.status, 0, r.err);
    assert.equal(hash(readFileSync(regen)), hash(readFileSync(join(dir, '../../aot/aot_kernels.blood'))),
      'checked-in kernels differ from compiler output');
  }
  const native = options.native && buildNative(work);
  const kernels = join(work, 'kernels.cjs');
  writeFileSync(kernels, kernelScript());
  log({type: 'environment', revision: fixtures.revision, rounds, oracle, d8: v8,
    ...((freshNative || warmNative) && {
      sourceRevision: execFileSync('git', ['rev-parse', 'HEAD'], {cwd: dir, encoding: 'utf8'}).trim(),
    }),
    ...(freshNative && {generalFresh: {buildArgs, buildControls, preflightPerEngine: 1, samplesPerEngine: rounds * 2}}),
    ...(warmNative && {generalWarm: {buildArgs, buildControls, counts, preflightPerEngine: 1,
      samplesPerVerifiedEngine: rounds * 2, evidenceReports: evidence?.size ?? 0, ignoredEntries}}),
    platform: [process.platform, release(), process.arch, cpus()[0]?.model],
    packages: JSON.parse(readFileSync(join(dir, 'package.json'))).dependencies,
    compilerSha256: compiler ? hash(readFileSync(compiler)) : null, native});
  let total = 0;
  const coverage = {native: 0, refused: 0, fallback: 0, unprobed: 0, 'emitted-unverified': 0};
  if (freshNative) Object.assign(coverage, {'native-fresh': 0, unsupported: 0, unclassified: 0, syntax: 0});
  const warmCoverage = {'native-warm': 0, 'work-unverified': 0, unsupported: 0, unclassified: 0, syntax: 0};
  for (const suite of ['general', 'tools', 'kernels']) {
    for (const name of Object.keys(fixtures[suite])) {
      const kernel = suite === 'kernels';
      const row = {suite, name, freshUnit: 'ms/process', warmUnit: kernel ? 'us/frame' : 'us/call'};
      for (const mode of ['fresh', 'warm']) {
        if (freshNative && suite === 'general' && mode === 'fresh') {
          Object.assign(row, generalFresh(work, compiler, name, rounds));
          continue;
        }
        if (warmNative && suite === 'general' && mode === 'warm') {
          Object.assign(row, generalWarm(work, compiler, name, rounds, {exportDir, evidence}));
          warmCoverage[row.warmAot.status]++;
          continue;
        }
        const commands = {};
        if (kernel) {
          measure([process.execPath, kernels, name, mode], suite, name, mode);
          Object.assign(commands, shell(kernels, name, mode));
          if (native) commands.native = [join(work, 'matched'), name, mode];
          row.aot = {status: native ? 'native' : 'unprobed'};
        } else {
          const file = join(work, `${name}-${mode}.cjs`);
          writeFileSync(file, script(name, mode === 'warm'));
          if (mode === 'fresh') row.aot = probe(compiler, file);
          measure([process.execPath, file], suite, name, mode);
          Object.assign(commands, shell(file));
        }
        row[mode] = sample(suite, name, mode, commands, rounds);
      }
      log(row);
      coverage[row.aot.status]++;
      total++;
    }
  }
  assert.equal(total, 40);
  if (freshNative)
    assert.equal(coverage['native-fresh'] + coverage.unsupported + coverage.unclassified + coverage.syntax, 28);
  if (warmNative) assert.equal(Object.values(warmCoverage).reduce((a, b) => a + b), 28);
  log({type: 'complete', total, coverage, ...(warmNative && {warmCoverage})});
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  mkdirSync(join(dir, '.work'), {recursive: true});
  const work = mkdtempSync(join(dir, '.work/run-'));
  try { run(work); } finally { rmSync(work, {recursive: true, force: true}); }
}
