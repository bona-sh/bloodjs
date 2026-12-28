import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFileSync, realpathSync} from 'node:fs';
import {dirname, join} from 'node:path';

export const oracle = {node: process.version, v8: process.versions.v8};
assert.equal(process.versions.node, readFileSync(new URL('../.node-version', import.meta.url), 'utf8').trim());
assert.match(oracle.v8, /^14\.6\./);

// File digests from the verified official archive in install-d8.sh. Check
// externally supplied D8 paths too, before invoking the shell.
const hashes = {
  d8: '21ac4622e8aefd09edffe1b129eb91faf8891b9315b6a1878b6b56030a9d79a7',
  'snapshot_blob.bin': 'c3a72f3b85de3afba04bb320cae2bd87b1b796693e4965abbc29828ad28ba91b',
  'icudtl.dat': 'e1ed8f674bb8449731b79cae956042da59f9ecbd37c8d3f86586a22b4836e5b2',
};

export const unavailable = process.platform !== 'linux' || process.arch !== 'x64'
  ? 'standalone d8 15.8.62 requires Linux x64'
  : !process.env.D8 ? 'D8 unset; run bash benchmarks/install-d8.sh' : null;
export const d8 = unavailable ? null : realpathSync(process.env.D8);
export const v8 = {version: null, unavailable};
if (d8) {
  for (const [file, digest] of Object.entries(hashes)) {
    const bytes = readFileSync(file === 'd8' ? d8 : join(dirname(d8), file));
    assert.equal(createHash('sha256').update(bytes).digest('hex'), digest, `Unverified ${file}`);
  }
  v8.version = execFileSync(d8, ['-e', 'print(version())'], {encoding:'utf8'}).trim();
  assert.equal(v8.version, '15.8.62');
  v8.sha256 = hashes.d8;
} else {
  console.error(`No V8 speed comparison: ${unavailable}`);
}
