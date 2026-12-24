// node conformance/aot/corpus.mjs [--opt N] [--wasm] [PART-OF-A-NAME]
//
// Fixed programs. Those in `match/` must compile and give the interpreter's and Node's results bit for bit;
// those in `refuse/` must be refused. A first line may say `// entities: N` or, for a paused game,
// `// dt: 0`. Files named `*.libm.js` call functions like sin, whose last bit JavaScript leaves open, and are not
// compared with Node. Files named `simd_*` run a second time with every loop as a vector loop that may be one
// (`--aot-wide`).
import { readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { check, findBin } from './harness.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const at = args.indexOf('--opt');
const opt = at < 0 ? '1' : args.splice(at, 2)[1];
const only = args.find((a) => !a.startsWith('--')) ?? '';
const kernels = ['match', 'refuse'].flatMap((want) =>
  readdirSync(join(here, want))
    .filter((f) => f.endsWith('.js') && `${want}/${f}`.includes(only))
    .sort()
    .map((f) => {
      const src = readFileSync(join(here, want, f), 'utf8');
      return { file: `${want}/${f}`, want, src, entities: Number(/^\/\/ entities: (\d+)/m.exec(src)?.[1] ?? 6), dt: /^\/\/ dt: 0$/m.test(src) ? 0 : undefined, node: !f.endsWith('.libm.js') };
    }),
).flatMap((k) => (k.file.startsWith('match/simd_') ? [k, { ...k, file: `${k.file} (wide)`, wide: true }] : [k])).map((k, i) => ({ ...k, name: `k${i}` }));

const res = await check(kernels, { bin: findBin(), dir: join(tmpdir(), `bloodjs-aot-corpus-${process.pid}`), opt, wasm: args.includes('--wasm') });
const refused = new Map(res.refused.map((x) => [x.kernel.name, x.why]));
const wrong = new Map(res.bad.map((x) => [x.kernel.name, x.why]));
let failed = 0;
for (const k of kernels) {
  const why = wrong.get(k.name) ?? (k.want === 'match' ? refused.get(k.name) : refused.has(k.name) ? undefined : 'compiled, but must be refused');
  if (why === undefined) continue;
  failed++;
  console.log(`${k.file}: ${why}\n`);
}
console.log(`${kernels.length - failed} of ${kernels.length} programs behave as expected`);
process.exit(failed ? 1 : 0);
