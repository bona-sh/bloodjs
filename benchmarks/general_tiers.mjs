// Compare the same full functions as general.js, in fresh processes.
// Include all programs in the overall number, including native fallbacks.
import {spawnSync} from 'node:child_process';
import {strict as assert} from 'node:assert';
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {tmpdir} from 'node:os';

const bin = resolve(process.argv[2] ?? './bloodjs');
const source = readFileSync(new URL('./general.js', import.meta.url), 'utf8');
const programs = Array.from(source.matchAll(/^T\.(\w+)\s*=/gm), m => m[1]);
assert.equal(new Set(programs).size, programs.length);
assert(programs.length > 0);
const engines = [
  ['v8', process.execPath, []],
  ['vm', bin, ['--unlimited','--jitless','--jit-stats']],
  ['native', bin, ['--unlimited','--jit-stats']],
];
const n = Number(process.env.SAMPLES ?? 21);
const warm = Number(process.env.WARMUPS ?? 20);
assert(Number.isInteger(n) && n > 0 && Number.isInteger(warm) && warm >= 0);
const rows = [];
const dir = mkdtempSync(join(tmpdir(), 'bloodjs-general-tiers-'));
const file = join(dir, 'guest.js');
try {
  for (const [i, name] of programs.entries()) {
    // Disable the existing best-of-time driver. Only the timing and
    // reporting code is different from the QuickJS comparison.
    writeFileSync(file, 'var ONLY = "__none__";\n' + source +
      '\nvar run = T[' + JSON.stringify(name) + '], times = [], value;\n' +
      'for (var trial=0;trial<' + (n+warm) + ';trial++) {\n' +
      '  var start=now(); value=run(); var elapsed=now()-start;\n' +
      '  if(trial>=' + warm + ') times.push(elapsed);\n' +
      '}\nsay(JSON.stringify([String(value),times]));\n');
    const row = {name};
    const values = new Set();
    for (let j=0; j<engines.length; ++j) {
      const [key, cmd, args] = engines[(i+j)%engines.length];
      const r = spawnSync(cmd, [...args,file], {encoding:'utf8', timeout:60000, maxBuffer:1024*1024});
      if (r.error) throw r.error;
      assert.equal(r.status, 0, name + ' ' + key + ' ' + r.signal + '\n' + r.stderr);
      const [value, samples] = JSON.parse(r.stdout);
      values.add(value);
      assert.equal(samples.length, n);
      assert(samples.every(t => t > 0 && Number.isFinite(t)), name);
      const sorted = samples.slice().sort((a,b)=>a-b);
      row[key] = sorted[Math.floor(n/2)];
      if (key !== 'v8') {
        const match = /jit attempted (\d+) compiled (\d+) hits (\d+) iterations (\d+) bailouts (\d+) calls (\d+)/.exec(r.stderr);
        assert(match, name + ' ' + r.stderr);
        const [attempted, compiled, hits, iterations, bailouts, calls] = match.slice(1).map(Number);
        if (key === 'vm') assert.equal(attempted+compiled+hits+iterations+bailouts+calls, 0);
        else Object.assign(row, {attempted,compiled,hits,iterations,bailouts,calls});
      }
    }
    assert.equal(values.size, 1, name + ' result mismatch ' + [...values]);
    row.result = [...values][0];
    rows.push(row);
    console.log(name.padEnd(24), ...['v8','vm','native'].map(k=>row[k].toFixed(5).padStart(10)),
      (row.native / row.v8).toFixed(2).padStart(7) + 'x', 'hits', row.hits);
  }
  const mean = (a,b) => Math.exp(rows.reduce((sum,r)=>sum+Math.log(r[a]/r[b]),0)/rows.length);
  console.log(JSON.stringify({node:process.version, v8:process.versions.v8, warm, n,
    nativeOverV8:mean('native','v8'), vmOverNative:mean('vm','native'), rows}));
  console.log(rows.length, 'matched,', rows.filter(r=>r.hits>0).length, 'used the JIT,',
    rows.filter(r=>r.native<r.v8).length, 'ahead of V8. Geomean time vs V8',
    mean('native','v8').toFixed(2) + 'x. Speedup vs VM',mean('vm','native').toFixed(2)+'x.');
} finally {
  rmSync(dir, {recursive:true,force:true});
}
