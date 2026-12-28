// Compare the same full functions as general.js, in fresh processes.
// Include all programs in the overall number, including native fallbacks.
import {spawnSync} from 'node:child_process';
import {strict as assert} from 'node:assert';
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {tmpdir} from 'node:os';

const bin = resolve(process.argv[2] ?? './bloodjs');
// A second positional argument accepts another self-contained suite with
// the same T, now and say interface (e.g. Pulse's embedded Node programs).
const source = readFileSync(process.argv[3] || new URL('./general.js', import.meta.url), 'utf8');
const programs = Array.from(source.matchAll(/^T\.(\w+)\s*=/gm), m => m[1]);
assert.equal(new Set(programs).size, programs.length);
assert(programs.length > 0);
const engines = [
  ['v8', process.execPath, []],
  // Another V8 beside the one in Node: the path of a d8
  ...(process.env.D8 ? [['d8', resolve(process.env.D8), []]] : []),
  ['vm', bin, ['--unlimited','--jitless','--jit-stats']],
  ...(process.env.BASELINE ? [['before', resolve(process.env.BASELINE), ['--unlimited','--jit-stats']]] : []),
  ['native', bin, ['--unlimited','--jit-stats']],
];
const n = Number(process.env.SAMPLES ?? 21);
const warm = Number(process.env.WARMUPS ?? 20);
assert(Number.isInteger(n) && n > 0 && Number.isInteger(warm) && warm >= 0);
const batch = Number(process.env.BATCH ?? 1);
assert(Number.isInteger(batch) && batch > 0 && batch <= 1024);
// The default interval contains just the guest call. Batched intervals
// include stores and allow additional warmup, so report them separately.
const timed = batch === 1
  ? 'value=run();'
  : 'for(var iter=0;iter<' + batch + ';iter++) value[iter]=run();';
const record = batch === 1
  ? 'recordResult(value);'
  : 'for(var iter=0;iter<' + batch + ';iter++) recordResult(value[iter]);';
const rows = [];
const d8Version = process.env.D8 && spawnSync(resolve(process.env.D8), ['-e','print(version())'], {encoding:'utf8'}).stdout.trim();
const dir = mkdtempSync(join(tmpdir(), 'bloodjs-general-tiers-'));
const file = join(dir, 'guest.js');
try {
  for (const [i, name] of programs.entries()) {
    // Disable the existing best-of-time driver. Only the timing and
    // reporting code is different from the QuickJS comparison.
    writeFileSync(file, 'var ONLY = "__none__";\n' + source +
      '\nvar run = T[' + JSON.stringify(name) + '], times = [], results = [], value = [];\n' +
      'function recordResult(v) {results.push(typeof v + ":" + (v === 0 && 1/v < 0 ? "-0" : String(v)));}\n' +
      'for (var trial=0;trial<' + (n+warm) + ';trial++) {\n' +
      '  var start=now(); ' + timed + ' var elapsed=now()-start;\n' +
      '  ' + record + '\n' +
      '  if(trial>=' + warm + ') times.push(elapsed/' + batch + ');\n' +
      '}\nsay(JSON.stringify([results,times]));\n');
    const row = {name};
    const values = {};
    for (let j=0; j<engines.length; ++j) {
      const [key, cmd, args] = engines[(i+j)%engines.length];
      const r = spawnSync(cmd, [...args,file], {encoding:'utf8', timeout:60000, maxBuffer:1024*1024});
      if (r.error) throw r.error;
      assert.equal(r.status, 0, name + ' ' + key + ' ' + r.signal + '\n' + r.stderr);
      const [results, samples] = JSON.parse(r.stdout);
      assert.equal(results.length, (warm+n)*batch, name + ' ' + key);
      values[key] = results;
      assert.equal(samples.length, n);
      assert(samples.every(t => t > 0 && Number.isFinite(t)), name);
      const sorted = samples.slice().sort((a,b)=>a-b);
      row[key] = sorted[Math.floor(n/2)];
      if (key !== 'v8' && key !== 'd8') {
        const match = /jit attempted (\d+) compiled (\d+) hits (\d+) iterations (\d+) bailouts (\d+) calls (\d+)(?: units (\d+) entries (\d+))?/.exec(r.stderr);
        assert(match, name + ' ' + r.stderr);
        const [attempted, compiled, hits, iterations, bailouts, calls, units, entries] = match.slice(1).map(v=>Number(v ?? 0));
        if (key === 'vm') assert.equal(attempted+compiled+hits+iterations+bailouts+calls+units+entries, 0);
        else if (key === 'native') Object.assign(row, {attempted,compiled,hits,iterations,bailouts,calls,units,entries});
      }
    }
    for (const [key] of engines.slice(1)) {
      for (const [trial, result] of values.v8.entries()) {
        assert.equal(values[key][trial], result, name + ' ' + key + ' call ' + trial);
      }
    }
    row.result = values.v8.at(-1).replace(/^[^:]+:/, '');
    rows.push(row);
    console.log(name.padEnd(24), ...engines.map(([k])=>row[k].toFixed(5).padStart(10)),
      (row.native / row.v8).toFixed(2).padStart(7) + 'x', ...(row.d8 ? [(row.native / row.d8).toFixed(2).padStart(7) + 'x'] : []), 'hits', row.hits, 'entries', row.entries);
  }
  const mean = (a,b) => Math.exp(rows.reduce((sum,r)=>sum+Math.log(r[a]/r[b]),0)/rows.length);
  console.log(JSON.stringify({node:process.version, v8:process.versions.v8, warm, n, batch, checked: rows.length*engines.length*(warm+n)*batch,
    d8:process.env.D8 ? d8Version : undefined, nativeOverD8:process.env.D8 ? mean('native','d8') : undefined,
    nativeOverV8:mean('native','v8'), vmOverNative:mean('vm','native'),
    beforeOverNative:process.env.BASELINE ? mean('before','native') : undefined, rows}));
  console.log(rows.length, 'matched,', rows.filter(r=>r.hits>0 || r.entries>0).length, 'used the JIT,',
    rows.filter(r=>r.native<r.v8).length, 'ahead of V8. Geomean time vs V8',
    mean('native','v8').toFixed(2) + 'x' + (process.env.D8 ? ', vs d8 ' + d8Version + ' ' + mean('native','d8').toFixed(2) + 'x' : '') + '. Speedup vs VM',mean('vm','native').toFixed(2)+'x.');
} finally {
  rmSync(dir, {recursive:true,force:true});
}
