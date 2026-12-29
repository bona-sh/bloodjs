import assert from 'node:assert/strict';
import {execFileSync, spawnSync} from 'node:child_process';
import {copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {test} from 'node:test';

const here = import.meta.dirname;
const saved = JSON.parse(readFileSync(join(here, 'results.json')));

// Replay fixture output in isolation; never run a benchmark or replace the archive.
function replay(t, fault = '') {
  const cwd = mkdtempSync(join(here, '.replay-'));
  t.after(() => rmSync(cwd, {recursive: true, force: true}));
  const rows = Object.entries(saved.engines.bloodjs_vm).map(([name, p50_us], i) =>
    ({name, p50_us, score: i, checksum: i}));
  const output = `BENCH_JSON ${JSON.stringify(rows)}`;
  writeFileSync(join(cwd, 'zomi_workloads.js'), `console.log('${output}')`);
  copyFileSync(join(here, 'run_compare.mjs'), join(cwd, 'run_compare.mjs'));
  writeFileSync(join(cwd, 'd8.mjs'), `export const d8='./d8', oracle={}, v8={};`);
  const stub = (name, body) => writeFileSync(join(cwd, name), `#!/bin/sh\n${body}\n`, {mode: 0o755});
  for (const name of ['d8', 'bun', 'qjs']) stub(name, `echo '${output}'`);
  const kernels = rows.slice(0, 9).map(({name, score, checksum, p50_us}) => {
    const id = name.replace('500_enemies_chase', '500_enemies_chase_combat')
      .replace('64_pvp_bots_ai', '64_pvp_bots_tactical_ai');
    return `aot aot_${id} ${p50_us} 0 0 score=${score}, checksum=${fault === 'wrong' ? -1 : checksum}`;
  });
  if (fault === 'missing') kernels.pop();
  if (fault === 'duplicate') kernels.push(kernels[0]);
  stub('vm', `if [ "$1" = --quick ]; then echo '${kernels.join('\n')}'; else echo '${output}'; fi`);
  stub('jit', `echo 'JIT_ROW step_50 ${saved.engines.bloodjs_jit.step_50} 0 0 true 0 0'`);
  const run = spawnSync(process.execPath, ['run_compare.mjs', '--passes', '1', '--bloodjs', 'vm', '--jit', 'jit'],
    {cwd, env: {PATH: `${cwd}:/usr/bin:/bin`}, encoding: 'utf8'});
  return {...run, artifact: () => JSON.parse(readFileSync(join(cwd, 'results.json')))};
}

test('comparison reports retain AOT parity and only VM and JIT speedups', t => {
  const run = replay(t);
  assert.equal(run.status, 0, run.stderr);
  const data = run.artifact();
  for (const report of [saved, data, JSON.parse(run.stdout)]) {
    assert.equal(report.parity.bloodjs_aot, 'identical to Node');
    assert(!report.engines?.bloodjs_aot);
    assert.deepEqual(Object.keys(report.geomean).sort(), ['vs_bloodjs_jit', 'vs_bloodjs_vm']);
  }
  assert(data.geomean.vs_bloodjs_jit.d8 && data.geomean.vs_bloodjs_jit.bun_jsc);
  assert(data.geomean.vs_bloodjs_vm.quickjs_ng);
});

test('CI timing table excludes AOT even with legacy rows', t => {
  const workflow = readFileSync(join(here, '../.github/workflows/bench.yml'), 'utf8');
  const source = workflow.split('>> "$GITHUB_STEP_SUMMARY"\n').at(-1).split('\n          EOF')[0];
  const cwd = mkdtempSync(join(here, '.summary-'));
  t.after(() => rmSync(cwd, {recursive: true, force: true}));
  mkdirSync(join(cwd, 'benchmarks'));
  const data = {...saved, oracle: {}, d8: {}, engines: {...saved.engines,
    d8: saved.engines.node_v8, bloodjs_aot: saved.engines.bloodjs_vm}};
  function render(parity) {
    writeFileSync(join(cwd, 'benchmarks/results.json'), JSON.stringify({...data, parity}));
    return execFileSync(process.execPath, ['--input-type=module', '-'], {cwd, input: source, encoding: 'utf8'});
  }
  const summary = render(saved.parity);
  assert.match(summary, /BloodJS VM vs QuickJS-NG/);
  assert.match(summary, /BloodJS JIT vs d8/);
  assert.doesNotMatch(summary, /\| BloodJS AOT \|/);
  assert.match(summary, /AOT kernel scores and checksums matched/);
  assert.doesNotMatch(render({}), /AOT kernel scores and checksums matched/);
});

test('incorrect or incomplete AOT output fails the comparison', t => {
  const wrong = replay(t, 'wrong');
  assert.equal(wrong.status, 1);
  assert(wrong.artifact().parity.bloodjs_aot.step_50.actual);
  assert(!wrong.artifact().engines.bloodjs_aot);
  for (const fault of ['missing', 'duplicate']) {
    const run = replay(t, fault);
    assert.equal(run.status, 1);
    assert.match(run.stderr, /AOT result/);
  }
});
