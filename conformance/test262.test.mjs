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

test("an unhandled rejection is forgiven only when nothing else went wrong", (t) => {
  const root = mkdtempSync(join(tmpdir(), "bloodjs-runner-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const suite = join(root, "suite");
  const bin = join(root, "engine");
  const json = join(root, "results.json");
  mkdirSync(join(suite, "harness"), { recursive: true });
  for (const file of ["sta.js", "assert.js", "doneprintHandle.js"]) writeFileSync(join(suite, "harness", file), "");
  const end = "T262-reached-the-end\n";
  const said = (text) => `bloodjs error: JsError.Runtime { msg: ${text} }\n`;
  const rejection = said("unhandled promise rejection: Error: x");
  // What the engine prints and how it ends, and whether the test passes
  const cases = {
    one_rejection: [end, rejection, 1, true],
    rejection_with_a_stack: [`before\n${end}after\n`, said("unhandled promise rejection: Error: x\n    at f (a.js:1:2)\n    at a.js:3:4"), 1, true],
    second_rejection: [end, rejection + rejection, 1, false],
    second_error: [end, rejection + "bloodjs error: JsError.OutOfMemory\n", 1, false],
    trailing_text: [end, `${rejection}panic\n`, 1, false],
    error_before: [end, `panic\n${rejection}`, 1, false],
    second_error_inside: [end, `bloodjs error: JsError.Runtime { msg: unhandled promise rejection: a\n${said("b")}`, 1, false],
    message_cut_off: [end, "bloodjs error: JsError.Runtime { msg: unhandled promise rejection: Error", 1, false],
    end_in_a_longer_line: [`x T262-reached-the-end\n`, rejection, 1, false],
    end_with_more_behind: [`T262-reached-the-end x\n`, rejection, 1, false],
    end_missing: ["", rejection, 1, false],
    failed_assertion: [`T262-assert:no\n${end}`, rejection, 1, false],
    assertion_in_a_job: [`${end}T262-assert:no\n`, rejection, 1, false],
    other_exit_code: [end, rejection, 2, false],
    thrown_error: [end, said("Uncaught Error: unhandled promise rejection: x"), 1, false],
    time_limit: [end, "bloodjs error: JsError.TimeoutExceeded { limit_ms: 10000 }\n", 1, false],
    crash: [end, rejection, "kill", false],
    asynchronous: [`${end}Test262:AsyncTestComplete\n`, rejection, 1, false, "flags: [async]"],
    negative: [end, rejection, 1, false, "negative:\n  phase: runtime\n  type: TypeError"],
    raw: [end, rejection, 1, false, "flags: [raw]"],
  };
  const folder = join(suite, "test", "language");
  mkdirSync(folder, { recursive: true });
  for (const [name, [, , , , meta = ""]] of Object.entries(cases)) writeFileSync(join(folder, `${name}.js`), `/*---\n${meta}\n---*/\n// case:${name};`);
  writeFileSync(bin, `#!${process.execPath}
const { readFileSync, writeSync } = require("node:fs");
const [out, err, code] = ${JSON.stringify(cases)}[/case:(\\w+);/.exec(readFileSync(process.argv.at(-1), "utf8"))[1]];
writeSync(1, out);
writeSync(2, err);
if (code === "kill") process.kill(process.pid, "SIGKILL"); else process.exit(code);
`, { mode: 0o755 });
  const r = spawnSync(process.execPath, [new URL("./test262.mjs", import.meta.url).pathname, "--suite", suite, "--bin", bin, "--json", json], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  const passed = Object.fromEntries(JSON.parse(readFileSync(json, "utf8")).map((x) => [x.file.slice("language/".length, -3), x.ok === true]));
  assert.deepEqual(passed, Object.fromEntries(Object.entries(cases).map(([name, c]) => [name, c[3]])));
  assert.match(r.stdout, /Reclassified by the runner, which is no gain of the engine: 2 .*one_rejection.js, .*rejection_with_a_stack.js/);
});
