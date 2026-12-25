// node conformance/aot/fuzz.mjs [--seed N] [--count N] [--opt N] [--wasm] [--show SEED]
//
// Random modules, compiled by `bloodjs --aot` and compared bit for bit with the interpreter and Node.
// A module may be refused; it may not give a different answer. For every other seed the compiler turns all loops
// into vector loops that may be one, not only those that it expects to gain from it.
import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { check, findBin } from './harness.mjs';
import { generate } from './gen.mjs';

const arg = (name, dflt) => {
  const i = process.argv.indexOf(`--${name}`);
  return i < 0 ? dflt : Number(process.argv[i + 1]);
};
const show = arg('show', null);
if (show !== null) {
  process.stdout.write(generate(show).src);
  process.exit(0);
}
const seed = arg('seed', 1);
const count = arg('count', 200);
const dir = process.env.AOT_FUZZ_DIR ?? join(tmpdir(), `bloodjs-aot-fuzz-${process.pid}`);
const kernels = Array.from({ length: count }, (_, i) => ({ name: `k${seed + i}`, ...generate(seed + i), wide: (seed + i) % 2 === 1 }));
const res = await check(kernels, { bin: findBin(), dir, opt: String(arg('opt', 1)), wasm: process.argv.includes('--wasm') });

const why = new Map();
for (const x of res.refused) {
  const m = x.why.replace(/'[^']*'/g, "'…'").split('\n')[0];
  why.set(m, (why.get(m) ?? 0) + 1);
}
console.log(`${count} modules: ${res.matched} identical, ${res.refused.length} refused, ${res.bad.length} wrong`);
for (const [m, n] of [...why].sort((a, b) => b[1] - a[1]).slice(0, 12)) console.log(`  refused ${n}: ${m}`);
for (const b of res.bad.slice(0, arg('max', 5))) {
  console.log(`\n=== ${b.kernel.name} (--show ${b.kernel.name.slice(1)}): ${b.why}`);
}
if (res.bad.length) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'bad.json'), JSON.stringify(res.bad.map((b) => ({ name: b.kernel.name, why: b.why })), null, 1));
  console.log(`\nfiles kept in ${dir}`);
  process.exit(1);
}
