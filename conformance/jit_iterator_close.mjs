// D8=$(bash benchmarks/install-d8.sh) node conformance/jit_iterator_close.mjs ./bloodjs
// Set CASE_DIR to retain standalone inputs and per-process logs.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const bin = resolve(process.argv[2] ?? './bloodjs');
const d8 = process.env.D8 ?? 'd8';
const revision = '3bdf15a6e251c469fea90cc613486b84272785a7'; // conformance/test262.mjs
const pinned = path => execFileSync('curl', ['-fsSL', '--retry', '2',
  `https://raw.githubusercontent.com/tc39/test262/${revision}/${path}`],
  {encoding:'utf8', timeout:30000});
const tests = [
  'statements/for-of/generator-close-via-break',
  'statements/for-of/generator-close-via-throw',
  'statements/for-of/iterator-close-non-throw-get-method-abrupt',
  'statements/for-of/iterator-close-throw-get-method-abrupt',
  'expressions/yield/star-return-is-null',
];

// Synchronous parts of tests/generator_tests.blood, "generators: inline
// for-of, yield*, throw, break, mixed iterators, and cache invalidation".
const controls = [
  ['inner-break', `
const log = [];
function* inner(x) { try { yield x; yield x+1; return x*10; } finally { log.push("in:"+x); } }
function* outer() { const r = yield* inner(3); yield r; yield* [7,8]; yield 9; }
for (const v of outer()) { log.push(v); if (v === 3) break; }
console.log(log.join());`, '3,in:3'],
  ['catcher', `
const log = [], b = [];
function* boom() { try { yield 1; throw new Error("kaboom"); } finally { log.push("boom-fin"); } }
function* catcher() {
  try { yield* boom(); } catch (e) { log.push("caught:"+e.message); yield 2; }
  finally { yield 3; log.push("catch-fin"); }
}
for (const v of catcher()) b.push(v);
console.log(b.join(), log.join());`, '1,2,3 boom-fin,caught:kaboom,catch-fin'],
  ['rawThrow', `
const log = [];
let retCalled = 0;
function* rawThrow() { try { yield 10; throw "err"; } finally { log.push("rt-fin"); } }
const g1 = rawThrow(), origRet = Object.getPrototypeOf(g1).return;
g1.return = function() { retCalled++; return origRet.call(this); };
try { for (const v of g1) log.push(v); } catch (e) { log.push(e); }
console.log(log.join(), retCalled, g1.next().done);`, '10,rt-fin,err 0 true'],
  // tests/combination_tests.blood, "combined: symbols, attributes, generators,
  // templates and promise groups survive a snapshot at every wait": just tree.
  ['tree', `
const log = [], tag = (s, ...v) => { log.push(s.raw.join('|')); return s; };
function* tree(n) {
  try { if (n) { yield* tree(n-1); yield tag\`n\${n}t\`; yield* tree(n-1); } }
  finally { log.push('f'+n); }
}
const t = tree(3);
for (const v of t) { log.push(v.length); break; }
console.log(log.join(), t.next().done);`, 'f0,n|t,2,f1,f2,f3 true'],
];

// Recursive delegation as in jit/gen_units_tests.blood. Only the last
// invocation takes the abrupt edge. A failed GetMethod leaves the iterator
// suspended, so the next two values distinguish lost or replayed frames.
function recursive(abrupt, badGetter, handler) {
  const walk = 'if (n) yield* walk(n-1); yield n;';
  return `
let log = "", gets = 0, closes = 0;
function* walk(n) {
  ${handler ? `try { ${walk} } finally { if (record) log += n; }` : walk}
}
function consume(it, stop) {
  let sum = 0;
  try {
    for (const v of it) {
      sum += v;
      if (stop && v === 1) {
        install(it);
        ${abrupt}
      }
    }
  } finally { if (stop) log += "F" + sum; }
  return sum;
}
let warm = 0, record = false;
for (let i = 0; i < 6000; i++) warm += consume(walk(5), false);
record = true;
const it = walk(5), end = it.return;
function install(target) {
  Object.defineProperty(target, "return", {get() {
    gets++;
    log += "G";
    ${badGetter ? 'throw new RangeError("getter");' : `return function() {
      closes++;
      log += "C";
      return end.call(this);
    };`}
  }});
}
let result;
try { result = consume(it, true); } catch (e) { result = e.name + ":" + e.message; }
const a = it.next(), b = it.next();
console.log(warm, result, log, gets, closes, a.done, a.value, b.done, b.value, end.call(it).done);`;
}

const dir = process.env.CASE_DIR ?? mkdtempSync(join(tmpdir(), 'jit-close-'));
mkdirSync(dir, {recursive:true});
const failures = [];
const counts = {test262:tests.length, vm:controls.length, cold:0, refused:0,
  entered:0, entries:0, branchExits:0, replayEntries:0, replayBranchExits:0, forcedAddExits:0};
function evidence(name, mode, trace) {
  const total = Number(trace.match(/^jit attempted .* units \d+ entries (\d+)$/m)?.[1]);
  const target = trace.split(/\n\n/).find(s => /^\d+\. .* in walk, line /m.test(s));
  // @1 is the instruction following GEN_START. Other sites include the
  // module warmup loop, which can compile even when walk is rejected.
  const site = target?.split(/\n   from /).find(s => /^line \d+ @1:/.test(s)) ?? '';
  const entries = Number(site.match(/compiled \d+ times, entered (\d+)/)?.[1] ?? 0);
  const refused = site.includes('a generator with handlers');
  const exits = [...site.matchAll(/left (\d+)x, (.+?);/g)].map(([,n,why]) => [Number(n),why]);
  const forced = Number(trace.match(/jit-fail-guard: guards \d+ forced (\d+)/)?.[1] ?? 0);
  console.log(name, mode, JSON.stringify({entries, refused, exits, processForced:forced}));
  assert(entries <= total && !site.includes('MISFIT'), trace);
  if (refused) {
    assert(name.endsWith('-finally') && entries === 0, trace);
    counts.refused++;
    return;
  }
  assert(entries > 0, `missing walk entry: ${name}\n${trace}`);
  const sum = pattern => exits.reduce((n, [hits, why]) => n + (pattern.test(why) ? hits : 0), 0);
  const branch = sum(/^a guess was wrong at a comparison or jump on a boolean in consume, line /);
  const add = sum(/^a guess was wrong at \+ on an integer and an integer in consume, line /);
  // Only the last call sees stop=true. A process-wide forced count alone
  // could come from the warmup loop; require the extra exit at sum += v.
  assert.equal(branch, 1, site);
  if (mode === 'forced') {
    assert(forced > 0 && add === 1, trace);
    counts.replayEntries += entries;
    counts.replayBranchExits += branch;
    counts.forcedAddExits += add;
  } else {
    assert.equal(add, 0, site);
    counts.entered++;
    counts.entries += entries;
    counts.branchExits += branch;
  }
}

function compare(name, body, expected, hot = false) {
  const file = join(dir, name + '.js');
  writeFileSync(file, `"use strict";\n${body}\n`);
  function run(label, cmd, args) {
    const p = spawnSync(cmd, [...args, file], {encoding:'utf8', timeout:10000});
    writeFileSync(`${file}.${label}.log`, `${p.stdout}${p.stderr}`);
    if (p.error) throw p.error;
    if (p.status !== 0 || p.stdout !== expected + '\n') {
      failures.push({name, label, expected, actual:p.stdout, status:p.signal ?? p.status});
      console.error(failures.at(-1), p.stderr);
    }
    return p.stderr;
  }
  run('d8', d8, []);
  assert.match(run('jitless', bin, ['--jitless', '--jit-stats']), /hits 0 .* units 0 entries 0/);
  const normal = run('default', bin, ['--jit-stats', '--jit-explain']);
  if (!hot) {
    if (/hits 0 .* units 0 entries 0/.test(normal)) counts.cold++;
    console.log(name, expected, normal.match(/units \d+ entries \d+/)?.[0]);
    return;
  }
  // Whole-generator units require an unbudgeted step counter (Hot.give_to).
  // Only the fixed, bounded local variants use this diagnostic mode.
  const flags = ['--unlimited', '--jit-stats', '--jit-explain'];
  console.log(name, expected);
  evidence(name, 'jit', run('jit', bin, flags));
  if (!name.endsWith('-finally')) {
    evidence(name, 'forced', run('forced', bin, [...flags, '--jit-fail-guard', '2:3']));
  }
}

try {
  assert.equal(execFileSync(d8, ['-e', 'print(version())'], {encoding:'utf8'}).trim(), '15.8.62');
  console.log(process.version, 'd8 15.8.62', revision);
  const harness = ['sta.js','assert.js'].map(f => pinned('harness/' + f)).join('\n');
  for (const path of tests) {
    const source = pinned(`test/language/${path}.js`);
    assert.doesNotMatch(source, /^(includes:|flags:.*noStrict)/m);
    compare(path.split('/').at(-1), `${harness}\n${source}\nconsole.log("pass");`, 'pass');
  }
  for (const fixture of controls) compare(...fixture);
  for (const [name, action, value] of [
    ['break', 'break;', '1'],
    ['throw', 'throw new TypeError("body");', 'TypeError:body'],
  ]) {
    compare(name, recursive(action, false, false),
      `90000 ${value} GCF1 1 1 true undefined true undefined true`, true);
    compare(name + '-getter', recursive(action, true, false),
      `90000 ${name === 'break' ? 'RangeError:getter' : value} GF1 1 0 false 2 false 3 true`, true);
    compare(name + '-finally', recursive(action, false, true),
      `90000 ${value} 0GC12345F1 1 1 true undefined true undefined true`, true);
  }
  console.log({...counts, mismatches:failures.length});
  assert.equal(failures.length, 0);
  assert(counts.entered >= 4 && counts.forcedAddExits === 4);
} finally {
  if (!process.env.CASE_DIR) rmSync(dir, {recursive:true, force:true});
}
