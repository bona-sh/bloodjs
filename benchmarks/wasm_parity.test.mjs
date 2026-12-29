// Requires the package Wasm build. Set D8 to include the standalone shell.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {registerHooks} from 'node:module';
import {join} from 'node:path';
import {test} from 'node:test';
import {WORKLOADS} from '../cf-worker/src/zomi_workloads.ts';
import {d8} from './d8.mjs';

test('Worker checks exact five-frame scores and rejects a mismatch', async t => {
  // Supply the compiled module as the Worker bundler would.
  const hooks = registerHooks({
    resolve(specifier, context, next) {
      return next(specifier === './zomi_workloads' ? specifier + '.ts' : specifier, context);
    },
    load(url, context, next) {
      if (!url.endsWith('/bloodjs.wasm')) return next(url, context);
      return {format: 'module', shortCircuit: true, source: `
        import {readFileSync} from 'node:fs';
        export default new WebAssembly.Module(readFileSync(new URL(import.meta.url)));`};
    },
  });
  t.after(() => hooks.deregister());
  const {default: worker} = await import('../cf-worker/src/index.ts');
  const request = query => worker.fetch(new Request('https://example.org/bench' + query));
  const response = await request('');
  const body = await response.json();
  assert.equal(response.status, 200, JSON.stringify(body.benchmarks.filter(r => !r.parity_ok)));
  assert.equal(body.benchmarks.length, 9);
  assert.doesNotMatch(JSON.stringify(body), /speedup|_us|_ms|elapsedUs/);
  for (const row of body.benchmarks) {
    const {v8, aot, interp} = row.scores_at_5f;
    assert(row.parity_ok && Number.isFinite(v8) && v8 === aot && v8 === interp);
  }
  assert.equal((await request('?only=absent')).status, 400);
  const spec = WORKLOADS[0];
  const original = spec.createRunner;
  t.after(() => { spec.createRunner = original; });
  spec.createRunner = () => frames => original()(frames) + 0.00001;
  const mismatch = await request('?only=' + spec.name);
  assert.equal(mismatch.status, 500);
  const failed = await mismatch.json();
  assert.equal(failed.ok, false);
  assert.equal(failed.benchmarks[0].parity_ok, false);
});

test('standalone shell rejects a wrong reference score', {skip: !d8}, () => {
  // Workload 3 scores zero after five frames. Only the reference is wrong.
  const result = spawnSync(d8, ['-e', 'const WORKLOADS = [{id:3,name:"probe",createRunner:()=>()=>0}]',
    join(import.meta.dirname, 'wasm_aot.d8.js'), '--',
    join(import.meta.dirname, '../packages/bloodjs/dist/bloodjs.wasm'), '{"probe":1}'], {encoding: 'utf8'});
  assert.notEqual(result.status, 0);
  assert.match(result.stdout, /score differs: d8 0, AOT 0, Node 1/);
  assert.match(result.stdout + result.stderr, /Wasm parity failed/);
});
