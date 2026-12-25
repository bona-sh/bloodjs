// node conformance/aot/jit.mjs [--bin PATH] [--seed N] [--count N]
//
// The programs of corpus.mjs, fuzz.mjs and math.mjs through the JIT: `bloodjs-jit --parity` compiles each one and
// compares every score and transform with the interpreter, bit for bit. A module that must be refused by
// `--aot` runs in the interpreter here, but for what only Blood source cannot hold.
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { generate } from './gen.mjs';
import { ROOT, STEPS } from './harness.mjs';
import { mathModules } from './math.mjs';

const arg = (name, dflt) => {
  const i = process.argv.indexOf(`--${name}`);
  return i < 0 ? dflt : process.argv[i + 1];
};
const bin = arg('bin', join(ROOT, `packages/bloodjs-jit-${process.platform}-${process.arch}/bin/bloodjs-jit`));
if (!existsSync(bin)) {
  console.error(`no bloodjs-jit at ${bin}: build it, or pass --bin`);
  process.exit(2);
}
const here = dirname(fileURLToPath(import.meta.url));
const files = ['match', 'refuse'].flatMap((d) => readdirSync(join(here, d)).filter((f) => f.endsWith('.js')).sort().map((f) => join(here, d, f)));
const seed = Number(arg('seed', 1));
const count = Number(arg('count', 500));
const dir = join(tmpdir(), `bloodjs-jit-fuzz-${process.pid}`);
mkdirSync(dir, { recursive: true });
for (const [name, src] of mathModules()) {
  const f = join(dir, `${name}.js`);
  writeFileSync(f, src);
  files.push(f);
}
for (let i = seed; i < seed + count; i++) {
  const g = generate(i);
  const f = join(dir, `seed${i}.js`);
  writeFileSync(f, `// entities: ${g.entities}\n${g.src}`);
  files.push(f);
}

/** The answer for each file. A crash is the answer of the file it happened in; the others run again. */
const answers = new Map();
function batch(fs) {
  return new Promise((done) => {
    execFile(bin, ['--parity', '6', String(STEPS), ...fs], { maxBuffer: 1 << 28, timeout: 60_000 }, (err, out, stderr) => {
      let n = 0;
      for (const line of out.split('\n')) {
        if (n < fs.length && line.startsWith(`${fs[n]}: `) && line.length > fs[n].length + 2) answers.set(fs[n], line.slice(fs[n++].length + 2));
      }
      if (n === fs.length) return done();
      answers.set(fs[n], `CRASHES: ${err?.signal ?? err?.code} ${stderr.slice(0, 300)}`);
      done(n + 1 < fs.length ? batch(fs.slice(n + 1)) : undefined);
    });
  });
}
const batches = [];
for (let i = 0; i < files.length; i += 25) batches.push(files.slice(i, i + 25));
await Promise.all(Array.from({ length: Math.max(2, availableParallelism() >> 1) }, async () => {
  while (batches.length > 0) await batch(batches.shift());
}));

const ONLY_AOT = ['too_many_variables.js'];
// Leaves a score that is undefined or NaN, which the module loaded next could tell apart
const NOT_JIT = ['und_noreturn_nan.js'];
let failed = 0;
let compiled = 0;
for (const f of files) {
  const r = answers.get(f);
  const dirName = basename(dirname(f));
  const ok = r === 'same' ? dirName !== 'refuse' || ONLY_AOT.includes(basename(f)) : r.startsWith('vm: ') && (dirName !== 'match' || NOT_JIT.includes(basename(f)));
  if (r === 'same') compiled++;
  if (ok) continue;
  failed++;
  if (failed <= 20) console.log(`${f}: ${r === 'same' ? 'compiled, but --aot refuses it' : r}\n`);
}
console.log(`${files.length} programs: ${compiled} compiled with the interpreter's results, ${files.length - compiled - failed} left to it, ${failed} wrong`);
if (failed === 0) rmSync(dir, { recursive: true });
process.exit(failed ? 1 : 0);
