// D8=$(bash benchmarks/install-d8.sh) node conformance/jit_properties.mjs ./bloodjs
// Node only drives the processes. Set CASE_DIR to retain the identical scripts and diagnostics.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const bin = resolve(process.argv[2] ?? './bloodjs');
const d8 = process.env.D8 ?? 'd8';
const revision = '3bdf15a6e251c469fea90cc613486b84272785a7'; // conformance/test262.mjs
const tests = [
  'language/expressions/delete/11.4.1-4-a-3-s.js',
  'language/expressions/property-accessors/S8.12.3_A3.js',
  'built-ins/Reflect/get/return-value.js',
  'built-ins/Reflect/get/return-abrupt-from-result.js',
  'built-ins/Reflect/get/return-value-from-receiver.js',
  'built-ins/Object/setPrototypeOf/success.js',
];
const pinned = path => execFileSync('curl', ['-fsSL', '--retry', '2',
  `https://raw.githubusercontent.com/tc39/test262/${revision}/${path}`], { encoding: 'utf8', timeout: 30000 });

// VM controls: pic2.js and the shadow/delete/replace sequence of proto_ic3.js
// in tests/pic_tests.blood. The latter starts with the state after proto_ic2.js.
const vmCases = [
  ['pic2', `
function readX(o) { return o.x; }
function writeX(o, v) { o.x = v; }
const list = [{ x: 1 }, { a: 0, x: 2 }];
let s = 0;
for (let i = 0; i < 20; i++) {
  const o = list[i & 1];
  writeX(o, o.x + 1);
  s += readX(o);
}
console.log(s);`, '140'],
  ['proto_ic3', `
class Base {}
Base.prototype.bias = 20;
class Entity extends Base {}
const getBias = e => e.bias, e1 = new Entity(), e2 = new Entity();
const out = [];
Entity.prototype.bias = 100;
out.push(getBias(e1));
delete Entity.prototype.bias;
out.push(getBias(e1));
e1.bias = 777;
out.push(getBias(e1), getBias(e2));
Object.setPrototypeOf(e2, { bias: 42 });
out.push(getBias(e2));
console.log(out.join(","));`, '100,20,777,20,42'],
];

// Standalone variants of tests/pic_tests.blood ("pic: 1, 2, 3, and 4 shape
// polymorphic reads and writes", "proto_epoch: invalidates prototype property
// mutation, deletion, freeze, and setPrototypeOf") and tests/loop_calls_tests.blood
// ("loop: getters read two at a time, through a chain and with super").
// The final trip changes the same object or switches to a different receiver.
// Switching lets the property guard itself fail without first exiting on delete.
const variants = [
  ['delete', 'const obj = {x:3};', 'removed = delete o.x;', 'undefined 0 - BR false true'],
  ['shape', 'const obj = {x:3}, other = {pad:99, x:17};', 'o = other;', '17 0 - BR true -'],
  ['prototype', 'const obj = Object.create({x:3});', 'Object.setPrototypeOf(o, {x:55});', '55 0 - BR false -'],
  ['inherited', 'const obj = {x:3}, other = Object.create({get x(){ note(this); return 14; }});',
    'o = other;', '14 1 true BGR false -'],
  ['throwing', 'const obj = {x:3}, other = {get x(){ note(this); throw new RangeError("stop"); }};',
    'o = other;', 'RangeError:stop 1 true BGC true -'],
  ['receiver', 'const obj = {x:3}, other = Object.create(Object.create({get x(){ note(this); return this; }}));',
    'o = other;', 'self 1 true BGR false -'],
];

function fixture(setup, change) {
  return `"use strict";
let calls = 0, identity = "-", order = "", before = 0, removed = "-", last, result;
${setup}
function note(receiver) {
  calls++;
  identity = receiver === last;
  order += "G";
}
function readX(o, n) {
  let sum = 0, value;
  for (let i = 0; i < n; i++) {
    if (i === n - 1) {
      before = sum;
      ${change}
      last = o;
      order += "B";
    }
    value = o.x;
    if (i < n - 1) sum += value;
  }
  return value;
}
try {
  const value = readX(obj, 200000);
  result = value === last ? "self" : typeof value === "string" ? JSON.stringify(value) : String(value);
  order += "R";
} catch (e) {
  result = e.constructor.name + ":" + e.message;
  order += "C";
}
const own = Object.hasOwn(last, "x");
Object.defineProperty(last, "x", {value:71});
console.log([before, result, calls, identity, order, own, removed, last.x].join(" "));
`;
}

const dir = process.env.CASE_DIR ?? mkdtempSync(join(tmpdir(), 'jit-properties-'));
mkdirSync(dir, {recursive:true});
let mismatches = 0, entered = 0, entries = 0, exits = 0, getterExits = 0, otherExits = 0;
function compare(name, source, expected, hot) {
  const file = join(dir, name + '.js');
  writeFileSync(file, source);
  function run(label, cmd, args) {
    const p = spawnSync(cmd, [...args, file], {encoding:'utf8', timeout:10000});
    if (p.error) throw p.error;
    writeFileSync(`${file}.${label}.log`, p.stdout + p.stderr);
    if (p.status !== 0 || p.stdout !== expected + '\n') {
      mismatches++;
      console.error(name, label, p.signal ?? p.status, {expected, actual:p.stdout}, p.stderr);
    }
    return p.stderr;
  }
  run('d8', d8, []);
  const vm = run('jitless', bin, ['--jitless', '--jit-stats']);
  assert.match(vm, /hits 0 .* units 0 entries 0/);
  run('default', bin, ['--jit-stats']);
  // The CLI step limit prevents whole-function compilation. The only inputs
  // here are the fixed, bounded examples above and six pinned strict scripts.
  const trace = run('jit', bin, ['--unlimited', '--jit-explain', '--jit-stats']);
  const total = Number(trace.match(/^jit attempted .* units \d+ entries (\d+)$/m)?.[1]);
  assert(Number.isSafeInteger(total), trace);
  if (!hot) return console.log(name, expected, {controlEntries:total});
  const target = trace.split(/\n\n/).find(s => /^\d+\. .* in a loop of readX, line /m.test(s));
  const count = Number(target?.match(/machine code \S+ in (\d+) entries/)?.[1] ?? 0);
  let guards = 0;
  for (const [, n, reason] of (target ?? '').matchAll(/left (\d+)x, (.+?);/g)) {
    if (/^(a guess was wrong|a shape was not in the table) at read of \.x .* in readX, line /.test(reason)) {
      guards += Number(n);
    } else {
      otherExits += Number(n);
    }
    console.log(name, n, reason);
  }
  // The hot loop is the only eligible entry. A site can count a failed
  // pre-entry misfit, so bound its count by actual unit entries.
  const hits = Math.min(total, count);
  if (hits > 0) {
    entered++;
    entries += hits;
    exits += guards;
    if (['inherited', 'throwing', 'receiver'].includes(name)) getterExits += guards;
  }
  console.log(name, expected, {entries:hits, propertyExits:guards});
}

try {
  assert.equal(execFileSync(d8, ['-e', 'print(version())'], {encoding:'utf8'}).trim(), '15.8.62');
  console.log(process.version, 'd8 15.8.62', revision);
  const harness = ['sta.js', 'assert.js'].map(f => pinned('harness/' + f)).join('\n');
  for (const path of tests) {
    const source = `"use strict";\n${harness}\n${pinned('test/' + path)}\nconsole.log("pass");\n`;
    compare(path.slice(0, -3).replaceAll('/', '-'), source, 'pass', false);
  }
  for (const [name, source, expected] of vmCases) {
    compare(name, `"use strict";\n${source}\n`, expected, false);
  }
  for (const [name, setup, change, expected] of variants) {
    compare(name, fixture(setup, change), `599997 ${expected} 71`, true);
  }
  console.log({test262:tests.length, vm:vmCases.length, variants:variants.length, entered,
    coldVariants:variants.length-entered, entries, propertyExits:exits, getterExits, otherExits, mismatches});
  assert.equal(mismatches, 0);
  assert(entered >= 2 && getterExits >= 1, 'need two hot targets and a property guard exit to a getter');
} finally {
  if (!process.env.CASE_DIR) rmSync(dir, {recursive:true, force:true});
}
