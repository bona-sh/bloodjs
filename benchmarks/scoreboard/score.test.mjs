import assert from 'node:assert/strict';
import { test } from 'node:test';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { generalFresh, measure, probe, summarize } from './score.mjs';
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

const pin = readFileSync(join(dir, '../../workspace.blood'), 'utf8').match(/toolchain:\s*"([^"]+)"/)[1];

function attemptFresh(t, {emit = 'echo generated > "$5"', program = 'echo 40', build,
  version = pin, rounds = 1} = {}) {
  const work = temp(t);
  writeFileSync(join(work, 'expected'), script('nqueens', false));
  const compiler = standIn(join(work, 'compiler'), `
test "$#" = 5
test "$1" = --aot-program
test "$2" = --fresh-node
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
  return generalFresh(work, compiler, 'nqueens', rounds, blood);
}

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
  for (const engine of [fresh.node, fresh.native]) {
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
  const result = spawnSync(process.execPath, [join(dir, 'score.mjs'), '--fresh-native', '--compiler', compiler],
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
  assert.equal(readFileSync(trace, 'utf8'), 'NA' + 'NAAN' + 'ANNA');
});

test('each documented refusal keeps its reason and Node pair without a build or native time', t => {
  for (const kind of ['UNSUPPORTED', 'UNCLASSIFIED', 'SYNTAX']) {
    const {aot, fresh} = attemptFresh(t, {emit: `echo "AOT_${kind}: detail" >&2; exit 1`});
    assert.equal(aot.status, kind.toLowerCase());
    assert.equal(aot.reason, `AOT_${kind}: detail`);
    assert.equal(aot.buildRuns, 0);
    assert.equal(fresh.node.times.length, 2);
    assert(!('native' in fresh));
  }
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
  const board = join(root, 'benchmarks/scoreboard');
  const work = join(root, 'build');
  mkdirSync(board, {recursive: true});
  mkdirSync(join(root, 'conformance/aot'), {recursive: true});
  mkdirSync(work);
  for (const file of ['sources.mjs', 'fixtures.json', 'driver.blood.in'])
    copyFileSync(join(dir, file), join(board, file));
  for (const file of ['conformance/aot/harness.mjs', 'bench.blood', 'aot_kernels.blood'])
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
    `import {buildNative} from './benchmarks/scoreboard/sources.mjs'; buildNative('build')`],
    {cwd: root, env: {...process.env, PATH: `${root}:${process.env.PATH}`}});
});
