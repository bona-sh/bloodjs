import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { measure, probe } from './score.mjs';
import { dir, fixtures, script } from './sources.mjs';

const js = source => [process.execPath, '-e', source];

test('only a successful process with exact stdout earns a fresh time', () => {
  const fresh = source => measure(js(source), 'general', 'nqueens', 'fresh');
  assert(fresh(script('nqueens', false)) > 0);
  for (const source of ['', 'console.log(41)', 'console.log("40 ")', 'console.log(40);process.exitCode=1'])
    assert.throws(() => fresh(source));
});

test('a warm result requires both the output and a valid timer', () => {
  const warm = source => measure(js(source), 'general', 'tak', 'warm');
  assert.equal(warm('console.log(8);console.error(1500)'), 1.5);
  assert.throws(() => warm('console.log(8)'));
  assert.throws(() => warm('console.log(8);console.error(-1)'));
  assert.throws(() => warm('console.error(1500)'));
});

test('kernel parity is exact at the measured endpoint and repetition count', () => {
  const check = text => measure(js(`console.error(${JSON.stringify(text)})`), 'kernels', '64_pvp_bots_ai', 'warm');
  const ok = '64_pvp_bots_ai 300 0 289.14623245596886 10 20 6000000';
  assert.equal(check(ok), 1);
  for (const bad of ['', ok.replace('300', '60'), ok.replace(' 0 ', ' 1 '),
    ok.replace('96886', '9688'), ok.replace('20 ', '19 '), `${ok}\n${ok}`])
    assert.throws(() => check(bad));
});

test('standalone tools must emit complete output', t => {
  const file = join(temp(t), 'tool.cjs');
  for (const name of Object.keys(fixtures.tools)) {
    writeFileSync(file, script(name, false));
    assert(measure([process.execPath, file], 'tools', name, 'fresh') > 0);
    assert.throws(() => measure(js('console.log("{}")'), 'tools', name, 'fresh'));
  }
});

function temp(t) {
  mkdirSync(join(dir, '.work'), {recursive: true});
  const path = mkdtempSync(join(dir, '.work/test-'));
  t.after(() => rmSync(path, {recursive: true, force: true}));
  return path;
}

test('distinguish refusal from a broken compiler and missing emission', t => {
  const path = temp(t);
  const binary = join(path, 'compiler');
  function attempt(body) {
    writeFileSync(binary, `#!/bin/sh\n${body}\n`, {mode: 0o755});
    return probe(binary, join(path, 'input.js')).status;
  }
  assert.equal(attempt('echo "bloodjs error: JsError.Compile { msg: AOT: unsupported }" >&2; exit 1'), 'refused');
  assert.throws(() => attempt('echo "bloodjs error: JsError.Runtime { msg: I/O failure }" >&2; exit 1'));
  assert.throws(() => attempt('exit 0'));
  assert.equal(attempt('echo generated > "$4"'), 'emitted-unverified');
});
