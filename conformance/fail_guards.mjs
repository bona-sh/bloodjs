// node conformance/fail_guards.mjs [--bin PATH] [--sample N] [--passes 0,3] [--seed N] [--fuzz COUNT] [FILE.js ...]
//
// Machine code goes back to the interpreter when a guess turns out wrong. Most guesses never do in tests, so those
// ways back are hardly ever taken. This takes them on purpose: it runs each program again and again, and each time
// another guard of every compiled function fails once although what it asks for is there (`--jit-fail-guard`). Such
// a failure must change nothing: the output has to be that of `--jitless`.
//
// `--sample` is the most guards to try for each program, chosen by `--seed` (0: all of them). `--passes` says how often
// the guard holds before it fails. `--fuzz` adds random programs from vm_fuzz.mjs.
import { execFile } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { generate } from './vm_fuzz.mjs';

const files = process.argv.slice(2);
const arg = (name, dflt) => { const i = files.indexOf(`--${name}`); return i < 0 ? dflt : files.splice(i, 2)[1]; };
const bin = arg('bin', join(dirname(fileURLToPath(import.meta.url)), '../bloodjs'));
const sample = Number(arg('sample', 60)), passes = arg('passes', '0,3').split(',').map(Number), seed = Number(arg('seed', 1));
const fuzz = Number(arg('fuzz', 0)), jobs = Number(arg('jobs', 4));
if (fuzz > 0) {
  const dir = mkdtempSync(join(tmpdir(), 'fail-guards-'));
  for (let i = seed; i < seed + fuzz; i++) { files.push(join(dir, `seed${i}.js`)); writeFileSync(files.at(-1), generate(i)); }
}
if (files.length === 0) { console.error('name some programs, or --fuzz COUNT'); process.exit(2); }

const run = (file, ...args) => new Promise((done) => execFile(bin, ['--unlimited', ...args, file], { timeout: 60_000, maxBuffer: 1 << 26 }, (err, out, stderr) => {
  const m = /^jit-fail-guard: guards (\d+) forced (\d+)$/m.exec(stderr);
  done({ out, code: err ? err.signal ?? err.code : 0, stderr, guards: Number(m?.[1] ?? 0), forced: Number(m?.[2] ?? 0) });
}));
const same = (a, b) => a.out === b.out && a.code === b.code;

let runs = 0, forced = 0, guards = 0, wrong = 0, plain = 0, slow = 0;
const one = async (file) => {
  const want = await run(file, '--jitless');
  if (want.code === 'SIGTERM') { slow++; return; }
  // No guard has this number: the same compiled code, and none fails
  const usual = await run(file, '--jit-fail-guard', '2000000000');
  const say = (what, got) => {
    const a = got.out.split('\n'), b = want.out.split('\n'), at = a.findIndex((l, j) => l !== b[j]);
    console.log(`${basename(file)}: ${what}: exit ${got.code}, want ${want.code}${at < 0 ? '' : `\n  line ${at + 1}: ${a[at]?.slice(0, 160)}\n  want:   ${b[at]?.slice(0, 160)}`}${got.code ? `\n  ${got.stderr.trim().slice(0, 200)}` : ''}`);
  };
  if (!same(usual, want)) { plain++; say('wrong even when no guard is made to fail', usual); return; }
  guards += usual.guards;
  let list = Array.from({ length: usual.guards }, (_, i) => i);
  if (sample > 0 && list.length > sample) {
    let s = seed * 7919 + 1;
    for (let i = 0; i < sample; i++) { s = (Math.imul(s, 1103515245) + 12345) >>> 0; const j = i + (s >>> 8) % (list.length - i); [list[i], list[j]] = [list[j], list[i]]; }
    list = list.slice(0, sample);
  }
  let bad = 0;
  for (const n of list) for (const p of passes) {
    const got = await run(file, '--jit-fail-guard', `${n}:${p}`);
    runs++; forced += got.forced;
    if (!same(got, want) && ++bad <= 3) say(`--jit-fail-guard ${n}:${p}`, got);
  }
  if (bad) { wrong++; console.log(`${basename(file)}: ${bad} of ${list.length * passes.length} forced failures change the result`); }
};
const queue = files.slice();
await Promise.all(Array.from({ length: jobs }, async () => { while (queue.length) await one(queue.shift()); }));
console.log(`${files.length} programs, ${guards} guards, ${runs} runs, ${forced} failures forced: ${wrong} programs wrong because of one, ${plain} wrong without${slow ? `, ${slow} too slow` : ''}`);
process.exit(wrong || plain ? 1 : 0);
