// node --test conformance/aot/program.test.mjs
//
// `bloodjs --aot-program FILE -o OUT`, as a user has it: what it writes builds, and does what Node does with the
// script. For anything else it says no, runs nothing, and leaves every file as it was. With `--fresh-node` or
// `--fresh-node-timed` it takes more scripts, and the first word of a refusal says what kind it is.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { closeSync, linkSync, mkdirSync, mkdtempSync, openSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import { fixtures, script } from '../fixtures/sources.mjs';
import { copyEngine, findBin, workspace } from './harness.mjs';

const BIN = realpathSync(findBin());
const REQUIRED_NATIVE = [
  'quicksort_ints', 'heap_queue', 'expression_parser',
  'collatz', 'mandelbrot', 'destructure_spread', 'string_build', 'functional_chain', 'nqueens',
  'levenshtein', 'binary_trees', 'tak', 'crc32', 'vm_interpreter', 'spectral_norm', 'exceptions',
  'matmul_nested_arrays', 'fannkuch', 'linked_list', 'closures_compose', 'classes_and_methods', 'sort_records',
  'object_dictionary', 'word_count_map', 'tokenizer', 'generators', 'regex_scan', 'game_of_life',
];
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

/** Does Node accept this script? Nothing of it runs. */
function isScript(src) {
  try {
    new vm.Script(src);
    return true;
  } catch {
    return false;
  }
}

/** A folder that builds what is in `app/main.blood`. */
function project(t) {
  const dir = folder(t, { 'workspace.blood': workspace(['app', 'bloodjs']) });
  for (const d of ['app', 'bloodjs']) mkdirSync(join(dir, d));
  copyEngine(join(dir, 'bloodjs'));
  writeFileSync(join(dir, 'app/package.blood'), 'Package {\n    name: "aot_program"\n    deps: [Dep { name: "bloodjs", caps: [], source: .Path { path: "../bloodjs" } }]\n}\n');
  return dir;
}

/** The program for `script.js` must build. */
function build(dir, src, ...options) {
  assert.deepEqual(start(dir, BIN, '--aot-program', ...options, 'script.js', '-o', 'app/main.blood'), { status: 0, stdout: '', stderr: '' }, src);
  assert.deepEqual(readdirSync(join(dir, 'app')).sort(), ['main.blood', 'package.blood']);
  const built = spawnSync('blood', ['build', 'aot_program.main', '-o', 'program'], { cwd: dir, encoding: 'utf8' });
  assert.equal(built.status, 0, `${built.error ?? ''}${built.stdout}${built.stderr}`);
}

/** The program for `script.js` must build, and do what Node does with the script. Returns what both print. */
function sameAsNode(dir, src, ...options) {
  build(dir, src, ...options);
  const native = start(dir, join(dir, 'program'));
  assert.equal(native.status, 0, src);
  assert.deepEqual(native, start(dir, process.execPath, 'script.js'), src);
  return native.stdout;
}

test('the built program does what Node does with the script', (t) => {
  const dir = project(t);
  // Each replaces the program before it
  for (const [src, prints] of [
    [GOOD, '42\n'],
    ['"use strict"; function neg(x) { return -x } console.log(neg(0))', '-0\n'],
    ['"use strict"; const third = 1 / 3; console.log(third * 1e21)', '333333333333333300000\n'],
    ['"use strict"; function area(w) { const box = { w: +w, h: 3 }; return box.w * box.h } console.log(area(1.5))', '4.5\n'],
    ['"use strict"; const none = 0 / 0; console.log(none)', 'NaN\n'],
  ]) {
    writeFileSync(join(dir, 'script.js'), src);
    assert.equal(sameAsNode(dir, src), prints, src);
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

const parsedSlashes = [
  '"use strict"; var x = ({default: 12}).default / 2 / 3;',
  '"use strict"; var x = function() {} / 2 / 3;',
  '"use strict"; for (const x of /abc/) {}', '"use strict"; for (const x of /[)]/) {}', '"use strict"; for (const x of /`/) {}',
  '"use strict"; var x = {} / 2 / 3, y = ({if: 1}).if / (2) / 3;',
  '"use strict"; var x = (({default: 12}).default / 2) / 3;', '"use strict"; for (const x of /let a; let a;/) {}',
];
const awaitDivision = '"use strict"; var await = 8; var x = await / 2 / (3);';

test('plain AOT: distinguish unsupported scripts from parser limitations and proven syntax errors', (t) => {
  const dir = folder(t, {});
  const unsupported = [...parsedSlashes, awaitDivision, 'var eval = 1;', 'var n = 010;'];
  const unclear = [
    `"use strict"; var x = ${'('.repeat(400)}1${')'.repeat(400)};`, 'function f(x, x) {}',
    'with ({}) {} console.log(1)', '"use strict"; console.log(1) <!-- comment',
  ];
  for (const src of [...unsupported, ...unclear]) {
    assert.ok(isScript(src), src);
    writeFileSync(join(dir, 'in.js'), src);
    for (const older of [false, true]) {
      if (older) writeFileSync(join(dir, 'out.blood'), 'older');
      const err = refuses(dir, '--aot-program', 'in.js', '-o', 'out.blood');
      assert.match(err, unclear.includes(src)
        ? /^bloodjs error: .*cannot tell if this script is valid/
        : /^bloodjs error: JsError\.Compile .*cannot be a standalone program/, src);
      assert.doesNotMatch(err, /JsError\.Syntax|syntax error|AOT_[A-Z]+/i, src);
      if (older) rmSync(join(dir, 'out.blood'));
    }
  }
});

test('plain AOT: proven syntax errors and file errors stay distinct', (t) => {
  const dir = folder(t, { 'out.blood': 'older', 'bytes.js': Buffer.from([0xff]) });
  for (const src of ['"use strict"; console.log(1', 'let a; const a = 2;']) {
    assert.ok(!isScript(src), src);
    writeFileSync(join(dir, 'in.js'), src);
    assert.match(refuses(dir, '--aot-program', 'in.js', '-o', 'out.blood'), /^bloodjs error: .*syntax error/i, src);
  }
  for (const file of ['missing.js', 'bytes.js']) {
    assert.match(refuses(dir, '--aot-program', file, '-o', 'out.blood'), /^bloodjs error: JsError\.Runtime/);
  }
  writeFileSync(join(dir, 'in.js'), GOOD);
  assert.match(refuses(dir, '--aot-program', 'in.js', '-o', 'missing/out.blood'), /^bloodjs error: JsError\.Runtime/);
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

test('deeply nested loops are refused soon, and still run without the option', (t) => {
  for (const [head, tail] of [['for(;;){', 'break;}'], ['do{', '}while(0);']]) {
    const src = `var h={};h.f=function(){${head.repeat(35)}${tail.repeat(35)}return 1};console.log(h.f())`;
    const dir = folder(t, { 'in.js': src });
    refuses(dir, '--aot-program', '--fresh-node', 'in.js', '-o', 'out.blood');
    refuses(dir, '--aot-program', '--fresh-node-timed', 'in.js', '-o', 'out.blood');
    assert.deepEqual(start(dir, BIN, 'in.js'), start(dir, process.execPath, 'in.js'), src);
  }
});

test('no other option goes with it', (t) => {
  const dir = folder(t, { 'in.js': GOOD, 'other.js': GOOD });
  const good = ['--aot-program', 'in.js', '-o', 'out.blood'];
  for (const more of [
    ['--aot'], ['--aot-wide'], ['--prefix', 'x'], ['--emit-aot-kernels', 'k.blood'], ['--emit-library', 'l.blood'],
    ['--max-steps', '5000'], ['--max-mem', '9000000'], ['--deadline-ms', '5000'], ['--unlimited'],
    ['--async'], ['--esm-host'], ['--gc-stress'], ['--jitless'], ['--no-fast-paths'], ['--no-units'], ['--stats'],
    ['--jit-stats'], ['--jit-explain'], ['--jit-fail-guard', '1'], ['--quick'], ['--suite', 'aot'], ['-e', '1'],
    ['--aot-program'], ['--aot-program', '--fresh-node'], ['--fresh-node', '--fresh-node'], ['--fresh-node', '--unlimited'], ['--fresh-node', '--max-steps', '5'],
    ['--fresh-node', '--fresh-node-timed'], ['--fresh-node-timed', '--fresh-node-timed'], ['--aot-program', '--fresh-node-timed'],
    ['--fresh-node-timed', '--unlimited'], ['--fresh-node-timed', '--deadline-ms', '5000'], ['--fresh-node-timed', '--jitless'], ['-o', 'out2.blood'], ['other.js'], ['--unknown'],
  ]) {
    refuses(dir, ...more, ...good);
    refuses(dir, ...good, ...more);
  }
  for (const args of [
    ['--aot-program'], ['--aot-program', 'in.js'], ['--aot-program', '-o', 'out.blood'], ['--aot-program', 'in.js', '-o'],
    ['--aot-program', '--unlimited', '--jitless', 'in.js'], ['--aot-program', '-e', '1', '--jitless'],
    ['--fresh-node', 'in.js'], ['--fresh-node', '-e', '1'], ['--fresh-node', '--aot', 'in.js', '-o', 'out.blood'],
    ['--fresh-node-timed', 'in.js'], ['--fresh-node-timed', '-e', '1'], ['--fresh-node-timed', '--aot', 'in.js', '-o', 'out.blood'],
    ['--aot-program', '--fresh-node-timed', 'in.js'], ['--aot-program', '--fresh-node-timed', '-o', 'out.blood'],
    // As many arguments as it takes, and an output
    ['--aot-program', '--fresh-node-timed', '--emit-aot-kernels', 'out.blood', 'in.js'],
    ['--aot-program', '--fresh-node', '--emit-aot-kernels', 'out.blood', 'in.js'], ['--aot-program', '--jitless', 'in.js', '-o', 'out.blood'],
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

// Written for this test. Only `--fresh-node` takes them
const REGISTRIES = [
  [`var sums = {};
    sums.odd = function () { var n = 0; for (var i = 1; i < 100; i += 2) { n += i } return n };
    sums.never = function () { while (true) {} };
    console.log(sums.odd());`, '2500\n'],
  [`'use strict';
    const say = typeof console !== 'undefined' ? function (x) { console.log(x) } : print;
    const zero = {};
    zero.less = function () { return 0 * -3 };
    console.log(zero.less());`, '-0\n'],
  [`var clock = typeof performance !== 'undefined' && performance.now ? function () { return performance.now() } : Date.now;
    const all = {};
    all.root = function () { var x = 2; for (var i = 0; i < 6; i++) x = (x + 2 / x) / 2; return x / 1e7 };
    console.log(all.root());`, '1.414213562373095e-7\n'],
];

test('--fresh-node: the built program does what Node does with a script of functions in an object', (t) => {
  const dir = project(t);
  for (const [src, prints] of REGISTRIES) {
    writeFileSync(join(dir, 'script.js'), src);
    // Without the option the same script is refused, in the words for people
    assert.match(refuses(dir, '--aot-program', 'script.js', '-o', 'out.blood'), /^bloodjs error: /);
    assert.equal(sameAsNode(dir, src, '--fresh-node'), prints, src);
  }
});

test('--fresh-node: the fixture scripts print what Node prints, or are refused as unsupported', (t) => {
  const names = Object.keys(fixtures.general);
  assert.equal(names.length, 28);
  const dir = project(t);
  const native = [];
  for (const name of names) {
    const src = script(name, false);
    writeFileSync(join(dir, 'script.js'), src);
    if (start(dir, BIN, '--aot-program', '--fresh-node', 'script.js', '-o', 'probe.blood').status === 0) {
      rmSync(join(dir, 'probe.blood'));
      assert.equal(sameAsNode(dir, name, '--fresh-node'), `${fixtures.general[name]}\n`, name);
      native.push(name);
    } else {
      assert.match(refuses(dir, '--aot-program', '--fresh-node', 'script.js', '-o', 'out.blood'), /^AOT_UNSUPPORTED: .+\n$/, name);
    }
  }
  t.diagnostic(`${native.length} of 28 native: ${native.join(', ')}`);
  for (const name of REQUIRED_NATIVE) assert.ok(native.includes(name), name);
});

const tail = 'var r = {}; r.a = function () { return 7 }; console.log(r.a())';
const timedOnly = [`'use strict'; ${tail}; function f() { return new (g())() }`, awaitDivision, `function g(x) {} g(010); ${tail}`];

for (const option of ['--fresh-node', '--fresh-node-timed']) test(`${option}: supported literals and script expressions build and match Node`, (t) => {
  const dir = project(t);
  for (const src of ['console.log("text")', 'console.log("text", 1)', `var n = 010; ${tail}`, ...(option === '--fresh-node-timed' ? timedOnly : [])]) {
    assert.ok(isScript(src), src);
    writeFileSync(join(dir, 'script.js'), src);
    sameAsNode(dir, src, option);
  }
});

for (const option of ['--fresh-node', '--fresh-node-timed']) test(`${option}: the first word on stderr says why there is no program`, (t) => {
  const strict = `'use strict'; ${tail}`;
  const deep = (n) => `'use strict'; var x = ${'('.repeat(n)}1${')'.repeat(n)}; ${tail}`;
  for (const [word, valid, sources] of [
    ['AOT_UNSUPPORTED', true, [
      'console.log({text: 1})', `while (true) {} ${tail}`, `globalThis.x = 1; ${tail}`,
      'var r = {}; r.a = function () { return Math.random() }; console.log(r.a())', '"use strict"; throw "a\\nb"',
      'var \u00fc = missing; console.log(1)', `console.log(1, 2); ${tail}`, `function f() { return f() } f(); ${tail}`, `'use strict'; var x = /[a--b]/v; ${tail}`,
      ...parsedSlashes, `var eval = 1; ${tail}`, `var a = 1; var a = 2; function f() { return new (g())() } ${tail}`,
      ...(option === '--fresh-node' ? [...timedOnly, '', `console.log(1); ${tail}`, `${tail}; console.log(2)`, `console.error(1); ${tail}`] : [
        `var c = console; c.error(1); ${tail}`, `console.error("text"); ${tail}`, `performance.now = 1; ${tail}`, `var n = performance.now; n(); ${tail}`,
        `function f(x) { if (x > 1) throw Error("a"); return x } var Error = 1; f(1); ${tail}`, `process.on("exit", 1); ${tail}`, `function f() { console.log(1) } f(); ${tail}`,
        `function f(x) { if (x > 1) throw new TypeError("a"); return x } f(1); ${tail}`, `try { console.log(1) } catch { console.log(2) }`,
      ]),
    ]],
    // Valid, whatever the parser thinks of them
    ['AOT_UNCLASSIFIED', true, [
      `function f(x, x) {} ${tail}`, `with ({}) {} ${tail}`, `<!-- note )\n${tail}`, `${strict}\n--> note )`, deep(400),
    ]],
    // Wrong, but nothing proves it
    ['AOT_UNCLASSIFIED', false, [
      `function f() { break } ${tail}`, `'use strict'; function f() { break } ${tail}`, `'use strict'; var x = /(/; ${tail}`,
      `'use strict'; var eval = 1; ${tail}`, `'use strict'; var x = 'a\nb'; ${tail}`, `'use strict'; var x = 1 / 2; ${tail} (`,
    ]],
    ['AOT_SYNTAX', false, [
      `${strict} (`, `${tail} (`, `'use strict'; ${tail} }`, `'use strict'; var x = [1, 2); ${tail}`, `'use strict'; var x = \`a\${(1}\`; ${tail}`,
      `'use strict'; ) var x = 1 / 2; ${tail}`, `// ( 1 / 2\n/* ( */ var x = '('; ${tail} )`, `${'('.repeat(3000)} ${tail}`,
      `'use strict'; let a = 1, a = 2; ${tail}`, `let a = 1; const { b: a } = {}; ${tail}`, `'use strict'; class A {} let A; ${tail}`,
      `function f() { { const a = 1; class a {} } } ${tail}`,
    ]],
  ]) {
    for (const src of sources) {
      const short = src.length > 300 ? `${src.slice(0, 60)}...` : src;
      assert.equal(isScript(src), valid, short);
      const dir = folder(t, { 'in.js': src });
      for (const older of [false, true]) {
        if (older) writeFileSync(join(dir, 'out.blood'), 'older');
        const err = refuses(dir, '--aot-program', option, 'in.js', '-o', 'out.blood');
        assert.match(err, new RegExp(`^${word}: [^\\n]+\\n$`), short);
        if (word === 'AOT_UNCLASSIFIED') assert.doesNotMatch(err, /JsError\.Syntax/, short);
      }
    }
  }
  // What is not about the script has none of these words, also if a name looks like one
  const dir = folder(t, { 'in.js': tail, 'AOT_SYNTAX: x.js': tail });
  writeFileSync(join(dir, 'bytes.js'), Buffer.from([0x27, 0xff, 0x27]));
  for (const args of [
    ['missing.js', '-o', 'out.blood'], ['bytes.js', '-o', 'out.blood'], ['in.js', '-o', 'in.js'], ['in.js', '-o', 'missing/out.blood'],
    ['in.js'], ['in.js', '-o', 'out.blood', '--unlimited'], ['AOT_SYNTAX: x.js', '-o', './AOT_SYNTAX: x.js'],
  ]) assert.match(refuses(dir, '--aot-program', option, ...args), /^bloodjs error: /, args.join(' '));
});

for (const option of ['--fresh-node', '--fresh-node-timed']) test(`${option}: whatever one character is missing, AOT_SYNTAX is only said of what Node refuses`, (t) => {
  const slashes = [
    "let a = {default: 6, b: [1, 2]}, d = a.default / 2 / 3;",
    "for (const r of [/[(]/g, /a{2}`/]) { let a = `x${r}y${`${[d]}`}`; { let a = a => (a) } }",
    "class A { a = 1; a = 2; static { let a; } get b() { return this.a / 2 } }",
    "switch (d) { case 1: { const c = 1 } default: { const c = 2 } } // it's (",
    "function f({ a }, [b] = []) { var a, b; if (a) /'/.test(b); return a++ / b } /* ` */",
  ].join('\n');
  const plain = [
    "let a = {default: 6, b: [1, 2]}, aa = `x${`${[a.b[0]]}`}y${a}`;",
    "for (const a of [1]) { const aa = a => (a); { let a = ')', b; } }",
    "class A { a = 1; a = 2; static { let a; } } class AA extends A { get a() { return '}' } }",
    "function f({ a }, [b] = []) { var a, b; try { f() } catch (e) { let a, ab } }",
  ].join('\n');
  const dir = folder(t, {});
  for (const whole of [slashes, plain]) {
    assert.ok(isScript(whole));
    let proven = 0;
    for (let i = -1; i < whole.length; i++) {
      const src = i < 0 ? whole : whole.slice(0, i) + whole.slice(i + 1);
      writeFileSync(join(dir, 'in.js'), src);
      const { stderr } = start(dir, BIN, '--aot-program', option, 'in.js', '-o', 'out.blood');
      if (!stderr.startsWith('AOT_SYNTAX: ')) continue;
      proven++;
      assert.ok(!isScript(src), `without character ${i}: ${stderr}\n${src}`);
    }
    t.diagnostic(`${proven} of ${whole.length} proven wrong`);
    // Each bracket of `plain`, and `aa`, `ab` or `AA` when they lose a letter
    assert.ok(whole === slashes || proven > 30);
  }
});

// Written for this test. Only `--fresh-node-timed` takes them. The number of lines on stderr that are the script's own
// comes last, and before it the message of the Error that ends the script, if one does
const ORDERED = [
  [`var ops = {}, base = 4;
    ops.add = function (a, b) { console.error(a); return a + b + base };
    function twice(x) { return ops.add(x, x) }
    console.log(twice(1));
    console.error(-0);
    console.log(ops.add(twice(2), 0.1));
    console.log(0 / 0);`, '6\n12.1\nNaN\n', null, 4],
  [`'use strict';
    function check(x) { if (x !== x) throw Error('not a number'); return x }
    function each(n) { for (var i = 0; i < n; i++) { if (i % 2 === 0) console.error(check(i)) } }
    each(5);
    console.log(check(-0));`, '-0\n', null, 3],
  [`function check(x) { if (x > 2) { throw Error('more than 2: "x"') } return x }
    console.log(1);
    for_each(5);
    function for_each(n) { for (var i = 0; i < n; i++) console.error(check(i)) }
    console.log(2);`, '1\n', 'more than 2: "x"', 3],
];

test('--fresh-node-timed: the built program writes the same numbers to the same streams, and ends as in Node', (t) => {
  const dir = project(t);
  for (const [src, prints, message, lines] of ORDERED) {
    writeFileSync(join(dir, 'script.js'), src);
    // No other way takes it, and none is tried
    assert.match(refuses(dir, '--aot-program', 'script.js', '-o', 'out.blood'), /^bloodjs error: /);
    assert.match(refuses(dir, '--aot-program', '--fresh-node', 'script.js', '-o', 'out.blood'), /^AOT_UNSUPPORTED: /);
    build(dir, src, '--fresh-node-timed');
    const native = start(dir, join(dir, 'program'));
    const node = start(dir, process.execPath, 'script.js');
    assert.equal(node.stdout, prints, src);
    assert.equal(native.stdout, prints, src);
    assert.equal(node.status, message === null ? 0 : 1, src);
    assert.equal(native.status, node.status, src);
    const numbers = node.stderr.split('\n').slice(0, lines).map((line) => `${line}\n`).join('');
    // Node adds the place and the stack
    if (message === null) assert.equal(node.stderr, numbers, src);
    else assert.ok(node.stderr.includes(`\nError: ${message}\n    at `), node.stderr);
    assert.equal(native.stderr, message === null ? numbers : `${numbers}Error: ${message}\n`, src);
  }
});

/** One line with a time that has passed: a number over 0. */
const isTime = (text) => /^[^\n]+\n$/.test(text) && Number.isFinite(Number(text)) && Number(text) > 0;

test('--fresh-node-timed: time passes in the built program', (t) => {
  const dir = project(t);
  const src = `function wait(ms) { var from = performance.now(), now = from; while (now - from < ms) { if (now < from) throw Error('back'); now = performance.now() } return now - from }
    console.error(wait(30));
    console.log(3);`;
  writeFileSync(join(dir, 'script.js'), src);
  build(dir, src, '--fresh-node-timed');
  for (const command of [[join(dir, 'program')], [process.execPath, 'script.js']]) {
    const from = performance.now();
    const { status, stdout, stderr } = start(dir, ...command);
    const all = performance.now() - from;
    assert.deepEqual({ status, stdout }, { status: 0, stdout: '3\n' });
    // In milliseconds: not less than it waited for, nor more than the process took
    assert.ok(isTime(stderr) && Number(stderr) >= 30 && Number(stderr) <= all, `${stderr} of ${all}`);
  }
});

test('--fresh-node-timed: a program that cannot write to stderr stops there', (t) => {
  const dir = project(t);
  const src = 'console.log(1); console.error(2); console.log(3)';
  writeFileSync(join(dir, 'script.js'), src);
  build(dir, src, '--fresh-node-timed');
  const closed = openSync('/dev/null', 'r');
  t.after(() => closeSync(closed));
  const { status, stdout } = spawnSync(join(dir, 'program'), { encoding: 'utf8', stdio: ['ignore', 'pipe', closed], timeout: 20_000 });
  assert.ok(status > 0, `${status}`);
  assert.equal(stdout, '1\n');
});

test('--fresh-node-timed: what the other compilers take is refused if this one does not take it', (t) => {
  const dir = folder(t, {
    'plain.js': '"use strict"; function f(x) { const p = { a: +x }; return p.a } console.log(f(1))',
    // Their limits on how deep an expression is differ a little, and this is between them
    'fresh.js': `var r = {}; r.a = function () { return ${Array(47).fill('1').join(' + ')} }; console.log(r.a())`,
  });
  assert.equal(start(dir, BIN, '--aot-program', 'plain.js', '-o', 'plain.blood').status, 0);
  assert.equal(start(dir, BIN, '--aot-program', '--fresh-node', 'fresh.js', '-o', 'fresh.blood').status, 0);
  for (const name of ['plain.js', 'fresh.js']) {
    assert.match(refuses(dir, '--aot-program', '--fresh-node-timed', name, '-o', 'out.blood'), /^AOT_UNSUPPORTED: /, name);
  }
});

test('numeric factories: direct calls retain independent state, order and lazy branches', (t) => {
  const dir = project(t);
  const factories = `
    function shift(start,delta){
      var value=start;
      return function(){value+=delta;return value};
    }
    function add(x){return function(y){x+=y;return x}}`;
  const run = `
    var value=11, left=shift(value,2), right=shift(value,-1), plus=add(1);
    var n=left()*100+right()*10+left();
    if (0 && left()) n=-1;
    if (1 || right()) n+=right() ? left() : right();
    {let left=shift(90,4);n+=left();}
    return n+plus(plus(2))*100+plus(3)+left()-right()`;
  const src = `var jobs={};jobs.run=function(){${run}};${factories}console.log(jobs.run())`;
  writeFileSync(join(dir, 'script.js'), src);
  const result = sameAsNode(dir, src, '--fresh-node');
  const timed = `${src};
    jobs.other=function(){var inc=shift(1,3);return inc()+inc()};
    function call(){return jobs.run()}
    var expected=call();
    function repeat(n){for(var i=0;i<n;i++)if(call()!==expected)throw Error("shared state")}
    repeat(6);console.log(jobs.other());console.log(call())`;
  writeFileSync(join(dir, 'script.js'), timed);
  assert.equal(sameAsNode(dir, timed, '--fresh-node-timed'), `${result}11\n${result}`);
});

test('numeric factories: binary64 before bitwise conversion and new environments on loop entry', (t) => {
  const dir = project(t);
  for (const [factory, body] of [
    [`function change(n){var x=n|0;return function(){x=(x*1664525+1013904223)&2147483647;return x}}`,
     `var f=change(73),a=[];for(var i=0;i<17;i++)a.push(f()%100003);
      return a[0]+a[16]*100000+f()`],
    [`function scale(n){return function(){n=(n*134217727-18014398509481984)|0;return n}}`,
     `var f=scale(134217729);return f()`],
    [`function evolve(s){var x=s,y=1;return function(){var old=x;x+=y;y=old;return x}}`,
     `var total=0;for(var i=0;i<5;i++){var next=evolve(i);total=total*10+next()+next()}return total`],
    [`function choose(z){return function(k){if(k)return ++z;return z--}}`,
     `var x=choose(2);var y=choose(x(0));return x(1)*100+y(0)*10+x(0)`],
    [`function advance(x){return function(){return x++}}`,
     `var next=advance(3),g=[];for(var i=0;i<2;i++){g[i]=[];for(var j=0;j<3;j++)g[i][j]=next()}
      return g[0][2]*100+g[1][0]*10+next()`],
    [`function collect(a,b){return function(x,y){a=a*10+x;b=b*10+y;return a*100+b}}`,
     `var i=1,f=collect(i++,i++);return f(i++,i++)`],
    [`function offset(n){var n=n+2;return function(k){var k=k+1;return n+=k}}`,
     `var x=4,f=offset(x);return f(x)*100+f(x)+x`],
  ]) {
    const src = `${factory}var jobs={};jobs.run=function(){${body}};console.log(jobs.run())`;
    writeFileSync(join(dir, 'script.js'), src);
    for (const option of ['--fresh-node', '--fresh-node-timed']) sameAsNode(dir, src, option);
  }
});

test('numeric factories: aliasing and escaped state refuse without output', (t) => {
  const dir = project(t);
  for (const body of ['var g=f;return g()', 'return f', 'f=make(2);return f()', 'return [f][0]()']) {
    const src = `function make(i){return function(){return ++i}}
      var a={};a.run=function(){var f=make(1);${body}};console.log(a.run())`;
    assert.ok(isScript(src));
    writeFileSync(join(dir, 'script.js'), src);
    for (const option of ['--fresh-node', '--fresh-node-timed']) {
      refuses(dir, '--aot-program', option, 'script.js', '-o', 'app/main.blood');
    }
  }
});

test('ASCII scans: unchanged tokenizer matches Node fresh, timed and warm', (t) => {
  const dir = project(t);
  for (const [option, warm] of [['--fresh-node', false], ['--fresh-node-timed', false], ['--fresh-node-timed', true]]) {
    writeFileSync(join(dir, 'script.js'), script('tokenizer', warm));
    build(dir, 'tokenizer', option);
    for (const command of [[join(dir, 'program')], [process.execPath, 'script.js']]) {
      const { status, stdout, stderr } = start(dir, ...command);
      assert.deepEqual({ status, stdout }, { status: 0, stdout: `${fixtures.general.tokenizer}\n` });
      assert.ok(warm ? isTime(stderr) : stderr === '', stderr);
    }
  }
});

test('ASCII scans: dynamic indices, nested exits and ordered side effects match Node', (t) => {
  const dir = project(t);
  for (const body of [
    `var s='A';for(var i=8;i<13;i++)s+=':'+i+'|'+(i+1)+'/'+s.length;
     var p=0,h=0;while(p<s.length)h=(h*131+s.charCodeAt(p++))|0;return h`,
    `var s='a:42,,bb:3,!',i=0,h=0,c;
     while(i<s.length){c=s.charCodeAt(i++);if(c===44)continue;if(c===33)break;
       var start=i-1;while(i<s.length){if(s.charCodeAt(i)===58)break;i++}
       h=h*100+s.slice(start,i++).length;
       while((c=s.charCodeAt(i))>=48&&c<=57){h=h*10+c-48;i++}}
     return h+i`,
    `const s='abc';var i=0,h=0;while((h=s.charCodeAt(i++))===h){}
     if(h===h||i!==4)return -1;return s.charCodeAt(-0.8)+s.charCodeAt(1.9)+s.charCodeAt(0/0)+s.charCodeAt()`,
    `var s='';return s.charCodeAt(0)`,
    `var s='abc';return s.charCodeAt(-1)+s.charCodeAt(1/0)`,
    `var s='abcdef',i=1;return s.slice(i++,i++ + 2).length*10000+s.slice(-3.8,-1).length*1000+
     s.slice(1/0,-1/0).length*100+s.slice(0/0).length*10+s.slice(-1/0,1/0).length+i`,
    `var s='Z',n=2;for(var j=0;j<3;j++)s+=(n++ + j)+'/'+n++ + (n+1);
     var h=0;for(var k=0;k<s.length;k++){if(k===2)continue;if(k>11)break;h=h*2+s.charCodeAt(k)}return h+n`,
    `var s='\\x00Z',p=0,n=0;while(p<s.length){if(s.charCodeAt(p++)===0||s.charCodeAt(p++)===90)n++}
     return p*100+n+s.slice().length`,
    `var a='x',b='yz',p=0,h=0;while(p<2){let a=p++;if(a)continue;h+=b.charCodeAt(a)}return a.charCodeAt(0)+h`,
    `let s='!';const end=15;for(let i=8;i<=end;++i){if(i===10)continue;if(i===14)break;s+=':'+i}
     return s.length*100+s.charCodeAt(s.length-1)`,
    `var s='abc',i=134217729;return ((i*134217727-18014398509481984)|0)+s.slice(1,2).length`,
    `var s=':abc!',i=0,n;while(true){var c=s.charCodeAt(i++);if(c===58)continue;
     if(c===33){n=i;break}}return n+s.slice(1,n-1).length`,
  ]) {
    const src = `var jobs={};jobs.run=function(){${body}};console.log(jobs.run())`;
    writeFileSync(join(dir, 'script.js'), src);
    for (const option of ['--fresh-node', '--fresh-node-timed']) sameAsNode(dir, src, option);
  }
});

test('ASCII scans: valid scripts outside the proof stay on the engine', (t) => {
  const dir = project(t);
  for (const [body, output] of [
    [`var s='a😀b';return s.charCodeAt(1)+s.slice(1,3).length`, '55359'],
    [`var s='a';for(var i=0;i<3;i++)s+='é'+i;return s.charCodeAt(1)`, '233'],
    [`var s='x';while(s.length<6)s+='!';return s.charCodeAt(5)`, '33'],
    [`var s='a',i=0;var n=s.charCodeAt(0,i++);return n+i`, '98'],
    [`var s='abc',f=s.slice;return f.call(s,1).length`, '2'],
  ]) {
    const src = `var jobs={};jobs.run=function(){${body}};console.log(jobs.run())`;
    writeFileSync(join(dir, 'script.js'), src);
    assert.deepEqual(start(dir, process.execPath, 'script.js'), { status: 0, stdout: `${output}\n`, stderr: '' });
    for (const option of ['--fresh-node', '--fresh-node-timed']) {
      assert.match(refuses(dir, '--aot-program', option, 'script.js', '-o', 'app/main.blood'), /^AOT_UNSUPPORTED:/);
    }
  }
});

test('private dictionaries: unchanged object_dictionary matches Node fresh, timed and warm', (t) => {
  const dir = project(t);
  for (const [option, warm] of [['--fresh-node', false], ['--fresh-node-timed', false], ['--fresh-node-timed', true]]) {
    writeFileSync(join(dir, 'script.js'), script('object_dictionary', warm));
    build(dir, 'object_dictionary', option);
    for (const command of [[join(dir, 'program')], [process.execPath, 'script.js']]) {
      const { status, stdout, stderr } = start(dir, ...command);
      assert.deepEqual({ status, stdout }, { status: 0, stdout: `${fixtures.general.object_dictionary}\n` });
      assert.ok(warm ? isTime(stderr) : stderr === '', stderr);
    }
  }
});

test('private dictionaries: key order, updates, lazy defaults and calls match Node', (t) => {
  const dir = project(t);
  for (const body of [
    `var d={},s=0;d['z']=1;d['10']=2;d[2]=3;d['01']=4;d['4294967295']=5;
     d['4294967294']=6;d['z']=7;d[''+(-0)]=8;d['-0']=9;
     for(const k in d)s=s*10+d[k];return s`,
    `var d={},n=count(2);d['x']=0;d['y']=-0;d['z']=0/0;d['a']=9;
     return (d['x']||n())*10000+(d['a']||n())*1000+(d['y']||n())*100+(d['z']||n())*10+(d['absent']||n())`,
    `var d={},n=count(1),s=0;d['a'+n()]=n();d['a'+n()]=(d['a'+n()]||n())+n();
     for(var k in d)s=s*10+d[k];return s*100+n()+(d['a1']||99)`,
    `var d={},n=count(-3),s=0;for(var i=0;i<12;i++){let key='row'+(n()%4);d[key]=(d[key]||-2)+i}
     for(let key in d)s=s*10+d[key];return s`,
    `var d={},s=0;d['p'+(0/0)]=3;d['pNaN']=4;d['p'+(1/0)]=5;d['p'+(-0)]=6;d['p0']=7;
     for(var k in d)s=s*10+d[k];return s`,
    `var d={},n=count(134217729),s=0;d['x'+((n()*134217727-18014398509481984)|0)]=7;
     d['x0']=d['x0']||3;d['y']=d['x0']||(d['skipped']=9);
     for(var q in d)s=s*10+d[q];return s`,
    `var d={},n=count(1);d['a']=2;if(d['a']||n())return (d['b']||n())?n():-1;return 0`,
    `var d={},s=0;d['outer']=(d['inner']=5)+1;
     for(const k in d)s=s*10+d[k];d['inner']=3;for(const k in d)s=s*10+d[k];return s`,
  ]) {
    const src = `function count(x){return function(){return x++}}var jobs={};jobs.run=function(){${body}};console.log(jobs.run())`;
    writeFileSync(join(dir, 'script.js'), src);
    for (const option of ['--fresh-node', '--fresh-node-timed']) sameAsNode(dir, src, option);
  }
});

test('private dictionaries: inherited properties refuse before emitting a program', (t) => {
  const dir = project(t);
  for (const name of Object.getOwnPropertyNames(Object.prototype)) {
    const src = `var jobs={};jobs.run=function(){var d={},k=${JSON.stringify(name)};
      return (d[k]||0)?1:0};console.log(jobs.run())`;
    writeFileSync(join(dir, 'script.js'), src);
    assert.equal(start(dir, process.execPath, 'script.js').stdout, '1\n', name);
    for (const option of ['--fresh-node', '--fresh-node-timed']) {
      assert.match(refuses(dir, '--aot-program', option, 'script.js', '-o', 'app/main.blood'), /^AOT_UNSUPPORTED:/);
    }
  }
});

test('mutable records: unchanged linked_list matches Node once and warm', (t) => {
  const dir = project(t);
  for (const [option, warm] of [['--fresh-node', false], ['--fresh-node-timed', true]]) {
    writeFileSync(join(dir, 'script.js'), script('linked_list', warm));
    build(dir, 'linked_list', option);
    for (const command of [[join(dir, 'program')], [process.execPath, 'script.js']]) {
      const { status, stdout, stderr } = start(dir, ...command);
      assert.deepEqual({ status, stdout }, { status: 0, stdout: `${fixtures.general.linked_list}\n` });
      assert.ok(warm ? isTime(stderr) : stderr === '', stderr);
    }
  }
});

test('mutable records: aliases, identity, numeric updates and rewiring match Node', (t) => {
  const dir = project(t);
  for (const body of [
    `var a={cost:2.5,edge:null}, b=a, c={edge:b,cost:3};
     b.cost+=a.cost; c.edge=b; var saved=c.edge; b=c; b.edge=null;
     var total=0;
     if(saved===a)total+=100;
     if(b!==a)total+=10;
     if(saved){saved.cost++;total+=a.cost;}
     var detached=c.edge;if(detached)total+=1000;
     return total+b.cost`,
    `var first=null;
     for(var j=1;j<6;j++)first={item:j,rest:first};
     var old=first, x=first, y=null;
     while(x!==null){var z=x.rest;x.rest=y;x.item*=2;y=x;x=z;}
     var n=0;
     while(y){n=n*11+y.item;y=y.rest;}
     if(old)n+=old.item;
     return n`,
    `var start={left:null,right:null,num:7}, other={num:4,right:start,left:start};
     var x=other.left,y=other.right;
     if(x){x.num%=4;x.left=other;}
     if(y){y.num+=other.num;var back=y.left;if(back)back.num+=y.num;}
     return start.num*100+other.num`,
  ]) {
    const src = `var jobs={};jobs.run=function(){${body}};console.log(jobs.run())`;
    writeFileSync(join(dir, 'script.js'), src);
    for (const option of ['--fresh-node', '--fresh-node-timed']) sameAsNode(dir, src, option);
  }
});

test('mutable records: repeated calls own their records alongside ASCII helpers', (t) => {
  const dir = project(t);
  const src = `var r={};
    r.text=function(){var s='a-b-c',v=s.split('-').join('');return v.length};
    r.run=function(){var a={x:15,next:null},b=a;b.x%=4;a.next=b;
      var c=b.next;if(c)c.x+=2;return a.x};
    console.log(r.run());console.log(r.text());console.log(r.run())`;
  writeFileSync(join(dir, 'script.js'), src);
  assert.equal(sameAsNode(dir, src, '--fresh-node-timed'), '5\n3\n5\n');
});

test('recursive records: unchanged binary_trees matches Node once and warm', (t) => {
  const dir = project(t);
  for (const [option, warm] of [['--fresh-node', false], ['--fresh-node-timed', true]]) {
    writeFileSync(join(dir, 'script.js'), script('binary_trees', warm));
    build(dir, 'binary_trees', option);
    for (const command of [[join(dir, 'program')], [process.execPath, 'script.js']]) {
      const { status, stdout, stderr } = start(dir, ...command);
      assert.deepEqual({ status, stdout }, { status: 0, stdout: `${fixtures.general.binary_trees}\n` });
      assert.ok(warm ? isTime(stderr) : stderr === '', stderr);
    }
  }
});

test('recursive records: independent shapes, depths and helper graphs match Node', (t) => {
  const dir = project(t);
  for (const body of [
    `function chain(d){return d===0?{next:null}:{next:chain(d-1)}}
     function score(p){return p.next===null?2.5:2*score(p.next)-1}
     return score(chain(4))-score(chain(0))`,
    `function a(n){return n===0?{tail:null}:{tail:b(n-1)}}
     function b(n){return n===0?{tail:null}:{tail:a(n-1)}}
     function size(t){return t.tail===null?1:size(t.tail)+1}
     return size(a(62))+size(b(1))`,
    `function odd(p){return p.blue===null?3:even(p.red)-odd(p.green)}
     function grow(h){return h===0?{red:null,green:null,blue:null}:
       {blue:grow(h-1),red:grow(h-1),green:grow(h-1)}}
     function even(p){return p.red===null?5:2*odd(p.blue)+even(p.green)}
     var v=0;for(var j=2;j<5;j++)v+=j*even(grow(3));return v`,
  ]) {
    const src = `var jobs={};jobs.evalTree=function(){${body}};console.log(jobs.evalTree())`;
    writeFileSync(join(dir, 'script.js'), src);
    sameAsNode(dir, src, '--fresh-node');
  }
});

test('recursive search: unmodified sparse search matches Node once and warm', (t) => {
  const dir = project(t);
  for (const [option, warm] of [['--fresh-node', false], ['--fresh-node-timed', true]]) {
    writeFileSync(join(dir, 'script.js'), script('nqueens', warm));
    build(dir, 'nqueens', option);
    for (const command of [[join(dir, 'program')], [process.execPath, 'script.js']]) {
      const { status, stdout, stderr } = start(dir, ...command);
      assert.deepEqual({ status, stdout }, { status: 0, stdout: `${fixtures.general.nqueens}\n` });
      assert.ok(warm ? isTime(stderr) : stderr === '', stderr);
    }
  }
});

test('recursive search: backtracking, sparse keys and continue steps match Node', (t) => {
  const dir = project(t);
  for (const body of [
    `return visit([],0);
     function visit(used,level){
       if(level>=3)return 1;
       var count=0;
       for(var k=1;k<6;++k){
         if(used[k+10])continue;
         used[k+10]=true;
         count+=k*visit(used,level+1);
         used[k+10]=false;
       }
       return count
     }`,
    `function walk(i,a,b){
       if(i===4)return 1;
       debugger;
       if(a[i])return 100;
       a[i]=b[i+1]=true;
       var x=walk(i+1,a,b);
       a[i]=false;
       if(!b[i+1]||a[i])return 200;
       return x+0.25
     }
     return walk(0,[],[])`,
  ]) {
    const src = `var r={};r.solve=function(){${body}};console.log(r.solve())`;
    writeFileSync(join(dir, 'script.js'), src);
    sameAsNode(dir, src, '--fresh-node');
  }
});

function searchScript(change) {
  return `var r={};r.solve=function(){
    function f(n,a,b){if(n===2)return 1;${change};return f(n+1,a,b)}
    return f(0,[],[])
  };console.log(r.solve())`;
}

test('recursive search: numeric zero and one behave like boolean flags', (t) => {
  const dir = project(t);
  for (const change of ['a[n]=1', 'a[n]=b[n]=0', 'a[n]=1;if(!a[n])return 0', 'a[n]=b[n]=0;if(a[n]||b[n])return 0']) {
    const src = searchScript(change);
    writeFileSync(join(dir, 'script.js'), src);
    for (const option of ['--fresh-node', '--fresh-node-timed']) assert.equal(sameAsNode(dir, src, option), '1\n');
  }
});

test('recursive search: refuse observable holes, aliases, effects and unsafe keys', (t) => {
  for (const change of [
    'var x=a[0]', 'if(a[0]===false)return 1', 'if(a[0]===0)return 1', 'var x=a.length', 'return a',
    'var z=a', 'return f(n+1,a,a)', 'return f(n+1,b,a)', 'return f(n+1,[],b)',
    'a[n]=2', 'a[n]=b[n]=-1', 'return a[n]=true', 'a[n++]=true', 'a[n-1]=true',
    'a[1.5]=true', 'a[n+65535]=true', 'a[0]=true;console.log(1)',
    'for(var i=0;i<4;i++){i++;a[i]=true}', 'for(var i=0;i<4;i++){}a[i]=true',
  ]) {
    const src = searchScript(change);
    assert.ok(isScript(src), change);
    const dir = folder(t, { 'script.js': src });
    for (const option of ['--fresh-node', '--fresh-node-timed']) {
      try {
        assert.match(refuses(dir, '--aot-program', option, 'script.js', '-o', 'out.blood'), /^AOT_UNSUPPORTED: /);
      } catch (cause) {
        throw new Error(`Expected refusal for ${change}`, { cause });
      }
    }
  }
});

test('nested recursion: unchanged one-shot and warm scripts match Node', (t) => {
  const dir = project(t);
  for (const [option, warm] of [['--fresh-node', false], ['--fresh-node-timed', true]]) {
    writeFileSync(join(dir, 'script.js'), script('tak', warm));
    build(dir, 'tak', option);
    for (const command of [[join(dir, 'program')], [process.execPath, 'script.js']]) {
      const { status, stdout, stderr } = start(dir, ...command);
      assert.deepEqual({ status, stdout }, { status: 0, stdout: `${fixtures.general.tak}\n` });
      assert.ok(warm ? isTime(stderr) : stderr === '', stderr);
    }
  }
});

test('nested recursion: lexical captures, independent calls and lazy numeric branches', (t) => {
  const dir = project(t);
  for (const body of [
    `const scale=3; return outer(4)-outer(2);
     function outer(seed){
       function via(seed){return series(seed)}
       function series(n){return n>0?series(n-1)*scale+seed:seed/2}
       return via(5)
     }`,
    `function tree(n,x){return n<=0?x:tree(n-1,x+0.1)-tree(n-1,x/3)}
     return tree(6,1.25)`,
    `function pick(x){return x?pick(x):-0} return pick(0)`,
  ]) {
    const src = `const r={};r.go=function(){${body}};console.log(r.go())`;
    writeFileSync(join(dir, 'script.js'), src);
    sameAsNode(dir, src, '--fresh-node');
  }
});

test('nested recursion: depth failure ends execution once, mutual recursion is refused', (t) => {
  const dir = project(t);
  const src = `var r={}; r.go=function(){function f(n){return n?f(n-1):1}return f(63)};
               console.log(7); console.log(r.go()); console.log(8)`;
  writeFileSync(join(dir, 'script.js'), src);
  build(dir, src, '--fresh-node-timed');
  assert.deepEqual(start(dir, join(dir, 'program')), {
    status: 1, stdout: '7\n', stderr: 'Error: nested call depth exceeded\n',
  });
  writeFileSync(join(dir, 'script.js'), src.replace('f(63)', 'f(62)'));
  assert.equal(sameAsNode(dir, src, '--fresh-node-timed'), '7\n1\n8\n');
  for (const body of [
    'function a(){return b()}function b(){return a()}return 0?a():1',
    'function f(n){return n?f(n-1):x}const x=f(2);return x',
    'function f(n){return n?f(n-1):this.x}return f(2)',
  ]) {
    const tmp = folder(t, { 'script.js': `var r={};r.go=function(){${body}};console.log(r.go())` });
    for (const option of ['--fresh-node', '--fresh-node-timed']) {
      assert.match(refuses(tmp, '--aot-program', option, 'script.js', '-o', 'out.blood'), /^AOT_UNSUPPORTED: /);
    }
  }
});

test('--fresh-node-timed: the fixture scripts, once and warm, give the results of Node or are unsupported', (t) => {
  const names = Object.keys(fixtures.general);
  assert.equal(names.length, 28);
  const dir = project(t);
  for (const warm of [false, true]) {
    const native = [];
    for (const name of names) {
      writeFileSync(join(dir, 'script.js'), script(name, warm));
      if (start(dir, BIN, '--aot-program', '--fresh-node-timed', 'script.js', '-o', 'probe.blood').status !== 0) {
        assert.match(refuses(dir, '--aot-program', '--fresh-node-timed', 'script.js', '-o', 'out.blood'), /^AOT_UNSUPPORTED: .+\n$/, name);
        continue;
      }
      rmSync(join(dir, 'probe.blood'));
      build(dir, name, '--fresh-node-timed');
      for (const command of [[join(dir, 'program')], [process.execPath, 'script.js']]) {
        const { status, stdout, stderr } = start(dir, ...command);
        assert.deepEqual({ status, stdout }, { status: 0, stdout: `${fixtures.general[name]}\n` }, name);
        // A warm script also says how long it took. That differs each time (0 on fast native clocks).
        assert.ok(warm ? (/^[^\n]+\n$/.test(stderr) && Number.isFinite(Number(stderr)) && Number(stderr) >= 0) : stderr === '', `${name}: ${stderr}`);
      }
      native.push(name);
    }
    t.diagnostic(`${warm ? 'warm' : 'once'}: ${native.length} of 28 native: ${native.join(', ')}`);
    for (const name of REQUIRED_NATIVE) assert.ok(native.includes(name), name);
  }
});
