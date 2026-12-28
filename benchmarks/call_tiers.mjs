// Measure inside each guest. Process launch, parsing and the correctness check
// are excluded. Compilation during the first trip through the loop is included.
// node benchmarks/call_tiers.mjs VM,./bloodjs,--jitless,--jit-stats Native,./bloodjs,--jit-stats
import { spawnSync } from 'node:child_process';
import { strict as assert } from 'node:assert';
import {d8, oracle, v8} from './d8.mjs';

const body = `class Counter { constructor(){this.x=0;} add(i){this.x=(this.x+i)&65535;} }
const c = new Counter();
for (let i=0; i<1000000; i++) c.add(i);`;
const script = `const start = performance.now();
${body}
const elapsed = performance.now() - start;
console.log(c.x, elapsed);`;
const run = (bin, args) => {
  const p = spawnSync(bin, args, {encoding: 'utf8', timeout: 30000});
  if (p.status !== 0) throw p.error ?? Error(`${bin}: ${p.stderr} ${p.signal}`);
  return p;
};
const opts = process.argv.slice(2);
const checksumOracle = run(process.execPath, ['-e', `${body}\nconsole.log(c.x)`]).stdout.trim();
assert.equal(checksumOracle, '59104');
const cases = d8 ? [
  ['d8', d8, []],
  ['d8-no-inline', d8, ['--no-turbo-inlining']],
  ['d8-baseline', d8, ['--max-opt=1']],
  ['d8-jitless', d8, ['--jitless']],
] : [];
for (const pair of opts) {
  const [name, bin, ...args] = pair.split(',');
  assert(bin, 'Use label,binary[,flag,...]. BloodJS binaries must accept -e.');
  cases.push([name, bin, args]);
}
const samples = Object.fromEntries(cases.map(([name]) => [name, []]));
const count = Number(process.env.SAMPLES ?? 15);
assert(Number.isInteger(count) && count > 0);
for (let i=0; i<count+3; i++) {
  for (let j=0; j<cases.length; j++) {
    const [name, bin, args] = cases[(j+i)%cases.length];
    const p = run(bin, [...args,'-e',script]);
    if (args.includes('--jit-stats')) {
      const m = /jit attempted (\d+) compiled (\d+) hits (\d+) iterations (\d+) bailouts (\d+)/.exec(p.stderr);
      assert(m, `${name} did not report native compilation counters`);
      const expected = args.includes('--jitless') ? [0,0,0,0,0] : [1,1,1,999998,0];
      assert.deepEqual(m.slice(1).map(Number), expected, name);
    }
    const [checksum, time, ...other] = p.stdout.trim().split(/\s+/);
    assert.equal(checksum, checksumOracle, name);
    if (other.length) assert.deepEqual(other, ['undefined'], name); // The BloodJS CLI prints the value of -e.
    assert(Number.isFinite(+time) && +time>0, name);
    if (i>=3) samples[name].push(+time);
  }
}
console.log(JSON.stringify({oracle,d8:v8,checksum:59104,samples}));
for (const [name, values] of Object.entries(samples)) {
  const sorted = values.slice().sort((a,b)=>a-b);
  const q = p => sorted[Math.floor((count-1)*p)].toFixed(4);
  console.log(name, 'median', q(.5), 'ms', 'IQR', q(.25), q(.75));
}
