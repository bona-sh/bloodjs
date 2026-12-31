// Output parity only. Run from the repository root with bloodjs and qjs available.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fixtures, programDefinitions } from './sources.mjs';

const dir = mkdtempSync(join(tmpdir(), 'bloodjs-parity-'));
try {
  const file = join(dir, 'programs.js');
  const names = Object.keys(fixtures.general);
  writeFileSync(file, programDefinitions() + `
for (var pass = 0; pass < 3; pass++) {
  for (var name in T) console.log(name + ' ' + T[name]());
}
`);
  const run = (bin, ...args) => execFileSync(bin, [...args, file], {encoding: 'utf8'});
  const expected = run(process.execPath);
  assert.equal(expected, names.map(name => `${name} ${fixtures.general[name]}\n`).join('').repeat(3));
  const bloodjs = process.env.BLOODJS_BIN ?? './bloodjs';
  assert.equal(run(bloodjs, '--jitless', '--unlimited'), expected, 'BloodJS VM');
  assert.equal(run(bloodjs, '--unlimited'), expected, 'BloodJS native');
  assert.equal(run(process.env.QJS_BIN ?? 'qjs'), expected, 'QuickJS-NG');
} finally {
  rmSync(dir, {recursive: true, force: true});
}
