// node conformance/aot/reduce.mjs SEED|file.js [entities]
//
// Shrinks a module that `fuzz.mjs` reports as wrong: drops lines and simplifies expressions while the
// same kind of disagreement remains, trying a batch of candidates per build.
import { existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { check, findBin } from './harness.mjs';
import { generate } from './gen.mjs';

const what = process.argv[2];
const start = existsSync(what) ? { src: readFileSync(what, 'utf8'), entities: Number(process.argv[3] ?? 6), node: true } : generate(Number(what));
const dir = process.env.AOT_FUZZ_DIR ?? join(tmpdir(), `bloodjs-aot-reduce-${process.pid}`);

const parses = (src) => {
  try {
    new Function(src.replace('export const', 'const'));
    return true;
  } catch {
    return false;
  }
};
async function kinds(srcs) {
  const ks = srcs.map((src, i) => ({ ...start, name: `r${i}`, src }));
  const res = await check(ks, { bin: findBin(), dir, opt: '1' });
  const out = srcs.map(() => null);
  for (const b of res.bad) out[Number(b.kernel.name.slice(1))] = b.why.split('\n')[0].slice(0, 60);
  return { out, bad: res.bad };
}

function* candidates(src) {
  const lines = src.split('\n');
  for (const size of [16, 8, 4, 2, 1]) {
    for (let i = 0; i + size <= lines.length; i += Math.max(1, size >> 1)) yield [...lines.slice(0, i), ...lines.slice(i + size)].join('\n');
  }
  // Unwrap a block: drop its first and last line
  lines.forEach((l, i) => {
    if (!l.trimEnd().endsWith('{')) return;
    const ind = l.match(/^ */)[0];
    const end = lines.findIndex((x, j) => j > i && x.startsWith(`${ind}}`));
    if (end > 0) yield_.push([...lines.slice(0, i), ...lines.slice(i + 1, end), ...lines.slice(end + 1)].join('\n'));
  });
  yield* yield_.splice(0);
  // Replace a parenthesised expression by one of its operands or a number
  for (const m of src.matchAll(/\(/g)) {
    let d = 0;
    let j = m.index;
    for (; j < src.length; j++) {
      if (src[j] === '(') d++;
      else if (src[j] === ')' && --d === 0) break;
    }
    const inner = src.slice(m.index + 1, j);
    if (inner.includes('\n') || !inner) continue;
    const call = src.slice(0, m.index).match(/[\w.]+$/)?.[0] ?? '';
    const from = m.index - (/^(if|while|for|switch|run)$/.test(call) ? 0 : call.length);
    const wrap = from === m.index && call ? (x) => `(${x})` : (x) => x;
    for (const x of new Set(['1', ...split(inner)])) if (x !== inner || call) yield src.slice(0, from) + wrap(x) + src.slice(j + 1);
  }
}
const yield_ = [];
function split(e) {
  const out = [];
  let d = 0;
  let at = 0;
  for (let i = 0; i < e.length; i++) {
    if ('([{'.includes(e[i])) d++;
    else if (')]}'.includes(e[i])) d--;
    else if (d === 0 && e[i] === ' ') {
      out.push(e.slice(at, i));
      at = i + 1;
    }
  }
  out.push(e.slice(at));
  return out.filter((x) => /[\w)\]]/.test(x)).map((x) => x.replace(/,$/, ''));
}

const stop = Date.now() + Number(process.env.REDUCE_SECONDS ?? 60) * 1000;
let best = start.src;
const kind = (await kinds([best])).out[0];
if (!kind) {
  console.log('this module is not wrong');
  process.exit(0);
}
for (let round = 0; round < 40; round++) {
  const seen = new Set();
  const all = [...candidates(best)].filter((c) => c.length < best.length && !seen.has(c) && seen.add(c) && parses(c));
  all.sort((a, b) => a.length - b.length);
  let found = null;
  for (let i = 0; i < all.length && !found; i += 90) {
    const batch = all.slice(i, i + 90);
    const { out } = await kinds(batch);
    const k = out.findIndex((x) => x === kind);
    if (k >= 0) found = batch[k];
  }
  if (!found) break;
  best = found;
  if (Date.now() > stop) break;
}
const { bad } = await kinds([best]);
console.log(`\n${best}\n${bad[0]?.why}`);
