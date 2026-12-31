import assert from 'node:assert/strict';
import { test } from 'node:test';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { generalFresh, generalWarm, loadEvidence, measure, probe, sample, summarize } from './parity.mjs';
import { dir, fixtures, script } from './sources.mjs';

const js = source => [process.execPath, '-e', source];

test('only a successful process with exact stdout earns a fresh time', () => {
  const fresh = source => measure(js(source), 'general', 'nqueens', 'fresh');
  assert(fresh(script('nqueens', false)) > 0);
  for (const source of ['', 'console.log(41)', 'console.log("40 ")', 'console.log(40);process.exitCode=1'])
    assert.throws(() => fresh(source));
});

test('a warm result requires both the output and a valid timer', () => {
  const warm = source => measure(js(source), 'general', 'tak', 'warm');
  assert.equal(warm('console.log(8);console.error(1500)'), 1.5);
  assert.throws(() => warm('console.log(8)'));
  assert.throws(() => warm('console.log(8);console.error(-1)'));
  assert.throws(() => warm('console.error(1500)'));
});

test('kernel parity is exact at the measured endpoint and repetition count', () => {
  const check = text => measure(js(`console.error(${JSON.stringify(text)})`), 'kernels', '64_pvp_bots_ai', 'warm');
  const ok = '64_pvp_bots_ai 300 0 289.14623245596886 10 20 6000000';
  assert.equal(check(ok), 1);
  for (const bad of ['', ok.replace('300', '60'), ok.replace(' 0 ', ' 1 '),
    ok.replace('96886', '9688'), ok.replace('20 ', '19 '), `${ok}\n${ok}`])
    assert.throws(() => check(bad));
});

test('standalone tools must emit complete output', t => {
  const file = join(temp(t), 'tool.cjs');
  for (const name of Object.keys(fixtures.tools)) {
    writeFileSync(file, script(name, false));
    assert(measure([process.execPath, file], 'tools', name, 'fresh') > 0);
    assert.throws(() => measure(js('console.log("{}")'), 'tools', name, 'fresh'));
  }
});

function temp(t) {
  mkdirSync(join(dir, '.work'), {recursive: true});
  const path = mkdtempSync(join(dir, '.work/test-'));
  t.after(() => rmSync(path, {recursive: true, force: true}));
  return path;
}

test('distinguish refusal from a broken compiler and missing emission', t => {
  const path = temp(t);
  const binary = join(path, 'compiler');
  function attempt(body) {
    writeFileSync(binary, `#!/bin/sh\n${body}\n`, {mode: 0o755});
    return probe(binary, join(path, 'input.js')).status;
  }
  assert.equal(attempt('echo "bloodjs error: JsError.Compile { msg: AOT: unsupported }" >&2; exit 1'), 'refused');
  assert.throws(() => attempt('echo "bloodjs error: JsError.Syntax { line: 1, col: 2, msg: unexpected token }" >&2; exit 1'));
  assert.throws(() => attempt('echo "bloodjs error: JsError.Compile { msg: parser failed }" >&2; exit 1'));
  assert.throws(() => attempt('echo "bloodjs error: JsError.Runtime { msg: I/O failure }" >&2; exit 1'));
  assert.throws(() => attempt('exit 0'));
  assert.equal(attempt('echo generated > "$4"'), 'emitted-unverified');
});

test('opposite pair swings remain visible when the median ratio is one', () => {
  const result = summarize([5, 10, 10, 10, 15, 10]);
  assert.equal(result.aaPct, 0);
  assert.equal(result.aaMedianAbsPct, 50);
});

function standIn(path, body) {
  writeFileSync(path, `#!/bin/sh\nset -eu\n${body}\n`, {mode: 0o755});
  return path;
}

const fixtureArgs = ['--input-type=module', '-e',
  `import {runFixture} from ${JSON.stringify(new URL('./parity.mjs', import.meta.url))}; runFixture()`, '--'];
const pin = readFileSync(join(dir, '../../workspace.blood'), 'utf8').match(/toolchain:\s*"([^"]+)"/)[1];

function attemptFresh(t, {emit = 'echo generated > "$5"', program = 'echo 40', build,
  version = pin, rounds = 1, warmOptions, name = 'nqueens', nodeTimer = 2000} = {}) {
  const work = temp(t);
  writeFileSync(join(work, 'expected'), script(name, !!warmOptions));
  const compiler = standIn(join(work, 'compiler'), `
test "$#" = 5
test "$1" = --aot-program
test "$2" = --fresh-node${warmOptions ? '-timed' : ''}
test "$4" = -o
cmp "$3" "$(dirname "$0")/expected"
${emit}`);
  const blood = standIn(join(work, 'blood'), `
grep -Fq 'toolchain: "${pin}"' workspace.blood
test "$BLOOD_OBJ_CACHE" = 0
test -z "\${BLOOD_TOOLCHAIN+x}\${BLOOD_TOOLCHAIN_ACTIVE+x}\${BLOOD_CPU+x}"
if [ "$1" = --version ]; then echo 'blood ${version} (test)'; exit 0; fi
test "$*" = 'build aot_program.main --opt 3 --lto thin -o ./program'
test -f bloodjs/package.blood
grep -q ../bloodjs app/package.blood
test "$(cat app/main.blood)" = generated
${build ?? `cat > program <<'EOF'
#!/bin/sh
${program}
EOF
chmod +x program`}`);
  if (warmOptions) {
    const preload = join(work, 'node.cjs');
    writeFileSync(preload, `const fs = require('node:fs');
      if (!fs.readFileSync(process.argv[1]).equals(fs.readFileSync(__dirname + '/expected'))) process.exit(2);
      console.log(${fixtures.general[name]}); console.error(${nodeTimer}); process.exit(0);`);
    return withEnv({NODE_OPTIONS: `--require "${preload}"`}, () =>
      generalWarm(work, compiler, name, rounds, warmOptions, blood));
  }
  return generalFresh(work, compiler, name, rounds, blood);
}

const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const warmProgram = 'echo 40; echo 1500 >&2';
function attemptWarm(t, options = {}, warmOptions = {}) {
  return attemptFresh(t, {program: warmProgram, ...options, warmOptions});
}

function traceFixture(t, program = warmProgram) {
  const directory = temp(t);
  const path = join(directory, 'nqueens.json');
  writeFileSync(join(directory, 'nqueens.trace'), 'test trace');
  const report = {schema: 'warm-trace-v1', name: 'nqueens', sourceSha256: digest(script('nqueens', true)),
    executableSha256: digest(`#!/bin/sh\n${program}\n`), traceSha256: digest('test trace'),
    warmupCalls: 100, timedCalls: 200, warmupChecks: 99, timedChecks: 200};
  writeFileSync(path, JSON.stringify(report));
  return {directory, path, report};
}

test('combined CLI preserves 40 rows and independent fresh and warm coverage', t => {
  const work = temp(t);
  const preload = join(work, 'process-double.mjs');
  const compiler = standIn(join(work, 'compiler'), 'exit 2');
  standIn(join(work, 'blood'), `test "$1" = --version; echo blood ${pin}`);
  writeFileSync(preload, `
import cp from 'node:child_process';
import {syncBuiltinESMExports} from 'node:module';
import {readFileSync, writeFileSync} from 'node:fs';
import {basename} from 'node:path';
import {fixtures, hash, script} from ${JSON.stringify(new URL('./sources.mjs', import.meta.url))};
const programs = new Map();
for (const [name, value] of Object.entries(fixtures.general)) {
  for (const warm of [false, true]) programs.set(script(name, warm), result(value + '\\n', warm ? '1000\\n' : ''));
}
for (const tool of Object.values(fixtures.tools)) tool.stdout = hash('tool');
function result(out, err, status = 0) {
  return {status, stdout: Buffer.from(out), stderr: Buffer.from(err)};
}
const spawn = cp.spawnSync;
cp.spawnSync = (cmd, args, options) => {
  const [file, id, mode] = args;
  if (cmd === 'blood') {
    writeFileSync(options.cwd + '/program', ${JSON.stringify(`#!/bin/sh\n${warmProgram}\n`)}, {mode: 0o755});
    return result('', '');
  }
  if (cmd.endsWith('/program')) return spawn(cmd, args, options);
  if (cmd === ${JSON.stringify(compiler)}) {
    if (file === '--aot') return result('', 'bloodjs error: JsError.Compile { msg: AOT: tool }', 1);
    const expected = programs.get(readFileSync(mode, 'utf8'));
    if (file !== '--aot-program' || id !== (expected.stderr.length ? '--fresh-node-timed' : '--fresh-node'))
      throw Error('wrong compiler input');
    if (readFileSync(mode, 'utf8') === script('nqueens', true)) {
      writeFileSync(args[4], 'generated');
      return result('', '');
    }
    return result('', id === '--fresh-node' ? 'AOT_SYNTAX: fresh' : 'AOT_UNSUPPORTED: warm', 1);
  }
  if (id) return result('', [id, ...fixtures.kernels[id], mode === 'warm' ? '10 20' : '0 1', 1000].join(' '));
  if (basename(file) !== 'script.cjs') return result('tool', file.endsWith('-warm.cjs') ? '1000\\n' : '');
  return programs.get(readFileSync(file, 'utf8'));
};
syncBuiltinESMExports();`);
  const run = (...flags) => execFileSync(process.execPath, ['--import', preload, ...fixtureArgs,
    '--fresh-native', '--warm-native', '--compiler', compiler, '--smoke', ...flags],
    {encoding: 'utf8', env: {...process.env, D8: '', PATH: `${work}:${process.env.PATH}`}})
    .trim().split('\n').map(line => JSON.parse(line));
  const target = join(work, 'export');
  const rows = run('--warm-export', target);
  const complete = rows.pop();
  assert.equal(rows.shift().generalWarm.evidenceReports, 0);
  assert.equal(rows.length, 40);
  assert.equal(complete.total, 40);
  assert.equal(complete.coverage.syntax, 28);
  assert.equal(complete.coverage.refused, 3);
  assert.equal(complete.coverage.unprobed, 9);
  assert.equal(complete.warmCoverage.unsupported, 27);
  assert.equal(complete.warmCoverage['work-unverified'], 1);
  assert.equal(complete.warmCoverage['native-warm'], 0);
  const general = rows.filter(row => row.warmAot);
  assert.equal(general.length, 28);
  assert.deepEqual(general.map(row => row.name), Object.keys(fixtures.general));
  for (const {name, warmAot, warm} of general) {
    assert.equal(warmAot.sourceSha256, digest(script(name, true)));
    if (name === 'nqueens') {
      assert.equal(digest(readFileSync(join(target, name, 'program'))), warmAot.executableSha256);
      assert.equal(readFileSync(join(target, name, 'script.cjs'), 'utf8'), script(name, true));
    } else {
      assert.equal(warmAot.reason, 'AOT_UNSUPPORTED: warm');
      assert.equal(warmAot.buildRuns, 0);
    }
    assert.deepEqual(warm, {});
    assert(!('native' in warm));
  }
  const {directory} = traceFixture(t);
  for (const extra of ['tak.trace', 'unknown.json']) writeFileSync(join(directory, extra), 'ignored');
  const verified = run('--warm-evidence', directory);
  assert.equal(verified[0].generalWarm.evidenceReports, 1);
  assert.deepEqual(verified[0].generalWarm.ignoredEntries, ['tak.trace', 'unknown.json']);
  assert.equal(verified.at(-1).warmCoverage['native-warm'], 1);
  assert.deepEqual(verified.find(row => row.name === 'nqueens').warm.native.times, [1.5, 1.5]);
});

test('warm CLI rejects incompatible flags and empty paths before execution', () => {
  for (const [flags, reason] of [
    [['--warm-native'], /requires --compiler/],
    [['--warm-export=x'], /require --warm-native/],
    [['--warm-evidence=x'], /require --warm-native/],
    [['--warm-native', '--compiler=x', '--warm-export=x', '--warm-evidence=y'], /separate runs/],
    [['--warm-native', '--compiler=x', '--warm-evidence='], /nonempty path/],
    [['--warm-native', '--compiler=x', '--warm-export='], /nonempty path/],
  ]) {
    const result = spawnSync(process.execPath, [...fixtureArgs, ...flags], {encoding: 'utf8'});
    assert.equal(result.status, 1);
    assert.match(result.stderr, reason);
    assert.equal(result.stdout, '');
  }
});

test('warm gate rejects invalid Node preflight, empty trace, refused evidence and binary mutation', t => {
  assert.throws(() => attemptWarm(t, {nodeTimer: 0, emit: 'exit 2'}), /invalid time/);
  const {directory} = traceFixture(t);
  const evidence = loadEvidence(directory);
  assert.throws(() => attemptWarm(t, {emit: 'echo AOT_UNSUPPORTED: detail >&2; exit 1'}, {evidence}),
    /stale evidence for refused/);
  writeFileSync(join(directory, 'nqueens.trace'), '');
  assert.throws(() => loadEvidence(directory), /empty trace/);
  const program = `echo x >> "$0.count"
if [ "$(wc -l < "$0.count")" -eq 3 ]; then echo '# changed' >> "$0"; fi
${warmProgram}`;
  assert.throws(() => attemptWarm(t, {program}, {evidence: loadEvidence(traceFixture(t, program).directory)}),
    /executable changed/);
});

test('even perfect output earns only a preflight without independent work evidence', t => {
  const exportDir = temp(t);
  const seen = join(exportDir, 'seen');
  const program = `echo run >> "${seen}"\n${warmProgram}`;
  const {warmAot, warm} = attemptWarm(t, {program}, {exportDir});
  assert.equal(readFileSync(seen, 'utf8'), 'run\n');
  assert.equal(warmAot.status, 'work-unverified');
  assert(warmAot.emitMs > 0 && warmAot.buildMs > 0);
  assert(!('node' in warm));
  assert(!('d8' in warm));
  assert(!('native' in warm));
  assert.equal(readFileSync(join(exportDir, 'nqueens/script.cjs'), 'utf8'), script('nqueens', true));
  assert.equal(digest(readFileSync(join(exportDir, 'nqueens/program'))), warmAot.executableSha256);
});

test('matching external report admits paired native us/call with A/A', t => {
  const {directory, path} = traceFixture(t);
  const {warmAot, warm} = attemptWarm(t, {}, {evidence: loadEvidence(directory)});
  assert.equal(warmAot.status, 'native-warm');
  assert.equal(warmAot.evidence.reportSha256, digest(readFileSync(path)));
  assert.deepEqual(warm.native, {times: [1.5, 1.5], median: 1.5, aaPct: 0, aaMedianAbsPct: 0});
  assert(!('node' in warm));
  assert(!('d8' in warm));
});

test('reject malformed reports, stale bytes and wrong work or comparison counts', t => {
  const {directory, path, report} = traceFixture(t);
  writeFileSync(path, '{');
  assert.throws(() => loadEvidence(directory), SyntaxError);
  for (const change of [{warmupCalls: 99}, {timedCalls: 199}, {warmupChecks: 100}, {timedChecks: 0},
    {timedCalls: '200'}, {warmupChecks: undefined}, {name: 'tak'}, {schema: 'unknown'},
    {sourceSha256: digest(script('nqueens', false))}, {traceSha256: digest('other')}, {executableSha256: null}]) {
    writeFileSync(path, JSON.stringify({...report, ...change}));
    assert.throws(() => loadEvidence(directory));
  }
  writeFileSync(path, JSON.stringify(report));
  const evidence = loadEvidence(directory);
  assert.throws(() => attemptWarm(t, {program: warmProgram + ' '}, {evidence}), /stale executable/);
});

test('warm preflight and last native sample enforce exact stdout, exit and one positive timer', t => {
  for (const bad of ['printf 40; echo 1500 >&2', `${warmProgram}; exit 1`, 'echo 40',
    'echo 40; echo 0 >&2', 'echo 40; echo 1e999 >&2', 'echo 40; printf "1500\\n1500\\n" >&2',
    'echo 40; printf "1500\\377\\n" >&2']) {
    assert.throws(() => attemptWarm(t, {program: bad}), /stdout|exit|stderr|invalid time/);
    const program = `echo x >> "$0.count"
if [ "$(wc -l < "$0.count")" -eq 3 ]; then ${bad}; else ${warmProgram}; fi`;
    const evidence = loadEvidence(traceFixture(t, program).directory);
    assert.throws(() => attemptWarm(t, {program}, {evidence}), /stdout|exit|stderr|invalid time/);
  }
});

function withEnv(values, run) {
  const previous = process.env;
  try {
    process.env = {...previous, ...values};
    return run();
  } finally {
    process.env = previous;
  }
}

test('the exact fresh script earns paired native samples only after a pinned build and preflight', t => {
  const {aot, fresh} = withEnv({BLOOD_OBJ_CACHE: '1', BLOOD_TOOLCHAIN: '9.8.7',
    BLOOD_TOOLCHAIN_ACTIVE: '1', BLOOD_CPU: 'generic'}, () => attemptFresh(t));
  assert.equal(aot.status, 'native-fresh');
  assert.equal(aot.blood, `blood ${pin} (test)`);
  assert.equal(aot.emitRuns, 1);
  assert.equal(aot.buildRuns, 1);
  assert(aot.emitMs > 0 && aot.buildMs > 0);
  assert.deepEqual(Object.keys(fresh), ['native']);
  for (const engine of Object.values(fresh)) {
    assert.equal(engine.times.length, 2);
    assert(engine.times.every(ms => ms > 0));
    assert(Number.isFinite(engine.aaPct));
  }
});

test('reject a selected Blood version that only starts with the pin', t => {
  assert.throws(() => attemptFresh(t, {version: `${pin}0`}), /expected Blood/);
});

test('report checkout and compiler identity separately from the frozen corpus and record build controls', t => {
  const compiler = standIn(join(temp(t), 'compiler'), 'echo stop >&2; exit 2');
  const result = spawnSync(process.execPath, [...fixtureArgs, '--fresh-native', '--compiler', compiler],
    {encoding: 'utf8'});
  assert.equal(result.status, 1);
  assert.match(result.stderr, /stop/);
  const info = JSON.parse(result.stdout);
  assert.equal(info.revision, fixtures.revision);
  assert.equal(info.sourceRevision, execFileSync('git', ['rev-parse', 'HEAD'], {cwd: dir, encoding: 'utf8'}).trim());
  assert.equal(info.compilerSha256, createHash('sha256').update(readFileSync(compiler)).digest('hex'));
  assert.deepEqual(info.generalFresh.buildControls, {
    BLOOD_OBJ_CACHE: '0', BLOOD_TOOLCHAIN: null, BLOOD_TOOLCHAIN_ACTIVE: null, BLOOD_CPU: null,
  });
});

test('preflight precedes paired samples and the second round reverses engine order', t => {
  const work = temp(t);
  const trace = join(work, 'order');
  const preload = join(work, 'trace.cjs');
  writeFileSync(preload, `require('node:fs').appendFileSync(${JSON.stringify(trace)}, 'N')`);
  withEnv({NODE_OPTIONS: `--require "${preload}"`}, () =>
    attemptFresh(t, {rounds: 2, program: `printf A >> "${trace}"\necho 40`}));
  assert.equal(readFileSync(trace, 'utf8'), 'NAAAAA');
  const commands = Object.fromEntries(['D', 'A'].map(id =>
    [id, [standIn(join(work, id), `printf ${id} >> "${trace}"\necho 40`)]]));
  sample('general', 'nqueens', 'fresh', commands, 2);
  assert.equal(readFileSync(trace, 'utf8'), 'NAAAAA' + 'DAAD' + 'ADDA');
});

test('each documented refusal keeps its reason without a build, Node or native time', t => {
  for (const kind of ['UNSUPPORTED', 'UNCLASSIFIED', 'SYNTAX']) {
    const {aot, fresh} = attemptFresh(t, {emit: `echo "AOT_${kind}: detail" >&2; exit 1`});
    assert.equal(aot.status, kind.toLowerCase());
    assert.equal(aot.reason, `AOT_${kind}: detail`);
    assert.equal(aot.buildRuns, 0);
    assert(!('node' in fresh));
    assert(!('d8' in fresh));
    assert(!('native' in fresh));
  }
});

test('d8 output is validated without publishing its times alongside native samples', () => {
  const native = js('console.log(40)');
  const run = d8 => sample('general', 'nqueens', 'fresh', {d8, native}, 1);
  assert.deepEqual(Object.keys(run(js('console.log(40)'))), ['native']);
  assert.throws(() => run(js('console.log(41)')), /wrong stdout/);
});

test('compiler, artifact and build failures cannot become refusals or VM retries', t => {
  const refuse = 'echo AOT_UNSUPPORTED: >&2; exit 1';
  assert.throws(() => attemptFresh(t, {emit: ': > "$5"'}), /empty emission/);
  assert.throws(() => attemptFresh(t, {emit: 'echo generated > "$5"; echo warning >&2'}), /warning/);
  for (const emit of ['exit 0', 'echo failure >&2; exit 1', 'echo AOT_SYNTAX: >&2; exit 2',
    `echo stray; ${refuse}`, `echo partial > "$5"; ${refuse}`, `ln -s missing "$5"; ${refuse}`,
    `echo "// changed" >> "$3"; ${refuse}`])
    assert.throws(() => attemptFresh(t, {emit}), undefined, emit);
  for (const build of ['exit 1', 'exit 0']) assert.throws(() => attemptFresh(t, {build}));
  assert.throws(() => attemptFresh(t, {build:
    `printf '#!/bin/sh\\necho 40\\n' > program; chmod +x program; echo failed-link >&2; exit 1`}), /failed-link/);
});

test('raw parity distinguishes invalid bytes that decode to the same replacement character', () => {
  const reference = {status: 0, out: Buffer.of(255), stderr: Buffer.of(254)};
  const check = (out, err) => measure(js(`process.stdout.write(Buffer.of(${out}));process.stderr.write(Buffer.of(${err}))`),
    'general', 'bytes', 'fresh', reference);
  assert(check(255, 254) > 0);
  assert.throws(() => check(254, 254), /stdout/);
  assert.throws(() => check(255, 255), /stderr/);
});

test('reject mutations in preflight or the last measured process, even with the right number', t => {
  for (const [bad, field] of [['printf 40', /stdout/], ['echo 40; printf "\\377" >&2', /stderr/],
    ['echo 40; exit 1', /exit/]]) {
    for (const run of [1, 3]) {
      const program = `counter="$0.count"
n=$(cat "$counter" 2>/dev/null || echo 0)
n=$((n+1))
echo "$n" > "$counter"
if [ "$n" = ${run} ]; then ${bad}; else echo 40; fi`;
      assert.throws(() => attemptFresh(t, {program}), field);
    }
  }
});

test('native build uses the repository toolchain even when its pin changes', t => {
  const root = temp(t);
  const board = join(root, 'conformance/fixtures');
  const work = join(root, 'build');
  mkdirSync(board, {recursive: true});
  mkdirSync(join(root, 'conformance/aot'), {recursive: true});
  mkdirSync(join(root, 'src'), {recursive: true});
  mkdirSync(join(root, 'aot'), {recursive: true});
  mkdirSync(work);
  for (const file of ['sources.mjs', 'fixtures.json', 'driver.blood.in'])
    copyFileSync(join(dir, file), join(board, file));
  for (const file of ['conformance/aot/harness.mjs', 'src/bench.blood', 'aot/aot_kernels.blood'])
    copyFileSync(join(dir, '../..', file), join(root, file));
  writeFileSync(join(root, 'workspace.blood'), 'Workspace {\n    members: ["."]\n    toolchain: "9.8.7"\n}\n');
  writeFileSync(join(root, 'blood'), `#!/bin/sh
case "$1" in
  build) grep -q 'toolchain: "9.8.7"' workspace.blood ;;
  --version) echo blood 9.8.7 ;;
  *) exit 1 ;;
esac
`, {mode: 0o755});
  execFileSync(process.execPath, ['--input-type=module', '-e',
    `import {buildNative} from './conformance/fixtures/sources.mjs'; buildNative('build')`],
    {cwd: root, env: {...process.env, PATH: `${root}:${process.env.PATH}`}});
});
