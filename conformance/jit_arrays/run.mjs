// D8=$(bash benchmarks/install-d8.sh) node conformance/jit_arrays/run.mjs ./bloodjs
// CASE_DIR retains the standalone programs and each process's diagnostics.
import assert from 'node:assert/strict';
import {execFileSync, spawnSync} from 'node:child_process';
import {mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';

const bin = resolve(process.argv[2] ?? './bloodjs');
const d8 = process.env.D8 ?? 'd8';
const revision = '3bdf15a6e251c469fea90cc613486b84272785a7';
const readonly = 'length/define-own-prop-length-coercion-order-set.js';
const tests = [
  'length/S15.4.5.1_A1.2_T3.js',
  'length/S15.4.5.1_A1.3_T2.js',
  'length/define-own-prop-length-coercion-order.js',
  readonly,
  'prototype/indexOf/15.4.4.14-9-a-16.js',
  'length/S15.4.5.1_A1.2_T1.js',
];
const pinned = path => execFileSync('curl', ['-fsSL', '--retry', '2',
  `https://raw.githubusercontent.com/tc39/test262/${revision}/${path}`], {encoding:'utf8', timeout:30000});

// Ordinary-array excerpts from VM tests at 6e78951.
const vm = [
  ['args_apply_tests-sparse', `
const sp = [1, , 3];
console.log(String(Math.max.apply(null, sp)));
Array.prototype[1] = 100;
console.log(String(Math.max.apply(null, sp)));
void delete Array.prototype[1];`, 'NaN\n100'],
  ['embedding_tests-regrow', `
const arr = [1, 2, 3, 4];
arr.length = 2;
arr.length = 4;
console.log(arr.length === 4 && arr[1] === 2 && arr[2] === undefined);`, 'true'],
  ['vm_regression_tests-comp', `
const k1 = 'length', a = [1, 2, 3];
a[k1] = { valueOf() { return 1; } };
console.log(a.length);`, '1'],
  ['library_tests-conversions', `
const v = x => ({valueOf() { return x; }});
const a = [1, 2, 3];
a.length = v(2);
console.log(a.length);
try { a.length = {valueOf() { throw new RangeError("mine"); }}; }
catch (e) { console.log(e.name); }
console.log(a.length);`, '2\nRangeError\n2'],
];

// Each target has just one loop. On the last iteration use a sparse receiver
// or switch the index to "length" at the same computed store. A private
// prototype avoids disabling the JIT by changing a built-in prototype.
const variants = [
  ['hole', 'delete a[1];', '', 'undefined BR 3 4 false false undefined true'],
  ['inherited', `delete a[1];
Object.setPrototypeOf(a, {get 1() { order += this === a ? "G" : "!"; return 17; }});`,
    '', '17 BGR 3 4 true false 17 true'],
  ['truncate', '', '1', '1 BR 1 4 false false undefined false'],
  ['regrow', '', '1', '3 BR 3 4 false false undefined false'],
  ['convert', '', `{valueOf() { order += "V"; a[0]++; return {}; },
    toString() { order += "S"; return "1"; }}`, '1 BVSVSR 1 6 false false undefined false'],
  ['throw', '', `{valueOf() { order += "V"; a[0]++;
    if (a[0] === 6) throw new RangeError("mine"); return 1; },
    toString() { order += "!"; return "1"; }}`, 'RangeError:mine BVVC 3 6 true true 3 true'],
];

function fixture(name, setup, rhs) {
  return `let order = "", before = 0, result;
const a = [4,3,8];
${setup}
const change = ${rhs || 'null'};
function arrayTarget(x, n) {
  let sum = 0, key = 1, val = 3, r;
  for (let i = 0; i < n; i++) {
    if (i === n - 1) {
      before = sum;
      order += "B";
      x = a;
      ${rhs ? 'key = "length"; val = change;' : ''}
    }
    ${rhs ? 'x[key] = val;' : ''}
    ${name === 'regrow' ? 'if (i === n - 1) x.length = 3;' : ''}
    r = ${rhs ? 'x.length' : 'x[key]'};
    if (i < n - 1) sum += r;
  }
  return r;
}
try {
  result = String(arrayTarget([4,3,8], 200000));
  order += "R";
} catch (e) {
  result = e.constructor.name + ":" + e.message;
  order += "C";
}
const state = [before, result, order, a.length, a[0], 1 in a, Object.hasOwn(a,1),
  String(a[1]), Object.hasOwn(a,2)].join(" ");
Object.defineProperty(a, "1", {value:71});
console.log(state + " " + a.length + " " + a[1]);`;
}

const dir = process.env.CASE_DIR ?? mkdtempSync(join(tmpdir(), 'jit-arrays-'));
mkdirSync(dir, {recursive:true});
let entered = 0, entries = 0, guards = 0, other = 0, mismatches = 0;
const shared = [];
function compare(name, body, expected, hot = false, known) {
  const file = join(dir, name + '.js');
  writeFileSync(file, `"use strict";\n${body}\n`);
  let affected = 0;
  function run(label, cmd, args) {
    const p = spawnSync(cmd, [...args, file], {encoding:'utf8', timeout:10000});
    if (p.error) throw p.error;
    writeFileSync(`${file}.${label}.log`, p.stdout + p.stderr);
    if (label !== 'd8' && known?.(p)) {
      affected++;
    } else if (p.status !== 0 || p.stdout !== expected + '\n') {
      mismatches++;
      console.error(name, label, p.signal ?? p.status, {expected, actual:p.stdout}, p.stderr.slice(0,300));
    }
    return p.stderr;
  }
  run('d8', d8, []);
  assert.match(run('jitless', bin, ['--jitless', '--jit-stats']), /hits 0 .* units 0 entries 0/);
  run('default', bin, ['--jit-stats']);
  // Finite step budgets disable whole-function compilation. Only these fixed,
  // bounded inputs get the explicit opt-in, with a separate default run above.
  const trace = run('jit', bin, ['--unlimited', '--jit-explain', '--jit-stats']);
  const total = Number(trace.match(/^jit attempted .* units \d+ entries (\d+)$/m)?.[1]);
  assert(Number.isSafeInteger(total), trace);
  if (affected) {
    assert.equal(affected, 3, `${name}: the three BloodJS modes disagree`);
    shared.push(name);
  }
  if (!hot) return console.log(name, {controlEntries:total, sharedMismatch:affected > 0});
  const summary = trace.match(/^jit-explain: .* units (\d+), entries (\d+), exits (\d+)$/m);
  assert.equal(Number(summary?.[2]), total, trace);
  // A site can include a rejected entry followed by recompilation. Require
  // all compiled units to belong to the target before using driver totals.
  const target = trace.split(/\n\n/).find(s => /^\d+\. .* in a loop of arrayTarget, line /m.test(s));
  const count = Number(target?.match(/machine code \S+ in (\d+) entries/)?.[1] ?? 0);
  const compiled = [...(target ?? '').matchAll(/compiled (\d+) times, entered/g)]
    .reduce((sum, m) => sum + Number(m[1]), 0);
  if (total) assert(compiled === Number(summary[1]) && count >= total, trace);
  if (total) entered++;
  entries += total;
  let observed = 0;
  for (const [, n, reason] of (target ?? '').matchAll(/left (\d+)x, (.+?);/g)) {
    observed += Number(n);
    console.log(name, n, reason);
    if (total && /^a guess was wrong at (read|write) of an element .* in arrayTarget, line /.test(reason)) guards += Number(n);
    else other += Number(n);
  }
  assert.equal(observed, Number(summary[3]), trace);
  console.log(name, expected, {entries:total});
}

try {
  assert.equal(process.version, 'v26.15.1');
  assert.equal(execFileSync(d8, ['-e', 'print(version())'], {encoding:'utf8'}).trim(), '15.8.62');
  console.log(process.version, 'd8 15.8.62', revision);
  for (const [name, setup, rhs, expected] of variants) {
    const length = ['truncate', 'convert'].includes(name) ? 2 : 3;
    compare(name, fixture(name, setup, rhs), `599997 ${expected} ${length} 71`, true);
  }
  for (const args of vm) compare(...args);
  // BONA-729: Reflect.set throws instead of returning false after coercion
  // makes length read-only. Report the shared VM difference separately only
  // when all three modes reproduce it. A fixed VM also passes this replay.
  compare('readonly-reduced', readFileSync(new URL('./readonly.js', import.meta.url), 'utf8'),
    'number number false 3 3', false, p => p.status === 0 && p.stdout === 'number number TypeError 3 3\n');
  const harness = ['sta.js', 'assert.js', 'compareArray.js'].map(f => pinned('harness/' + f)).join('\n');
  for (const path of tests) {
    const src = pinned('test/built-ins/Array/' + path);
    const known = path === readonly ? p => p.status === 1 && p.stdout === '' &&
      p.stderr.includes("JsError.TypeErr { msg: TypeError: Cannot assign to read only property 'length'") : undefined;
    compare(path.slice(0,-3).replaceAll('/', '-'), `${harness}\n${src}\nconsole.log("pass");`, 'pass', false, known);
  }
  console.log({test262:tests.length, vm:vm.length, reductions:1, variants:variants.length, entered,
    coldVariants:variants.length-entered, entries, guards, other, shared, unexpectedMismatches:mismatches});
  assert(shared.length === 0 || shared.length === 2, 'BONA-729: reduction and pinned test disagree');
  assert.equal(mismatches, 0);
  assert(entered >= 2 && guards >= 1, 'need two hot targets and an array guard exit');
} finally {
  if (!process.env.CASE_DIR) rmSync(dir, {recursive:true, force:true});
}
