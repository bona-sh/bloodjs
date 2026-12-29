// Runs the agents of block_wait_tests.blood in workers of Node and expects
// what the tests expect of BloodJS: node conformance/shared_wait.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Worker } from 'node:worker_threads';

const source = readFileSync(new URL('../tests/block_wait_tests.blood', import.meta.url), 'utf8');
const script = name => source.match(new RegExp(`^priv const ${name}: str = """([^]*?)"""`, 'm'))[1];
const wanted = name => source.match(new RegExp(`^priv const ${name}_WANT: str = "(.*)"$`, 'm'))[1];
const run = (name, me, buf) => new Promise((done, failed) => {
  const worker = new Worker(`const w = require('node:worker_threads');
    Object.assign(globalThis, w.workerData); const r = (0, eval)(globalThis.src);
    if (r instanceof Promise) { const alive = setInterval(() => {}, 1000); r.then(v => w.parentPort.postMessage(v)).finally(() => clearInterval(alive)); }
    else w.parentPort.postMessage(r);`,
    { eval: true, workerData: { src: script(name), me, buf } });
  worker.once('message', done).once('error', failed);
});
const all = (name, count, buf) => Promise.all(Array.from({ length: count }, (_, me) => run(name, me, buf)));
const pause = ms => new Promise(done => setTimeout(done, ms));
const done = count => Array(count).fill('done');

assert.equal(await run('WAIT_EDGES', 0, new SharedArrayBuffer(64)), wanted('WAIT_EDGES'));
console.log(process.version, 'arguments and immediate results');

let a = new Int32Array(new SharedArrayBuffer(64));
assert.deepEqual(await all('WAIT_TURNS', 2, a.buffer), done(2));
assert.equal(a[1], 10000);
console.log('10000 turns');

a = new Int32Array(new SharedArrayBuffer(64));
assert.deepEqual(await all('WAIT_TOKENS', 8, a.buffer), done(8));
assert.equal(a[0], 0);
console.log('6000 tokens');

a = new Int32Array(new SharedArrayBuffer(64));
assert.deepEqual(await all('WAIT_LIMITS', 6, a.buffer), done(6));
assert.equal(a[2], a[3]);
console.log(a[2], 'wake-ups counted on both sides');

// A script cannot see who waits, so give each worker time to get there
a = new Int32Array(new SharedArrayBuffer(128));
const waiting = [];
for (let me = 0; me < 12; me++) { waiting.push(run('WAIT_ORDER', me, a.buffer)); await pause(250); }
assert.equal(Atomics.notify(a, 1), 0);
assert.equal(Atomics.notify(a, 0, 0), 0);
for (let i = 0; i < 5; i++) {
  assert.equal(Atomics.notify(a, 0, 1), 1);
  while (Atomics.load(a, 2) !== i + 1) await pause(1);
  assert.equal(a[4 + i], i);
}
assert.equal(Atomics.notify(a, 0, 3), 3);
while (Atomics.load(a, 2) !== 8) await pause(1);
assert.equal(a[9] + a[10] + a[11], 18);
assert.equal(Atomics.notify(a, 0), 4);
assert.deepEqual(await Promise.all(waiting), Array(12).fill('ok'));
console.log('woken in order');

a = new Int32Array(new SharedArrayBuffer(64));
const both = all('WAIT_WIDE', 2, a.buffer);
const wake = async (view, index) => { while (Atomics.notify(view, index, 1) === 0) await pause(5); };
await wake(a, 0);
assert.equal(Atomics.notify(new BigInt64Array(a.buffer), 0), 0);
await wake(new Int32Array(a.buffer, 4), 0);
assert.deepEqual(await both, ['ok', 'ok']);
console.log('views of one byte');

for (const name of ['ASYNC_EDGES', 'ASYNC_MANY']) assert.equal(await run(name, 0, new SharedArrayBuffer(64)), wanted(name));
console.log('waitAsync: arguments, results, order, 70000 waits');

a = new Int32Array(new SharedArrayBuffer(64));
assert.deepEqual(await all('ASYNC_TURNS', 2, a.buffer), done(2));
assert.equal(a[1], 10000);
a = new Int32Array(new SharedArrayBuffer(64));
assert.deepEqual(await all('ASYNC_TOKENS', 8, a.buffer), done(8));
assert.equal(a[0], 0);
a = new Int32Array(new SharedArrayBuffer(64));
assert.deepEqual(await all('ASYNC_LIMITS', 6, a.buffer), done(6));
assert.equal(a[2], a[3]);
console.log('waitAsync: 10000 turns, 6000 tokens,', a[2], 'wake-ups counted on both sides');
