// node conformance/typed_length.mjs ./bloodjs "$(bash benchmarks/install-d8.sh)" .cache/test262
// Use only these bounded fixtures with --unlimited (whole-function compilation).
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import arrays from './suites/06_arrays_typedarrays.js';
import deep from './suites/15_arrays_typed_deep.js';

const [, , bin, d8, root] = process.argv;
assert.equal(process.version, 'v26.15.1');
assert.equal(spawnSync(d8, ['-e', 'print(version())'], { encoding: 'utf8', timeout: 15000 }).stdout.trim(), '15.8.62');
// Test262 3bdf15a6e251c469fea90cc613486b84272785a7. Verify the entire input before running it.
const harness = ['sta', 'assert', 'testTypedArray'].map(n => readFileSync(join(root, `harness/${n}.js`), 'utf8'));
const paths = ['length/return-length', 'join/get-length-uses-internal-arraylength'];
const tests = paths.map(file => readFileSync(join(root, `test/built-ins/TypedArray/prototype/${file}.js`), 'utf8'));
assert.equal(createHash('sha256').update([...harness, ...tests].join('')).digest('hex'),
  '09bc3fa4d2054835bbf2d19216251c95de75dbdfe30e1528817336b6dc0cae09');
const dir = mkdtempSync(join(tmpdir(), 'typed-length-'));
const flags = ['--unlimited', '--jit-stats', '--jit-explain'];
let wrong = 0, missing = 0, comparisons = 0, entered = 0, left = 0, forced = 0;
function replay(name, source, hot = false) {
  const path = join(dir, `${name}.js`);
  writeFileSync(path, `"use strict";\n${source}\n`);
  function run(cmd, ...args) {
    const r = spawnSync(cmd, [...args, path], { encoding: 'utf8', timeout: 15000 });
    assert.equal(r.status, 0, `${name} ${r.error ?? r.signal}\n${r.stdout}\n${r.stderr}`);
    return r;
  }
  const want = run(d8).stdout;
  console.log(name, want.trim());
  // The out-of-range guard makes compilation synchronous without forcing an exit.
  for (const args of [['--jitless'], ['--unlimited', '--jitless'], flags,
    ...(hot ? [[...flags, '--jit-fail-guard', '2000000000'], [...flags, '--jit-fail-guard', '0:3']] : [])]) {
    const { stdout, stderr } = run(bin, ...args);
    const same = stdout === want;
    comparisons++;
    if (!same) wrong++;
    console.log(' ', args.join(' '), same ? 'ok' : `WRONG ${stdout.trim()}`);
    if (hot && args.includes('--jit-explain')) {
      const target = stderr.split('\n\n').filter(s => /^\d+\. .* in (?:a loop of )?target, line/.test(s));
      const siteEntries = target.reduce((n, s) => n + Number(/machine code .*? in (\d+) entries/.exec(s)?.[1] ?? 0), 0);
      const actual = Number(stderr.match(/^jit attempted .* units \d+ entries (\d+)$/m)?.[1] ?? 0);
      const entries = Math.min(siteEntries, actual);
      const exits = [...stderr.matchAll(/left (\d+)x, .*read of \.length .* in target, line/g)]
        .reduce((n, m) => n + Number(m[1]), 0);
      const hits = Number(stderr.match(/jit-fail-guard: guards \d+ forced (\d+)/)?.[1] ?? 0);
      console.log(`  target entries ${entries}, length exits ${exits}, forced ${hits}`);
      entered += entries;
      left += exits;
      forced += hits;
      if (!entries || (args.includes('0:3') && (!hits || !exits)) ||
          (args.includes('2000000000') && (hits || (name !== 'control' && !exits)))) missing++;
    }
  }
}
try {
  for (const [name, change] of Object.entries({
    control: '',
    own: 'Object.defineProperty(a, "length", {configurable:true, value:1});',
    getter: `Object.defineProperty(a, "length", {configurable:true, get() {
      trace += this[0]; return ++this[0];
    }});`,
    throwing: `Object.defineProperty(a, "length", {configurable:true, get() {
      trace += this[0]; if (++this[0] === 2) throw new RangeError(); return 1;
    }});`,
  })) {
    replay(name, `
      function target(a,n) {
        let s=0;
        for (let i=0; i<n; i++) s += a.length;
        return s;
      }
      const a = new Uint8Array(4);
      // Leave time for background compilation without adding another hot loop.
      ${'if (target(a,2048) !== 8192) throw Error();\n'.repeat(256)}
      let trace = "", result;
      ${change}
      try { result = target(a,4); } catch (e) { result = e.name; }
      const before = Object.hasOwn(a,"length");
      delete a.length;
      console.log(JSON.stringify([result,trace,a[0],before,target(a,4)]));
    `, true);
  }
  // Check both cache orders. Keep these and the suite fixtures out of the hot counts.
  for (const order of ['a,b', 'b,a']) {
    replay(`null-proto-${order}`, `
      const a = new Uint8Array(4), b = new Uint8Array(4);
      a.extra = b.extra = 1;
      Object.setPrototypeOf(b, null);
      function read(x) { return x.length; }
      function pair(x,y) { console.log(String(read(x)), String(read(y))); }
      pair(${order});
    `);
  }
  for (const vm of [arrays.tests.find(t => t.name === 'typedarray_length_ctor_read_write'),
                    deep.tests.find(t => t.name === 'typed_array_statics_and_length_in')]) {
    replay(vm.name, `console.log(JSON.stringify((function(){${vm.code}})()));`);
  }
  for (const [i, file] of paths.entries()) {
    replay(file.replace('/', '-'), [...harness, tests[i], 'console.log("pass");'].join('\n'));
  }
  console.log({ comparisons, wrong, entered, left, forced, missing });
  if (wrong || missing) process.exitCode = 1;
} finally {
  rmSync(dir, { recursive: true, force: true });
}
