// node conformance/aot/zeros.mjs [--opt N] [--wasm] [--jit PATH] [--part I/N]
//
// Which of two zeros a program picks. LLVM makes minimum and maximum instructions of code like `x < 0 ? 0 : x`,
// and those may return the other zero. So: every comparison between numbers from every kind of source, choosing
// either side, written in several ways, in plain and in vector loops. All compared bit for bit with the
// interpreter and Node. `--jit` runs them through the JIT instead.
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { check, findBin } from './harness.mjs';

const arg = (name, dflt) => {
  const i = process.argv.indexOf(`--${name}`);
  return i < 0 ? dflt : process.argv[i + 1];
};

const LEFT = { f32: 'F[i]', f64: 'D[i]', i32: 'I[i]', neg: '-I[i]', half: '-I[i] * 0.5', u8: 'U[i]', abs: 'Math.abs(D[i])', sub: 'D[i] - F[i]', minus: '0 - U[i] * 0.5', plus: 'U[i] * -0.5 + 0', floor: 'Math.floor(U[i] * -0.5)' };
const RIGHT = { zero: '0', minus: '-0', f32: 'G[i]', f64: 'E[i]', i32: 'J[i]', neg: '-J[i]', module: 'z', call: 'zero(0)', five: '5', bits: '(ctx.tick * 4 & 3) * 0.25', root: 'Math.sqrt(U[i]) * 0' };
const N = 14;

function* forms() {
  for (const op of ['<', '<=', '>', '>=']) {
    for (const [yes, no] of ['ab', 'ba']) {
      yield { is: `a ${op} b`, yes, no };
      yield { is: `!(b ${op} a)`, yes, no };
    }
  }
  for (const op of ['===', '!==']) for (const [yes, no] of ['ab', 'ba']) yield { is: `a ${op} b`, yes, no };
  yield { is: 'a < b || a === b', yes: 'b', no: 'a' };
  yield { is: 'a', yes: 'a', no: 'b' };
  for (const value of ['Math.min(a, b)', 'Math.max(a, b)', 'Math.min(b, a)', 'Math.max(b, a)', 'a || b', 'a && b']) yield { value };
}

const WAYS = {
  choice: (f, a, b, to) => `const a = ${a}, b = ${b}; ${to} = ${f.value ?? `${f.is} ? ${f.yes} : ${f.no}`};`,
  // Without variables, so that the compiler sees the conversions twice
  direct: (f, a, b, to) => `${to} = ${(f.value ?? `${f.is} ? ${f.yes} : ${f.no}`).replace(/\b[ab]\b/g, (x) => `(${x === 'a' ? a : b})`)};`,
  branch: (f, a, b, to) => (f.value ? null : `const a = ${a}, b = ${b}; let v = ${f.no}; if (${f.is}) v = ${f.yes}; ${to} = v;`),
  store: (f, a, b, to) => (f.value ? null : `const a = ${a}, b = ${b}; ${to} = ${f.no}; if (${f.is}) ${to} = ${f.yes};`),
  call: (f, a, b, to, fn) => ({ top: `function ${fn}(a, b) { return ${f.value ?? `${f.is} ? ${f.yes} : ${f.no}`}; }\n`, code: `${to} = ${fn}(${a}, ${b});` }),
};

const kernels = [];
for (const [an, a] of Object.entries(LEFT)) {
  for (const [bn, b] of Object.entries(RIGHT)) {
    for (const out of ['R', 'Q']) {
      let top = '';
      const bodies = [];
      let loops = 0;
      for (const write of Object.values(WAYS)) {
        let body = '';
        for (const f of forms()) {
          const w = write(f, a, b, `${out}[i]`, `f${loops}`);
          if (!w) continue;
          top += w.top ?? '';
          // 1 / x tells the zeros apart
          body += `  for (let i = 0; i < ${N}; i++) { ${w.code ?? w} }\n  for (let i = 0; i < ${N}; i++) t[${loops * N} + i] = ${out}[i] === 0 ? 1 / ${out}[i] : ${out}[i];\n`;
          loops++;
        }
        bodies.push(body);
      }
      const src = `const F = new Float32Array(${N}), G = new Float32Array(${N}), D = new Float64Array(${N}), E = new Float64Array(${N});
const I = new Int32Array(${N}), J = new Int32Array(${N}), U = new Uint8Array(${N}), R = new Float64Array(${N}), Q = new Float32Array(${N}), V = new Float64Array(12);
let z = -0;
function zero(x) { return x; }
${top}export const systems = [{ name: 'fill', run(ctx) {
  V[0] = -0; V[1] = 0; V[2] = NaN; V[3] = -0; V[4] = 1; V[5] = -1; V[6] = 5e-324; V[7] = -0; V[8] = -1.5; V[9] = 0; V[10] = Infinity; V[11] = 0.1;
  for (let i = 0; i < ${N}; i++) {
    F[i] = V[(i * 5 + ctx.tick) % 12]; G[i] = V[(i * 7 + ctx.tick * 5) % 12]; D[i] = V[(i * 7 + ctx.tick) % 12]; E[i] = V[(i * 5 + ctx.tick * 5) % 12];
    I[i] = (i + ctx.tick) % 5 - 2; J[i] = (i * 3 + ctx.tick) % 5 - 2; U[i] = (i + ctx.tick) % 3;
  }
} }${bodies.map((body, i) => `, { name: 'way${i}', run(ctx) { const t = ctx.transforms;\n${body}} }`).join('')}, { name: 'next', run(ctx) { z = ctx.tick & 1 ? 0 : -0; } }];
`;
      for (const wide of [false, true]) kernels.push({ name: `${an}_${bn}_${out}${wide ? 'w' : ''}`, src, entities: Math.ceil((loops * N) / 12), node: true, wide });
    }
  }
}

const [part, parts] = arg('part', '0/1').split('/').map(Number);
kernels.splice(0, Infinity, ...kernels.filter((_, i) => (i >> 1) % parts === part));

const dir = join(tmpdir(), `bloodjs-aot-zeros-${process.pid}`);
const jit = arg('jit', null);
let bad = 0;
if (jit) {
  mkdirSync(dir, { recursive: true });
  let native = 0;
  for (const k of kernels.filter((k) => !k.wide)) {
    writeFileSync(join(dir, `${k.name}.js`), k.src);
    const out = execFileSync(jit, ['--parity', '6', String(k.entities), join(dir, `${k.name}.js`)], { encoding: 'utf8' });
    if (/: same/.test(out)) native++;
    else if (!/: vm: /.test(out)) {
      bad++;
      console.log(out);
    }
  }
  console.log(`${kernels.length / 2} modules through the JIT: ${native} compiled, ${bad} wrong`);
  rmSync(dir, { recursive: true, force: true });
} else {
  const res = await check(kernels, { bin: findBin(), dir, opt: String(arg('opt', 3)), wasm: process.argv.includes('--wasm') });
  bad = res.bad.length;
  console.log(`${kernels.length} modules: ${res.matched} identical, ${res.refused.length} refused, ${bad} wrong`);
  for (const x of res.refused.slice(0, 5)) console.log(`refused ${x.kernel.name}: ${x.why.split('\n')[0]}`);
  for (const x of res.bad.slice(0, 5)) console.log(`\n=== ${x.kernel.name}: ${x.why.slice(0, 600)}`);
}
process.exit(bad ? 1 : 0);
