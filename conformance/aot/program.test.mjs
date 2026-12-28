// node --test conformance/aot/program.test.mjs
//
// `bloodjs --aot-program FILE -o OUT`, as a user has it: what it writes builds, and does what Node does with the
// script. For anything else it says no, runs nothing, and leaves every file as it was.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { linkSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { copyEngine, findBin, workspace } from './harness.mjs';

const BIN = realpathSync(findBin());
const GOOD = '"use strict"; function twice(x) { return x * 2 } const answer = twice(20) + 2; console.log(answer)';

function start(cwd, bin, ...args) {
  // Nothing here takes long, unless it runs a script it should not
  const { status, signal, error, stdout, stderr } = spawnSync(bin, args, { cwd, encoding: 'utf8', timeout: 20_000 });
  assert.ok(!error && !signal, `${bin} ${args.join(' ')}: ${error ?? signal}`);
  return { status, stdout, stderr };
}

function folder(t, files) {
  const dir = mkdtempSync(join(tmpdir(), 'bloodjs-program-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, name), text);
  return dir;
}

const contents = (dir) => Object.fromEntries(readdirSync(dir).sort().map((f) => [f, statSync(join(dir, f)).isFile() ? readFileSync(join(dir, f), 'utf8') : null]));

/** The command must fail, say why, and do nothing else. Returns what it said. */
function refuses(dir, ...args) {
  const before = contents(dir);
  const { status, stdout, stderr } = start(dir, BIN, ...args);
  assert.deepEqual({ status, stdout }, { status: 1, stdout: '' }, args.join(' '));
  assert.notEqual(stderr, '', args.join(' '));
  assert.deepEqual(contents(dir), before, args.join(' '));
  return stderr;
}

test('the built program does what Node does with the script', (t) => {
  const dir = folder(t, { 'workspace.blood': workspace(['app', 'bloodjs']) });
  for (const d of ['app', 'bloodjs']) mkdirSync(join(dir, d));
  copyEngine(join(dir, 'bloodjs'));
  writeFileSync(join(dir, 'app/package.blood'), 'Package {\n    name: "aot_program"\n    deps: [Dep { name: "bloodjs", caps: [], source: .Path { path: "../bloodjs" } }]\n}\n');
  // Each replaces the program before it
  for (const [src, prints] of [
    [GOOD, '42\n'],
    ['"use strict"; function neg(x) { return -x } console.log(neg(0))', '-0\n'],
    ['"use strict"; const third = 1 / 3; console.log(third * 1e21)', '333333333333333300000\n'],
    ['"use strict"; function area(w) { const box = { w: +w, h: 3 }; return box.w * box.h } console.log(area(1.5))', '4.5\n'],
    ['"use strict"; const none = 0 / 0; console.log(none)', 'NaN\n'],
  ]) {
    writeFileSync(join(dir, 'script.js'), src);
    assert.deepEqual(start(dir, BIN, '--aot-program', 'script.js', '-o', 'app/main.blood'), { status: 0, stdout: '', stderr: '' }, src);
    assert.deepEqual(readdirSync(join(dir, 'app')).sort(), ['main.blood', 'package.blood']);
    const built = spawnSync('blood', ['build', 'aot_program.main', '-o', 'program'], { cwd: dir, encoding: 'utf8' });
    assert.equal(built.status, 0, `${built.error ?? ''}${built.stdout}${built.stderr}`);
    const native = start(dir, join(dir, 'program'));
    assert.deepEqual(native, { status: 0, stdout: prints, stderr: '' }, src);
    assert.deepEqual(native, start(dir, process.execPath, 'script.js'), src);
  }
});

test('scripts that Node refuses are refused, with and without an older output', (t) => {
  for (const src of ['"use strict"; console.log(1', '"use strict"; console.log(1); const a = 1, a = 2', '"use strict"; console.log(1); function f(x, x) { return x }']) {
    const dir = folder(t, { 'in.js': src });
    const node = start(dir, process.execPath, 'in.js');
    assert.ok(node.status !== 0 && node.stdout === '', src);
    refuses(dir, '--aot-program', 'in.js', '-o', 'out.blood');
    writeFileSync(join(dir, 'out.blood'), 'older');
    refuses(dir, '--aot-program', 'in.js', '-o', 'out.blood');
  }
});

test('scripts it does not support are refused without running any of them, and still run without the option', (t) => {
  for (const src of ['"use strict"; console.log(1); console.log(2)', '"use strict"; console.log("text")', 'console.log(1)', '"use strict"; let n = 0; for (const x of [1, 2]) n += x; console.log(n)']) {
    const dir = folder(t, { 'in.js': src });
    refuses(dir, '--aot-program', 'in.js', '-o', 'out.blood');
    writeFileSync(join(dir, 'out.blood'), 'older');
    refuses(dir, '--aot-program', 'in.js', '-o', 'out.blood');
    assert.deepEqual(start(dir, BIN, 'in.js'), start(dir, process.execPath, 'in.js'), src);
  }
  // This would show if it ran, with no step limit or with the usual one
  const dir = folder(t, { 'in.js': '"use strict"; while (true) {} console.log(1)' });
  assert.doesNotMatch(refuses(dir, '--aot-program', 'in.js', '-o', 'out.blood'), /StepBudget/);
  assert.match(refuses(dir, '--max-steps', '500', 'in.js'), /StepBudgetExceeded/);
});

test('no other option goes with it', (t) => {
  const dir = folder(t, { 'in.js': GOOD, 'other.js': GOOD });
  const good = ['--aot-program', 'in.js', '-o', 'out.blood'];
  for (const more of [
    ['--aot'], ['--aot-wide'], ['--prefix', 'x'], ['--emit-aot-kernels', 'k.blood'], ['--emit-library', 'l.blood'],
    ['--max-steps', '5000'], ['--max-mem', '9000000'], ['--deadline-ms', '5000'], ['--unlimited'],
    ['--async'], ['--esm-host'], ['--gc-stress'], ['--jitless'], ['--no-fast-paths'], ['--no-units'], ['--stats'],
    ['--jit-stats'], ['--jit-explain'], ['--jit-fail-guard', '1'], ['--quick'], ['--suite', 'aot'], ['-e', '1'],
    ['--aot-program'], ['-o', 'out2.blood'], ['other.js'], ['--unknown'],
  ]) {
    refuses(dir, ...more, ...good);
    refuses(dir, ...good, ...more);
  }
  for (const args of [
    ['--aot-program'], ['--aot-program', 'in.js'], ['--aot-program', '-o', 'out.blood'], ['--aot-program', 'in.js', '-o'],
    ['--aot-program', '--unlimited', '--jitless', 'in.js'], ['--aot-program', '-e', '1', '--jitless'],
    // As many arguments as it takes, and an output
    ['--aot-program', '--emit-aot-kernels', 'out.blood', 'in.js'], ['--aot-program', '--emit-library', 'out.blood', 'in.js'],
  ]) refuses(dir, ...args);
  // The same command alone is fine, in any order
  assert.equal(start(dir, BIN, '-o', 'out.blood', 'in.js', '--aot-program').status, 0);
  assert.deepEqual(readdirSync(dir).sort(), ['in.js', 'other.js', 'out.blood']);
});

test('it never writes over the script, whatever the output is called, nor over what is no file', (t) => {
  const dir = folder(t, { 'in.js': GOOD });
  linkSync(join(dir, 'in.js'), join(dir, 'hard.blood'));
  symlinkSync('in.js', join(dir, 'soft.blood'));
  mkdirSync(join(dir, 'sub'));
  for (const out of ['in.js', './in.js', 'sub/../in.js', join(dir, 'in.js'), 'hard.blood', 'soft.blood', 'sub', 'missing/out.blood']) {
    refuses(dir, '--aot-program', 'in.js', '-o', out);
  }
  refuses(dir, '--aot-program', 'soft.blood', '-o', 'in.js');
  refuses(dir, '--aot-program', 'missing.js', '-o', 'out.blood');
});
