// node conformance/deep.mjs [--bin PATH | --jit PATH] [--stack KB] [--only NAME,NAME]
//
// How long and how deep a program may be. Long chains (`a.b().c()...`, `a + b + ...`, `else if`) must work at any
// length. What nests has a limit: this looks for the deepest program of each kind that is accepted, which must be at
// least as deep as listed here. Everything runs with a native stack of 512 KB, like a secondary thread of macOS: neither
// the deepest accepted program nor one that is refused may overflow it. `--bin` is `bloodjs`, which runs programs and
// compiles modules with `--aot`; `--jit` is `bloodjs-jit`.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const arg = (name, dflt) => {
  const i = process.argv.indexOf(`--${name}`);
  return i < 0 ? dflt : process.argv[i + 1];
};
const bin = arg('bin', './bloodjs');
const jit = arg('jit', '');
const stack = Number(arg('stack', 512));
const only = arg('only', '').split(',').filter(Boolean);
const LONG = 20_000;
const rep = (n, g) => Array.from({ length: n }, (_, i) => g(i)).join('');

const chains = {
  calls: n => `const s = new Set(); const r = s${rep(n, i => `.add(${i})`)}; r.size`,
  thens: n => `Promise.resolve(1)${rep(n, i => `.then(x => x + ${i})`)}; 1`,
  members: n => `const o = {}; o.a = o; o${'.a'.repeat(n)} === o`,
  indexes: n => `const o = []; o[0] = o; o${'[0]'.repeat(n)} === o`,
  optional: n => `const o = {}; o.a = o; o?.a${'.a'.repeat(n)} === o`,
  optional2: n => `const o = {}; o.a = o; o${'?.a'.repeat(n)} === o`,
  comma: n => `function o() {}; o.prototype.a = 1${rep(n, i => `, o.prototype.m${i} = function () { return ${i}; }`)}; 1`,
  commaval: n => `let a = 0; const r = (a++${', a++'.repeat(n)}); r`,
  text: n => `const a = 'x'; const r = ''${rep(n, i => ` + 'abc' + a`)}; r.length`,
  sum: n => `let a = 1; const r = a${' + a * 2'.repeat(n)}; r`,
  consts: n => `const r = 1${' + 1'.repeat(n)}; r`,
  and: n => `let a = 1; const r = a${' && a'.repeat(n)}; r`,
  or: n => `let a = 0; if (a${' || a'.repeat(n)}) a = 5; a`,
  nullish: n => `let a = null; const r = a${' ?? a'.repeat(n)}; r === null`,
  cond: n => `let a = 7; const r = ${rep(n, i => `a === ${i} ? ${i} : `)}-1; r`,
  condeff: n => `let a = 7; ${rep(n, i => `a === ${i} ? a++ : `)}a--; a`,
  elseif: n => `let a = -1; ${rep(n, i => `if (a === ${i}) a = 5; else `)}a = 9; a`,
  tagged: n => `const t = () => t; t${'`a`'.repeat(n)}; 1`,
};

// The least depth to accept, and the program
const nested = {
  jsonObject: [300, n => `JSON.parse('{"x":'.repeat(${n}) + '0' + '}'.repeat(${n}))`],
  jsonArray: [300, n => `JSON.parse('['.repeat(${n}) + '-1.25e3' + ']'.repeat(${n}))`],
  jsonReviver: [180, n => `JSON.parse('['.repeat(${n}) + '1' + ']'.repeat(${n}), (k,v,c) => c.source || v)`],
  jsonReentry: [8, n => `let left = ${n};
    function revive(k,v,c) { return --left > 0 ? JSON.parse(c.source, revive) : v; }
    JSON.parse('1.0', revive)`],
  assign: [125, n => `let a; ${'a = '.repeat(n)}1; a`],
  parens: [62, n => `${'('.repeat(n)}1${')'.repeat(n)}`],
  sumright: [41, n => `let a = 1; ${'a + ('.repeat(n)}1${')'.repeat(n)}`],
  unary: [125, n => `let a = 1; ${'!'.repeat(n)}a`],
  arrays: [62, n => `${'['.repeat(n)}1${']'.repeat(n)}; 1`],
  objects: [62, n => `const o = ${'{a:'.repeat(n)}1${'}'.repeat(n)}; 1`],
  args: [62, n => `const f = x => x; ${'f('.repeat(n)}1${')'.repeat(n)}`],
  methods: [62, n => `const o = { f: x => x }; ${'o.f('.repeat(n)}1${')'.repeat(n)}`],
  news: [62, n => `class A {}; ${'new A('.repeat(n)}1${')'.repeat(n)}; 1`],
  indexin: [62, n => `const o = [0]; ${'o['.repeat(n)}0${']'.repeat(n)}`],
  functions: [63, n => `${rep(n, i => `function f${i}() { `)}return 1; ${'} '.repeat(n)}; 1`],
  fnexprs: [41, n => `const r = ${'function () { return '.repeat(n)}1${' }'.repeat(n)}; 1`],
  arrows: [63, n => `const r = ${rep(n, i => `a${i} => `)}1; 1`],
  callbacks: [31, n => `const f = g => g(); ${'f(() => { '.repeat(n)}1${' })'.repeat(n)}; 1`],
  iifes: [25, n => `${'(function () { '.repeat(n)}1${' })()'.repeat(n)}; 1`],
  fors: [62, n => `let k = 0; ${rep(n, i => `for (let i${i} = 0; i${i} < 1; i${i}++) { `)}k++;${' }'.repeat(n)} k`],
  forofs: [62, n => `let k = 0; ${rep(n, i => `for (const i${i} of [1]) { `)}k++;${' }'.repeat(n)} k`],
  whiles: [62, n => `let k = 0; ${'while (k < 1) { '.repeat(n)}k++;${' }'.repeat(n)} k`],
  ifs: [62, n => `let k = 1; ${'if (k) { '.repeat(n)}k++;${' }'.repeat(n)} k`],
  blocks: [125, n => `let k = 1; ${'{ '.repeat(n)}k++;${' }'.repeat(n)} k`],
  tries: [124, n => `let k = 1; ${'try { '.repeat(n)}k++;${' } catch (e) { k = 0; }'.repeat(n)} k`],
  finallys: [125, n => `let k = 1; ${'try { '.repeat(n)}k++;${' } finally { k++; }'.repeat(n)} k`],
  switches: [124, n => `let k = 1; ${'switch (1) { case 1: '.repeat(n)}k++;${' }'.repeat(n)} k`],
  labels: [62, n => `let k = 1; ${rep(n, i => `l${i}: { `)}k++;${' }'.repeat(n)} k`],
  classes: [63, n => `${rep(n, i => `class A${i} { m() { `)}return 1;${' } }'.repeat(n)}; 1`],
  classexprs: [50, n => `const r = ${'class { static x = '.repeat(n)}1${' }'.repeat(n)}; 1`],
  templates: [62, n => `${'`${'.repeat(n)}1${'}`'.repeat(n)}`],
  patterns: [62, n => `const ${'['.repeat(n)}a${']'.repeat(n)} = ${'['.repeat(n)}1${']'.repeat(n)}; a`],
  objpatterns: [125, n => `const f = (${'{a:'.repeat(n)}b${'}'.repeat(n)}) => b; 1`],
  assignpatterns: [61, n => `let a; (${'['.repeat(n)}a${']'.repeat(n)} = ${'['.repeat(n)}1${']'.repeat(n)}); a`],
  spreads: [61, n => `${'[...'.repeat(n)}[1]${']'.repeat(n)}; 1`],
  computed: [62, n => `const o = ${'{[1]:'.repeat(n)}1${'}'.repeat(n)}; 1`],
  incond: [41, n => `let a = 1; ${'(a ? '.repeat(n)}1${' : 2)'.repeat(n)}`],
  compare: [31, n => `let a = 1; if (${'!(a && '.repeat(n)}a${')'.repeat(n)}) a = 2; 1`],
  opassign: [124, n => `const o = { a: 1 }; ${'o.a += '.repeat(n)}1; 1`],
  idxassign: [124, n => `const o = [1]; ${'o[0] = '.repeat(n)}1; 1`],
  generators: [63, n => `${rep(n, i => `function* g${i}() { `)}yield 1; ${'} '.repeat(n)}; 1`],
  awaits: [125, n => `${'await '.repeat(n)}1; 1`],
  regex: [255, n => `/${'('.repeat(n)}a${')'.repeat(n)}/.test('a')`],
};

// The same for game modules, which `--aot` and the JIT compile: the body of a system
const kernels = {
  sum: [197, n => `a = a${' + b'.repeat(n)}`],
  parens: [77, n => `a = ${'('.repeat(n)}a${')'.repeat(n)}`],
  right: [56, n => `a = ${'a + ('.repeat(n)}1${')'.repeat(n)}`],
  neg: [100, n => `a = ${'- '.repeat(n)}a`],
  math: [64, n => `a = ${'Math.sqrt('.repeat(n)}a${')'.repeat(n)}`],
  and: [100, n => `if (a > 0${' && a > 0'.repeat(n)}) a = 1`],
  or: [100, n => `if (a > 0${' || a > 0'.repeat(n)}) a = 1`],
  value: [60, n => `a = ${'a || ('.repeat(n)}1${')'.repeat(n)}`],
  cond: [40, n => `a = ${rep(n, i => `a === ${i} ? ${i} : `)}1`],
  condleft: [40, n => `a = ${'(a > 1 ? '.repeat(n)}1${' : 2)'.repeat(n)}`],
  elseif: [100, n => `${rep(n, i => `if (a === ${i}) a = 5; else `)}a = 9`],
  ifs: [44, n => `${'if (a > 0) { '.repeat(n)}a = 1; ${'} '.repeat(n)}`],
  blocks: [97, n => `${'{ '.repeat(n)}a = 1; ${'} '.repeat(n)}`],
  fors: [28, n => `${rep(n, i => `for (let i${i} = 0; i${i} < 1; i${i}++) { `)}a += 1; ${'} '.repeat(n)}`],
  whiles: [48, n => `${'while (a > 1) { '.repeat(n)}a -= 1; ${'} '.repeat(n)}`],
  switches: [25, n => `${'switch (b) { case 1: '.repeat(n)}a = 1; ${'} '.repeat(n)}`],
  comma: [197, n => `a = 1${', b = 2'.repeat(n)}`],
  effects: [60, n => `a = ${'(b = 1) + ('.repeat(n)}1${')'.repeat(n)}`],
  assign: [65, n => `${'a = '.repeat(n)}1`],
  elem: [77, n => `a = ${'t['.repeat(n)}0${']'.repeat(n)}`],
  not: [46, n => `if (${'!('.repeat(n)}a > 1${')'.repeat(n)}) a = 2`],
  loopsum: [100, n => `for (let i = 0; i < t.length; i++) t[i] = t[i]${' + t[i]'.repeat(n)}`],
  loopmath: [30, n => `for (let i = 0; i < t.length; i++) t[i] = ${'Math.sqrt(1 + '.repeat(n)}t[i]${')'.repeat(n)}`],
  loopcond: [30, n => `for (let i = 0; i < t.length; i++) t[i] = ${'(t[i] > 1 ? '.repeat(n)}t[i]${' : 2)'.repeat(n)}`],
  loopifs: [30, n => `for (let i = 0; i < t.length; i++) { ${'if (t[i] > 0.5) { '.repeat(n)}t[i] = t[i] * 0.5; ${'} '.repeat(n)} }`],
};
// A function each: `f0` calls `f1` and so on
const calls = n => `${rep(n, i => `function f${i}(x) { return f${i + 1}(x + 1) + 1; }\n`)}function f${n}(x) { return x; }\n`;
const module = (body, before = '') => `${before}export const systems = [{ run(ctx) { const t = ctx.transforms; let a = t[0], b = t[1]; ${body}; t[1] = a; } }];\n`;

// Functions of integers, which `bloodjs-jit --eval-fn` compiles
const functions = {
  sum: [150, n => `return n${' + n'.repeat(n)}`],
  right: [5, n => `return ${'n + ('.repeat(n)}1${')'.repeat(n)}`],
  bitnot: [100, n => `return ${'~'.repeat(n)}n`],
  cond: [50, n => `return ${rep(n, i => `n === ${i} ? ${i} : `)}1`],
  condand: [50, n => `if (n > 0${' && n > 0'.repeat(n)}) return 1; return 2`],
  elseif: [100, n => `${rep(n, i => `if (n === ${i}) return 5; else `)}return 9`],
  ifs: [60, n => `${'if (n > 0) { '.repeat(n)}return 1; ${'} '.repeat(n)}return 0`],
  whiles: [60, n => `${'while (n > 1) { '.repeat(n)}n -= 1; ${'} '.repeat(n)}return n`],
  blocks: [90, n => `${'{ '.repeat(n)}n += 1; ${'} '.repeat(n)}return n`],
  calls: [60, n => `return n < 1 ? 0 : ${'f('.repeat(n)}0${')'.repeat(n)}`],
  callsum: [1, n => `return n < 1 ? 0 : ${'f('.repeat(n)}0${`${' - n'.repeat(20)})`.repeat(n)}`],
  members: [0, n => `return n${'.a'.repeat(n)}`],
};

const dir = mkdtempSync(join(tmpdir(), 'bloodjs-deep-'));
const file = join(dir, 'program.js');
const limited = (...command) => spawnSync('/bin/sh', ['-c', `ulimit -s ${stack}; exec "$0" "$@"`, ...command], { encoding: 'utf8' });
const said = r => (r.signal ?? (r.stderr + r.stdout).trim()).slice(0, 160);
let failed = 0, checked = 0;
const fail = (name, text) => {
  failed++;
  console.log(`FAIL ${name}: ${text}`);
};
const chosen = o => Object.entries(o).filter(([name]) => !only.length || only.includes(name));

/** `run` of `n` gives a finished process; it must end with 0, or with a message when `n` is too deep. */
function deepest(name, floor, run) {
  checked++;
  let crash = '';
  const ok = n => {
    const r = run(n);
    // 134 and up: ended by a signal
    if (r.signal || r.status > 128) crash = `${said(r)} at ${n}`;
    return r.status === 0;
  };
  let lo = 0, hi = 64;
  while (hi < 4096 && ok(hi)) {
    lo = hi;
    hi *= 2;
  }
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (ok(mid)) lo = mid; else hi = mid;
  }
  if (crash) return fail(name, crash);
  if (lo < floor) return fail(name, `accepted up to ${lo}, wanted ${floor}: ${said(run(lo + 1))}`);
  console.log(`ok   ${name}: ${lo}`);
}

if (!jit) {
  // Keep the native call live while converting its arguments. Forwarding to
  // a script function directly would only exercise the VM frame limit.
  for (const [name, invoke] of chosen({
    nativeCall: 'Math.max.call(null, 1, x, 3)',
    nativeReflect: 'Reflect.apply(Math.max, null, [1, x, 3])',
  })) {
    checked++;
    writeFileSync(file, `
      let depth = 0, caught = false;
      const x = { valueOf() { depth++; return ${invoke}; } };
      try { ${invoke}; } catch (e) {
        caught = e instanceof RangeError && e.message === 'Maximum call stack size exceeded';
      }
      x.valueOf = () => 5;
      caught && depth > 1 && ${invoke} === 5;
    `);
    const r = limited(bin, '--jitless', file);
    if (r.status === 0 && r.stdout.trim() === 'true') console.log(`ok   ${name}: caught RangeError`);
    else fail(name, said(r));
  }
  for (const [name, make] of chosen(chains)) {
    checked++;
    writeFileSync(file, make(LONG));
    const r = limited(bin, '--unlimited', file);
    if (r.status === 0) console.log(`ok   ${name}: any length`); else fail(name, `${LONG} links: ${said(r)}`);
  }
  for (const [name, [floor, make]] of chosen(nested)) {
    deepest(name, floor, n => {
      writeFileSync(file, make(n));
      // The CLI accepts top-level await only in its async entry point.
      return name === 'awaits' ? limited(bin, '--async', file) : limited(bin, file);
    });
  }
}
const compile = jit
  ? () => {
      const r = limited(jit, '--parity', '4', '2', file);
      // What it refuses runs in the interpreter
      return r.status === 0 && !/: same$/m.test(r.stdout) ? { ...r, status: 1 } : r;
    }
  : () => limited(bin, '--aot', file, '-o', join(dir, 'program.blood'));
for (const [name, [floor, make]] of chosen({ ...kernels, calls: [25, calls] })) {
  deepest(`${jit ? 'jit' : '--aot'} ${name}`, floor, n => {
    writeFileSync(file, name === 'calls' ? module('a = f0(a)', make(n)) : module(make(n)));
    return compile();
  });
}
if (jit) {
  for (const [name, [floor, make]] of chosen(functions)) {
    deepest(`jit function ${name}`, floor, n => {
      const r = limited(jit, '--eval-fn', 'f', '3', '-e', `function f(n) { ${make(n)}; }`);
      return r.status === 0 && !/"usedJit":true/.test(r.stdout) ? { ...r, status: 1 } : r;
    });
  }
}
rmSync(dir, { recursive: true, force: true });
console.log(`${checked - failed} of ${checked} pass`);
process.exit(failed ? 1 : 0);
