import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { checkOutput } from "./check.mjs";

function workspace(t) {
  const base = join(import.meta.dirname, ".work");
  mkdirSync(base, { recursive: true });
  const dir = mkdtempSync(join(base, "test-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

const result = { status: 0, stdout: Buffer.from("abc"), stderr: Buffer.alloc(0) };
const stdoutHash = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";

test("requires success, silent stderr and exact stdout including line endings", t => {
  const cwd = workspace(t);
  checkOutput(result, cwd, { stdoutHash });
  for (const change of [
    { status: 1 }, { status: null, signal: "SIGTERM" }, { stderr: Buffer.from("warning") },
    { stdout: Buffer.alloc(0) }, { stdout: Buffer.from("abc\n") }, { stdout: Buffer.from("abd") },
  ]) {
    assert.throws(() => checkOutput({ ...result, ...change }, cwd, { stdoutHash }));
  }
});

test("checks missing, altered, renamed and extra files recursively", t => {
  const cwd = workspace(t);
  const expected = { stdoutHash, files: [`${stdoutHash}  build/lib/index.js`] };
  const check = () => checkOutput(result, cwd, expected);
  const path = join(cwd, "build/lib/index.js");
  mkdirSync(join(cwd, "build/lib"), { recursive: true });
  assert.throws(check);
  writeFileSync(path, "abc");
  check();
  writeFileSync(path, "abd");
  assert.throws(check);
  writeFileSync(path, "abc");
  writeFileSync(path + ".bak", "abc");
  assert.throws(check);
  rmSync(path);
  assert.throws(check);
});

test("refuses a second Node executable as the BloodJS host before running tasks", () => {
  const run = spawnSync(process.execPath, ["smoke.mjs", "--pulse-node", process.execPath],
    { cwd: import.meta.dirname, encoding: "utf8", timeout: 10_000 });
  assert.equal(run.status, 1);
  assert.match(run.stderr, /expected BloodJS pulse-node/);
  assert.doesNotMatch(run.stdout, /complete:/);
});
