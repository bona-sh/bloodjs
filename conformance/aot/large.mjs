// node conformance/aot/large.mjs [--opt N] [--wasm]
//
// Functions of growing size. Blood follows the control flow of a function on its stack, and crashes when that runs
// out (sooner on Linux than on macOS). So the compiler must refuse a function before it gets there: whatever it
// accepts has to build and give the results of the interpreter and Node.
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { check, findBin } from './harness.mjs';

const arg = (name, dflt) => {
  const i = process.argv.indexOf(`--${name}`);
  return i < 0 ? dflt : process.argv[i + 1];
};

const LINES = {
  vector: (i) => `for (let i = 0; i < 64; i++) a[i] = a[i] * 0.5 + b[i] * ${i}.25;`,
  scalar: (i) => `for (let i = 1; i < 9; i++) q += a[i] * q * 0.01 + ${i};`,
  choice: (i) => `for (let i = 0; i < 64; i++) { if (a[i] > ${i}) b[i] = a[i] - 1; else if (b[i] < 3) b[i] += 0.5; }`,
  ifs: (i) => `if (q > ${i}) q -= ${i}.5; else q += a[${i % 64}];`,
  leave: (i) => `for (let i = 0; i < 64; i++) { if (a[i] > ${i} && b[i] < 2) break; q += b[i] * 0.01; }`,
  mixed: (i) => `if (q > ${i}) q -= 1.5; if (q < 3) q += 0.25; if (a[3] < q) q *= 0.5; for (let i = 1; i < 9; i++) q += a[i] * 0.01;`,
  cases: (i) => `switch (n % 4) { case 0: q += ${i}; break; case 1: q -= 1; default: q *= 0.5; } n++;`,
  repeat: (i) => `while (n < ${i * 7}) { n += 3; if (n % 5 === 0) continue; q += 0.1; }`,
  nested: (i) => `for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) a[i * 8 + j] += b[j] * ${i};`,
};
const SIZES = [60, 100, 140, 180, 220, 260, 300, 340, 380, 450, 600, 900, 1200];

const kernels = [];
for (const [name, line] of Object.entries(LINES)) {
  for (const n of SIZES) {
    const src = `const a = new Float64Array(64), b = new Float64Array(64);
for (let i = 0; i < 64; i++) { a[i] = i * 0.3; b[i] = 1 - i * 0.1; }
export const systems = [{ name: 'x', run(ctx) { let q = 0, n = 0;
${Array.from({ length: n }, (_, i) => line(i)).join('\n')}
ctx.transforms[0] = q; ctx.transforms[1] = a[5]; ctx.transforms[2] = b[7]; } }];
`;
    kernels.push({ name: `${name}_${n}`, src, entities: 1, node: true, wide: false });
  }
}

const { matched, refused, bad } = await check(kernels, {
  bin: findBin(),
  dir: join(tmpdir(), `bloodjs-aot-large-${process.pid}`),
  opt: String(arg('opt', 1)),
  wasm: process.argv.includes('--wasm'),
});
for (const { kernel, why } of refused) {
  if (kernel.name.endsWith(`_${SIZES[0]}`) || !/too (large|complex)/.test(why)) bad.push({ kernel, why: `should not be refused: ${why}` });
}
console.log(`${kernels.length} modules: ${matched} identical, ${refused.length} refused, ${bad.length} wrong`);
for (const { kernel, why } of bad.slice(0, 5)) console.log(`\n=== ${kernel.name}: ${why.slice(0, 600)}`);
process.exit(bad.length ? 1 : 0);
