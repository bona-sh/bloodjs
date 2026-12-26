// Run the real CLI against a two-file fixture. Keep all baseline writes in a temporary project.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

test("a failed or partial Test262 check cannot replace the baseline", (t) => {
  const root = mkdtempSync(join(tmpdir(), "bloodjs-runner-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const cli = join(root, "conformance", "test262.mjs");
  const record = join(root, "conformance", "test262.json");
  const bin = join(root, "engine");
  const suite = join(root, "suite");
  mkdirSync(join(root, "conformance"));
  copyFileSync(new URL("./test262.mjs", import.meta.url), cli);
  copyFileSync(new URL("./test262_baseline.mjs", import.meta.url), join(root, "conformance", "test262_baseline.mjs"));
  mkdirSync(join(suite, "harness"), { recursive: true });
  for (const file of ["sta.js", "assert.js", "doneprintHandle.js"]) writeFileSync(join(suite, "harness", file), "");
  const folder = join(suite, "test", "language");
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, "sync.js"), "");
  writeFileSync(join(folder, "async.js"), "/*---\nflags: [async]\n---*/");
  const run = (...flags) => spawnSync(process.execPath, [cli, "--suite", suite, "--bin", bin, ...flags], { encoding: "utf8" });
  const engine = (status) => writeFileSync(bin, `#!/bin/sh
echo T262-reached-the-end
echo Test262:AsyncTestComplete
exit ${status}
`, { mode: 0o755 });

  engine(0);
  assert.equal(run("--update").status, 0);
  const saved = readFileSync(record, "utf8");
  assert.deepEqual(JSON.parse(saved)["passed of all"].language, [2, 2]);
  engine(1);
  const failed = run("--check", "--update");
  assert.equal(failed.status, 1);
  assert.match(failed.stdout, /REGRESSION language\/sync.js/);
  assert.match(failed.stdout, /REGRESSION language\/async.js/);
  assert.equal(readFileSync(record, "utf8"), saved);
  engine(0);
  assert.equal(run("--check", "--update").status, 0);
  assert.notEqual(run("--filter", "sync", "--update").status, 0);
  assert.notEqual(run("--engine", "qjs", "--update").status, 0);
  writeFileSync(bin, "#!/bin/sh\nkill -KILL $$\n");
  const crashed = run("--update");
  assert.notEqual(crashed.status, 0);
  assert.match(crashed.stderr, /Incomplete test262 run/);
  assert.equal(readFileSync(record, "utf8"), saved);
  writeFileSync(bin, "#!/bin/sh\necho 'bloodjs error: JsError.TimeoutExceeded { limit_ms: 10000 }' >&2\nexit 1\n");
  const limited = run("--check", "--update");
  assert.notEqual(limited.status, 0);
  assert.match(limited.stdout, /runner timeouts \(20 s\): 0/);
  assert.match(limited.stdout, /Engine deadlines \(10 s\): 2/);
  assert.match(limited.stderr, /2 test262 regressions/);
  assert.equal(readFileSync(record, "utf8"), saved);
  rmSync(bin);
  assert.notEqual(run("--update").status, 0);
  assert.equal(readFileSync(record, "utf8"), saved);
  engine(0);
  // Swap which one passes without changing the total.
  writeFileSync(bin, "#!/bin/sh\necho T262-reached-the-end\n");
  assert.equal(run("--update").status, 0);
  const onePass = readFileSync(record, "utf8");
  writeFileSync(bin, "#!/bin/sh\necho Test262:AsyncTestComplete\n");
  const swapped = run("--check", "--update");
  assert.notEqual(swapped.status, 0);
  assert.match(swapped.stdout, /REGRESSION language\/sync.js/);
  assert.equal(readFileSync(record, "utf8"), onePass);
  rmSync(join(folder, "sync.js"));
  const partial = run("--check", "--update");
  assert.match(partial.stderr, /Test file list changed/);
  assert.notEqual(partial.status, 0);
  assert.equal(readFileSync(record, "utf8"), onePass);
});
