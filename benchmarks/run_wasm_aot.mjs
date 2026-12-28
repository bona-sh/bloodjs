#!/usr/bin/env node
import {execFileSync} from 'node:child_process';
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {WORKLOADS} from '../cf-worker/src/zomi_workloads.ts';
import {d8, oracle} from './d8.mjs';

if (!d8) process.exit(1);
const expected = Object.fromEntries(WORKLOADS.map(s => [s.name, s.createRunner()(5)]));
console.log(`Score oracle: Node ${oracle.node}`);
const dir = mkdtempSync(join(tmpdir(), 'bloodjs-wasm-'));
try {
  const file = join(dir, 'workloads.js');
  const source = readFileSync(new URL('../cf-worker/src/zomi_workloads.ts', import.meta.url), 'utf8');
  writeFileSync(file, stripTypeScriptTypes(source).replace(/^export const WORKLOADS/m, 'const WORKLOADS'));
  execFileSync(d8, [file, join(import.meta.dirname, 'wasm_aot.d8.js'), '--',
    resolve(import.meta.dirname, '../packages/bloodjs/dist/bloodjs.wasm'), JSON.stringify(expected)],
    {stdio: 'inherit'});
} finally {
  rmSync(dir, {recursive:true, force:true});
}
