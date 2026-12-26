// node benchmarks/pulse_compare.mjs /path/to/pulse-before /path/to/pulse-after
// Fresh processes, including bootstrap. All engines receive identical scripts.
// No guest timer, Node builtins or engine-specific switches besides --engine.
import { spawnSync } from 'node:child_process';
import { performance } from 'node:perf_hooks';

const [before, after] = process.argv.slice(2);
if (!before || !after) throw new Error('Expected two Pulse CLI paths');
const runtime = [
  ['before', before, 'bloodjs'],
  ['after', after, 'bloodjs'],
  ['v8', after, 'v8'],
];
const workloads = {
  startup: 'console.log(42)',
  copy: `
    const src = new Uint8Array(1048578), dst = new Uint8Array(1048576);
    const view = src.subarray(1,1048577);
    let sum = 0;
    for (let i=0; i<16; i++) {
      view[0] = i; view[1048575] = 42;
      dst.set(view);
      sum += dst[0] + dst[1048575];
    }
    console.log(sum);`,
  stringify: `
    function Other() {}
    Other.prototype.toJSON = function () { throw new Error('unrelated'); };
    const rows = [];
    for (let i=0; i<10000; i++) rows.push({id:i,name:'item_'+i,active:i%2===0,score:i*1.5});
    let sum = 0;
    for (let i=0; i<10; i++) sum += JSON.stringify(rows).length;
    console.log(sum);`,
  method: `
    class Counter { constructor(){this.x=0;} add(i){this.x=(this.x+i)&65535;} }
    const c = new Counter();
    for (let i=0; i<1000000; i++) c.add(i);
    console.log(c.x);`,
};
function run(bin, args) {
  const start = performance.now();
  const p = spawnSync(bin, args, {encoding:'utf8',timeout:30000});
  const ms = performance.now() - start;
  if (p.status !== 0 || !p.stdout.trim()) throw p.error ?? new Error(p.stderr || 'No result');
  return {ms, output:p.stdout.trim()};
}
for (const [name, code] of Object.entries(workloads)) {
  const oracle = run(process.execPath, ['-e',code]).output;
  const samples = {before:[],after:[],v8:[]};
  for (let round=0; round<12; round++) {
    for (let i=0; i<runtime.length; i++) {
      const [id,bin,engine] = runtime[(round+i)%runtime.length];
      const {ms,output} = run(bin, ['--engine='+engine,'-e',code]);
      if (output !== oracle) throw new Error(`${name} ${id} returned ${output}, expected ${oracle}`);
      if (round>=3) samples[id].push(ms);
    }
  }
  const medianMs = Object.fromEntries(Object.entries(samples).map(([id,t]) => [id,t.slice().sort((a,b)=>a-b)[4]]));
  console.log(JSON.stringify({name,oracle,medianMs,samples}));
}
